"""Fixed node profile. Only metadata and direct, credential-checked Engine peers."""
import calendar
import datetime
import json
import os
import re
import socket
import stat
import struct
import subprocess
import time
from pathlib import Path

from retained_native import _need

PROJECT = "woodright-public-production"
SOCK = "/var/run/docker.sock"
RDIR = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
DRIVER = {"max-size": "50m", "max-file": "5"}


def unique(items):
    result = {}
    for k, v in items:
        _need(k not in result)
        result[k] = v
    return result


def ns(text):
    if text == "0001-01-01T00:00:00Z":
        return 0
    m = re.fullmatch(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d{1,9}))?Z", text, re.ASCII)
    _need(m)
    t = datetime.datetime(*(int(n) for n in m.groups()[:6]))
    result = calendar.timegm(t.utctimetuple()) * 10**9 + int((m[7] or "").ljust(9, "0"))
    _need(result > 0)
    return result


def directory(path):
    _need(path.startswith("/"))
    fd = os.open("/", RDIR)
    try:
        for name in path[1:].split("/"):
            _need(name not in ("", ".", ".."))
            sub = os.open(name, RDIR, dir_fd=fd)
            os.close(fd)
            fd = sub
            d = os.fstat(fd)
            _need(d.st_uid == 0 and not d.st_mode & 0o022 and d.st_nlink)
        return fd
    except BaseException:
        os.close(fd)
        raise


def identity(fd):
    d = os.fstat(fd)
    match = re.search(rb"^mnt_id:\s+([0-9]+)$", Path("/proc/self/fdinfo/%d" % fd).read_bytes(), re.M)
    _need(match and d.st_ino and d.st_nlink)
    return [d.st_dev, d.st_ino, int(match[1])]


def inventory(cid):
    """No log contents or paths from inspect used for file access."""
    _need(re.fullmatch("[a-f0-9]{64}", cid))
    path = "/var/lib/docker/containers/" + cid
    fd = directory(path)
    try:
        parent = identity(fd)
        name = cid + "-json.log"
        before = os.fstat(fd)
        parts = []
        # Never follow symbolic links or mounted substitutes, including bind mounts.
        with open("/proc/self/mountinfo", "rb") as mounts:
            for row in mounts:
                mount = row.split()[4]
                _need(mount != path.encode() and not mount.startswith(path.encode() + b"/"))
        with os.scandir(fd) as entries:
            for i, e in enumerate(entries):
                _need(i < 128)
                if not e.name.startswith(name):
                    continue
                suffix = e.name[len(name):]
                _need(suffix in ("", ".1", ".2", ".3", ".4"))
                st = os.stat(e.name, dir_fd=fd, follow_symlinks=False)
                _need(stat.S_ISREG(st.st_mode) and not st.st_mode & 0o022 and
                      st.st_uid == 0 and st.st_nlink == 1 and st.st_dev == parent[0])
                _need(min(st.st_ino, st.st_mtime_ns, st.st_ctime_ns) > 0 and st.st_size >= 0)
                parts.append([int(suffix[1:] or 0), st.st_dev, st.st_ino,
                              st.st_size, st.st_mtime_ns, st.st_ctime_ns])
        _need(before.st_ctime_ns == os.fstat(fd).st_ctime_ns and identity(fd) == parent)
        parts.sort(reverse=True)
        _need([p[0] for p in reversed(parts)] == list(range(len(parts))))
        _need(len({p[2] for p in parts}) == len(parts))
        _need(all(p[3] >= 50_000_000 for p in parts[:-1]))
        return parent, parts
    finally:
        os.close(fd)


class Peer(socket.socket):
    """A systemd socket activator need not be the process writing responses."""
    def __init__(self, pid, limit):
        super().__init__(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            self.pid = pid
            self.settimeout(limit)
            self.connect(SOCK)
            self.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
        except BaseException:
            self.close()
            raise

    def recv_into(self, dest):
        n, anc, flags, _ = self.recvmsg_into([dest], socket.CMSG_SPACE(12))
        _need(not flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC))
        if n:
            _need(len(anc) == 1 and anc[0][:2] == (socket.SOL_SOCKET, socket.SCM_CREDENTIALS))
            sender, uid, _ = struct.unpack("=iII", anc[0][2])
            _need(sender == self.pid and uid == 0)
        return n


def version(peer, remaining):
    peer.sendall(b"GET /version HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\n\r\n")
    buf = bytearray(8192)
    data = bytearray()
    while True:
        peer.settimeout(remaining())
        n = peer.recv_into(buf)
        if not n:
            break
        data.extend(buf[:n])
        _need(len(data) <= 32768)
    head, sep, body = bytes(data).partition(b"\r\n\r\n")
    _need(sep and re.fullmatch(rb"HTTP/1[.][01] 200 OK", head.split(b"\r\n")[0]))
    _need(b"\r\ntransfer-encoding:" not in head.lower())
    for line in head.split(b"\r\n")[1:]:
        if line.lower().startswith(b"content-length:"):
            _need(line.split(b":", 1)[1].strip() == str(len(body)).encode())
    v = json.loads(body, object_pairs_hook=unique)
    _need(v["Version"] == "28.5.0" and (v["Os"], v["Arch"]) == ("linux", "amd64"))
    _need(v["GitCommit"] in ("cd04830", "cd048300a48700294339c9c91d2dcc691cb8f63b"))


