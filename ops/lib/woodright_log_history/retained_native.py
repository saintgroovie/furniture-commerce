"""Closed history via authenticated caller-supplied Engine peers."""
import contextlib
import io
import os
import re
import socket
import stat
import time

import retained_guard as guard


def _need(ok):
    if not ok:
        raise ValueError("archive hold")


class _Wire(io.RawIOBase):
    def __init__(self, peer, remaining):
        super().__init__()
        self.peer = peer
        self.remaining = remaining

    def readable(self):
        return True

    def readinto(self, dest):
        self.peer.settimeout(self.remaining())
        return self.peer.recv_into(dest)


class _Chunked:
    """Narrow HTTP/1.1 subset. Keep mux headers and payload unaltered."""
    def __init__(self, src):
        self.src, self.left, self.done = src, 0, False
        _need(src.readline(128) == b"HTTP/1.1 200 OK\r\n")
        fields = {}
        for _ in range(48):
            line = src.readline(4096)
            if line == b"\r\n":
                break
            _need(re.fullmatch(rb"[A-Za-z0-9-]+: [\x20-\x7e]*\r\n", line))
            key, value = line[:-2].lower().split(b": ", 1)
            _need(key not in fields)
            fields[key] = value
        else:
            raise ValueError("headers")
        _need(fields.get(b"transfer-encoding") == b"chunked")
        _need(fields.get(b"content-type") == b"application/vnd.docker.multiplexed-stream")
        _need(fields.get(b"connection") == b"close")
        _need(not {b"content-length", b"content-encoding", b"trailer", b"upgrade"} & fields.keys())

    def read(self, n):
        _need(not self.done and 0 < n <= 65536)
        if not self.left:
            line = self.src.readline(16)
            _need(re.fullmatch(rb"(0|[1-9a-fA-F][0-9a-fA-F]{0,7})\r\n", line))
            self.left = int(line[:-2], 16)
            if not self.left:
                _need(self.src.read(2) == b"\r\n" and self.src.read(1) == b"")
                self.done = True
                return b""
        block = self.src.read(min(n, self.left))
        _need(block)
        self.left -= len(block)
        if not self.left:
            _need(self.src.read(2) == b"\r\n")
        return block

    def verified_eof(self):
        return self.done and self.left == 0


def _request(stack, open_peer, remaining, obs):
    peer = stack.enter_context(open_peer())
    _need(peer.family == socket.AF_UNIX and peer.type == socket.SOCK_STREAM)
    _need(re.fullmatch("[0-9a-f]{64}", obs.container_id))
    target = b"/v1.51/containers/" + obs.container_id.encode("ascii") + b"/logs"
    target += b"?stdout=1&stderr=1&timestamps=1&details=0&follow=0&tail=all"
    peer.settimeout(remaining())
    peer.sendall(b"GET " + target + b" HTTP/1.1\r\nHost: localhost\r\n"
                 b"Accept-Encoding: identity\r\nConnection: close\r\n\r\n")
    stream = stack.enter_context(io.BufferedReader(_Wire(peer, remaining), 65536))
    return _Chunked(stream)


def _stamp(info):
    _need(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and
          stat.S_IMODE(info.st_mode) == 0o600 and info.st_nlink == 1)
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def _private_pair(dirfd, basename, observe, open_peer, checkpoint, deadline, budget, reserve):
    _need(type(budget) is int and budget > 0 and type(reserve) is int and reserve > 0)
    _need(re.fullmatch(r"successor-[a-f0-9]{32}\.mux\.gz\.candidate", basename))
    directory = os.fstat(dirfd)
    _need(stat.S_ISDIR(directory.st_mode) and directory.st_uid == 0 and
          stat.S_IMODE(directory.st_mode) == 0o700 and directory.st_nlink > 0)

    def remaining():
        left = deadline - time.monotonic()
        _need(0 < left < 86400)
        return min(15.0, left)

    def room(extra):
        remaining()
        checkpoint()
        space = os.fstatvfs(dirfd)
        _need(space.f_bavail * space.f_frsize >= reserve + extra + 2 * space.f_frsize)
        remaining()

    def sample():
        room(0)
        obs = guard._qualified(observe())
        _need(obs.device == directory.st_dev)
        return obs

    def byname():
        return _stamp(os.stat(basename, dir_fd=dirfd, follow_symlinks=False))

    room(budget)
    initial = sample()
    sealed = []
    with contextlib.ExitStack() as stack:
        fd = os.open(basename, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW,
                     0o600, dir_fd=dirfd)
        output = stack.enter_context(os.fdopen(fd, "wb", buffering=0))
        born = _stamp(os.fstat(fd))
        _need(born == byname() and born[0] == directory.st_dev and born[2] == 0)

        class Destination:
            def write(self, data):
                room(len(data))
                return output.write(data)

        def reopen(_destination):
            room(0)
            os.fsync(fd)
            final = _stamp(os.fstat(fd))
            _need(final[:2] == born[:2] and 0 < final[2] <= budget)
            output.close()
            os.fsync(dirfd)
            _need(byname() == final)
            other = os.open(basename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=dirfd)
            reader = stack.enter_context(os.fdopen(other, "rb"))
            _need(_stamp(os.fstat(other)) == final)
            sealed.append((other, final))
            return reader

        def fresh(obs):
            _need(obs == initial and sample() == initial)
            return _request(stack, open_peer, remaining, obs)

        receipt = guard.reconcile(sample, fresh, Destination(), reopen, budget)
        (reader_fd, final), = sealed
        _need(receipt.compressed_bytes == final[2])
        _need(_stamp(os.fstat(reader_fd)) == byname() == final)
    _need(sample() == initial and byname() == final)
    room(0)
    return receipt


def archive_candidate(*args):
    # No external output. A failure leaves every existing or partial file
    # untouched. Never reuse that name. Caller must durably bind a successful
    # receipt to source, archive and generation before any separate decision.
    try:
        return _private_pair(*args)
    except Exception:
        return None
