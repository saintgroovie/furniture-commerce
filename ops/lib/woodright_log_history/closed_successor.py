"""Closed Woodright service history. No CLI, host or control actions.
Caller supplies a pinned private 0700 directory fd and holds exclusive custody
over it, source, paths, daemon, mount and lifecycle until final adjudication.
observe() -> fresh (Binding, Observation) under the exact approved contract.
checkpoint() raises on lost custody, stale state, exhausted time or resources.
Failure or missing return always means HOLD, even if a candidate exists.
"""
import contextlib
import hashlib
import json
import os
import re
import stat
import time
from typing import NamedTuple

import retained_native as native
from retained_native import _need, _stamp, guard


class Binding(NamedTuple):
    role: str
    container_id: str
    generation: str
    engine_epoch: str
    volume: str
    mount_id: int
    device: int
    directory_inode: int
    log_inode: int
    operation: str


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def _flush_pair(fd, directory):
    os.fsync(fd)
    os.fsync(directory)


def _save(directory, leaf, body, check):
    """Reserve new name, sync file AND directory, then reopen independently."""
    check()
    fd = os.open(leaf, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW,
                 0o600, dir_fd=directory)
    try:
        _need(os.write(fd, body) == len(body))
        _flush_pair(fd, directory)
        written = _stamp(os.fstat(fd))
        _need(written[2] == len(body))
    finally:
        os.close(fd)
    check()
    fd = os.open(leaf, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                 dir_fd=directory)
    try:
        _need(written == _stamp(os.fstat(fd)))
        _need(os.read(fd, len(body) + 1) == body and os.read(fd, 1) == b"")
        _need(written == _stamp(os.fstat(fd)) == _stamp(
            os.stat(leaf, dir_fd=directory, follow_symlinks=False)))
    finally:
        os.close(fd)
    check()
    return written


def closed_successor(pin, directory, observe, open_peer, checkpoint,
                     deadline, budget, reserve, slack, *, finished_ns, proof_pin):
    """Return local receipt fingerprint only. Never an authorization to replace."""
    _need(type(pin) is Binding and pin.role in ("backend", "storefront"))
    _need(all(type(s) is str and 0 < len(s) <= 256 and s.isascii() and
              s.isprintable() and s.strip() for s in pin[:5]))
    _need(type(pin.operation) is str and re.fullmatch("[0-9a-f]{32}", pin.operation))
    _need(all(type(k) is int and k > 0 for k in (*pin[5:9], budget, reserve, slack)))
    _need(slack >= 1048576)
    _need(type(finished_ns) is int and finished_ns >= 0)
    _need(type(proof_pin) is str and re.fullmatch("[a-f0-9]{64}", proof_pin))
    prefix = "successor-" + pin.operation
    archive = prefix + ".mux.gz.candidate"
    receipt = prefix + ".receipt.candidate"

    def room(extra=0):
        checkpoint()
        d = os.fstat(directory)
        _need(stat.S_ISDIR(d.st_mode) and stat.S_IMODE(d.st_mode) == 0o700 and
              d.st_uid == 0 and d.st_nlink > 0 and
              (d.st_dev, d.st_ino) == (pin.device, pin.directory_inode))
        v = os.fstatvfs(directory)
        _need(v.f_frsize > 0 and v.f_bavail * v.f_frsize >= reserve + slack + extra)
        _need(0 < deadline - time.monotonic() < 86400)

    def sample():
        room()
        current, obs = observe()
        _need(type(current) is Binding and current == pin)
        guard._qualified(obs)
        _need((obs.operation, obs.finished_ns, obs.ordered_distinct_ranges_proof) ==
              (pin.operation, finished_ns, proof_pin))
        _need((obs.container_id, obs.generation, obs.device, obs.inode) ==
              (pin.container_id, pin.generation, pin.device, pin.log_inode))
        return obs

    def stamp(leaf):
        st = _stamp(os.stat(leaf, dir_fd=directory, follow_symlinks=False))
        _need(st[0] == pin.device and all(st[1] != p.inode for p in initial.parts))
        return st

    initial = sample()
    room(budget if initial.logical_size else 16384)
    for leaf in (archive, receipt):
        try:
            os.stat(leaf, dir_fd=directory, follow_symlinks=False)
        except FileNotFoundError:
            continue
        raise ValueError("occupied name")

    def unchanged():
        _need(sample() == initial)
        return initial

    source = dict(initial._asdict(), parts=[p._asdict() for p in initial.parts],
                  retained_bytes=initial.logical_size)
    if initial.logical_size == 0:
        def remaining():
            room(16384)
            left = deadline - time.monotonic()
            _need(0 < left < 86400)
            return min(15.0, left)

        def empty_check():
            unchanged()
            room(16384)
            try:
                os.stat(archive, dir_fd=directory, follow_symlinks=False)
            except FileNotFoundError:
                return
            raise ValueError("unexpected archive")

        with contextlib.ExitStack() as stack:
            def fresh(obs):
                _need(obs == initial and unchanged() == initial)
                return native._request(stack, open_peer, remaining, obs)
            guard.verify_empty(unchanged, fresh)
        empty_check()
        body = json.dumps(dict(format="wr-retained-empty-v1", binding=pin._asdict(),
                               source=source, archive=None, verified_empty_passes=2,
                               candidate_only=True), sort_keys=True, separators=(",", ":"),
                          allow_nan=False).encode("ascii")
        _need(0 < len(body) <= 16384)
        saved = _save(directory, receipt, body, empty_check)
        _need(saved == stamp(receipt))
        empty_check()
        return _sha(body)

    # The approved adapter compares the entire decompressed mux with a fresh
    # second native stream. It also checks final bytes, coverage and EOF twice.
    result = native.archive_candidate(directory, archive, unchanged, open_peer,
                                      room, deadline, budget, reserve + slack)
    _need(result is not None)
    unchanged()
    sealed = stamp(archive)
    _need(0 < result.compressed_bytes == sealed[2] <= budget)
    _need(result.plain_bytes > 0 and re.fullmatch("[0-9a-f]{64}", result.sha256))
    # Bind the actual compressed bytes for future reads without another export.
    fd = os.open(archive, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                 dir_fd=directory)
    try:
        _need(_stamp(os.fstat(fd)) == sealed)
        digest = hashlib.sha256()
        left = sealed[2]
        while left:
            room()
            part = os.read(fd, min(left, 65536))
            _need(part)
            digest.update(part)
            left -= len(part)
        _need(os.read(fd, 1) == b"" and _stamp(os.fstat(fd)) == sealed)
    finally:
        os.close(fd)

    def check():
        unchanged()
        _need(stamp(archive) == sealed)
        room(16384)

    body = json.dumps(dict(format="wr-retained-mux-v1", binding=pin._asdict(),
                           source=source, archive=archive,
                           stamp=sealed, gzip_sha256=digest.hexdigest(),
                           verified=result._asdict(), candidate_only=True),
                      sort_keys=True, separators=(",", ":"), allow_nan=False).encode("ascii")
    _need(0 < len(body) <= 16384)
    saved = _save(directory, receipt, body, check)
    _need(saved == stamp(receipt) and saved[1] != sealed[1])
    check()
    return _sha(body)