class Engine:
    def __init__(self, deadline):
        self.deadline = deadline
        self.epoch = self.service()
        with self.peer() as stream:
            version(stream, self.remaining)
        _need(self.service() == self.epoch)

    def remaining(self):
        left = self.deadline - time.monotonic_ns()
        _need(0 < left < 86400 * 10**9)
        return min(4.0, left / 1e9)

    def run(self, args):
        result = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, check=True, timeout=self.remaining(),
                                env={"PATH": "/usr/bin:/bin", "LC_ALL": "C", "HOME": "/nonexistent",
                                     "DOCKER_CONFIG": "/nonexistent", "DOCKER_API_VERSION": "1.51"})
        _need(0 < len(result.stdout) <= 4096)
        line, = result.stdout.decode("utf-8").splitlines()
        return line

    def service(self):
        def field(name, tag):
            row = self.run(["/usr/bin/busctl", "--system", "--no-pager", "get-property",
                            "org.freedesktop.systemd1", "/org/freedesktop/systemd1/unit/docker_2eservice",
                            "org.freedesktop.systemd1.Service", name])
            _need(re.fullmatch(tag + r" [1-9][0-9]{0,19}", row))
            return int(row.split()[1])

        pid = field("MainPID", "u")
        start = field("ExecMainStartTimestamp", "t")
        _need(pid > 1 and pid == field("ExecMainPID", "u"))
        exe = os.stat("/usr/bin/dockerd", follow_symlinks=False)
        _need(stat.S_ISREG(exe.st_mode) and exe.st_uid == 0 and not exe.st_mode & 0o022)
        _need(os.path.samestat(exe, os.stat("/proc/%d/exe" % pid)))
        sock = os.stat(SOCK, follow_symlinks=False)
        _need(stat.S_ISSOCK(sock.st_mode) and sock.st_uid == 0 and not sock.st_mode & 2)
        return [pid, start, exe.st_dev, exe.st_ino, sock.st_dev, sock.st_ino,
                Path("/proc/sys/kernel/random/boot_id").read_text().strip()]

    def peer(self):
        return Peer(self.epoch[0], self.remaining())

    def observe(self, request):
        _need(self.service() == self.epoch)
        fields = [".Id", ".Image", ".Name", ".Created", ".State.StartedAt", ".State.FinishedAt",
                  ".State.Status", ".State.Pid", ".State.Running", ".State.Paused",
                  ".State.Restarting", ".State.Dead", ".RestartCount", ".Config.Tty",
                  ".HostConfig.AutoRemove", ".HostConfig.LogConfig.Type", ".HostConfig.LogConfig.Config",
                  ".LogPath", 'index .Config.Labels "com.docker.compose.project"',
                  'index .Config.Labels "com.docker.compose.service"', 'ne .State.Error ""',
                  ".State.ExitCode"]
        fmt = "[" + ",".join("{{json (" + f + ")}}" for f in fields) + "]"
        row = self.run(["/usr/bin/docker", "--host=unix://" + SOCK, "inspect", "--type",
                        "container", "--format", fmt, request["cid"]])
        data = json.loads(row, object_pairs_hook=unique)
        _need(type(data) is list)
        (cid, image, name, created, started, finished, status, pid, running, paused,
         restarting, dead, restarts, tty, auto, driver, opts, logpath, project,
         service, error, code) = data
        _need(cid == request["cid"] and image == request["image"])
        _need(project == PROJECT and service == request["service"] and
              name == "/" + PROJECT + "-" + service)
        _need(all(type(x) is int for x in (pid, restarts, code)) and restarts == 0)
        _need(all(x is False for x in (paused, restarting, dead, tty, auto)))
        _need(type(error) is bool and type(running) is bool and pid >= 0)
        _need(driver == "json-file" and opts == (DRIVER if request["policy"] == "bounded" else {}))
        _need(logpath in ("", "/var/lib/docker/containers/" + cid + "/" + cid + "-json.log"))
        creation = ns(created)
        _need(creation > (self.epoch[1] + 1) * 1000)
        parent, parts = inventory(cid)
        _need((request["policy"] == "bounded" or len(parts) <= 1) and bool(parts) == bool(logpath))
        _need(self.service() == self.epoch)
        return dict(engine=self.epoch, created=creation, started=ns(started), finished=ns(finished),
                    status=status, pid=pid, running=running, error=error, exit=code, parent=parent,
                    has_path=bool(logpath), parts=parts)
