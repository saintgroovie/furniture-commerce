"""Root-only, one lifecycle step. Never starts, stops or deletes a container or file."""
import hashlib
import json
import os
import re
import stat
import sys
import time

# The installation verifier pins this complete root-owned directory and its parents.
if __name__ == "__main__":
    if not (sys.flags.isolated and sys.flags.dont_write_bytecode and os.geteuid() == 0):
        raise SystemExit(2)
    sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))

from closed_successor import Binding, _save, closed_successor
from engine import Engine, RDIR, directory, identity, unique
from retained_guard import Part, Retained
from retained_native import _need, _stamp

ROOT = "/var/lib/woodright-log-history"
MARGIN = 1024**2
FLOOR = 10 * 1024**3
KEYS = "action operation service role cid image policy deadline_ns start before receipt evidence reserve_bytes".split()
BOUND = "operation service role cid image policy evidence reserve_bytes".split()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("ascii")


def validate(q):
    _need(type(q) is dict and set(q) == set(KEYS))
    _need(q["action"] in ("before_start", "seal", "verify"))
    _need(q["service"] in ("storefront", "backend") and q["policy"] in ("original", "bounded"))
    _need(q["role"] in ("original", "candidate", "return"))
    _need(q["start"] in ("existing", "pending", "started", "failed"))
    _need((q["role"] == "original") == (q["start"] == "existing"))
    if q["role"] == "original" and q["service"] == "backend":
        _need(q["policy"] == "bounded")  # initial BE has a separate live-prefix protocol
    if q["action"] == "before_start":
        _need(q["start"] in ("existing", "pending"))
    _need(type(q["deadline_ns"]) is int and 0 < q["deadline_ns"] - time.monotonic_ns() < 86400 * 10**9)
    _need(type(q["reserve_bytes"]) is int and FLOOR <= q["reserve_bytes"] < 2**63)
    _need(re.fullmatch("sha256:[0-9a-f]{64}", q["image"]))
    for key in ("operation", "cid", "evidence", "before", "receipt"):
        if (key == "before" and q["action"] == "before_start") or (key == "receipt" and q["action"] != "verify"):
            _need(q[key] is None)
        else:
            width = 32 if key == "operation" else 64
            _need(re.fullmatch("[a-f0-9]{%d}" % width, q[key]) and q[key] != "0"*width)


def _private(parent, name, create=False):
    if create:
        os.mkdir(name, 0o700, dir_fd=parent)
        os.fsync(parent)
    fd = os.open(name, RDIR, dir_fd=parent)
    try:
        s = os.fstat(fd)
        _need(stat.S_IMODE(s.st_mode) == 0o700 and s.st_uid == 0 and s.st_nlink)
        _need(os.path.samestat(s, os.stat(name, dir_fd=parent, follow_symlinks=False)))
        _need(identity(fd)[::2] == identity(parent)[::2])
        return fd
    except BaseException:
        os.close(fd)
        raise


def workspace(q, create):
    parent = directory("/var/lib")
    try:
        if create:
            try:
                os.mkdir("woodright-log-history", 0o700, dir_fd=parent)
            except FileExistsError:
                pass
            os.fsync(parent)
        root = _private(parent, "woodright-log-history")
        try:
            leaf = "-".join((q["operation"], q["service"], q["role"]))
            return _private(root, leaf, create)
        finally:
            os.close(root)
    finally:
        os.close(parent)


def read_at(fd, name, check, expected, limit=16384, data=True):
    check()
    opened = os.open(name, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=fd)
    try:
        stamp = _stamp(os.fstat(opened))
        _need(0 < stamp[2] <= limit and stamp[0] == os.fstat(fd).st_dev)
        h = hashlib.sha256()
        body = bytearray()
        left = stamp[2]
        while left:
            check()
            block = os.read(opened, min(65536, left))
            _need(block)
            h.update(block)
            if data:
                body.extend(block)
            left -= len(block)
        _need(h.hexdigest() == expected and not os.read(opened, 1))
        _need(stamp == _stamp(os.fstat(opened)) == _stamp(
            os.stat(name, dir_fd=fd, follow_symlinks=False)))
    finally:
        os.close(opened)
    check()
    return (json.loads(body, object_pairs_hook=unique) if data else None), list(stamp)


def state(q, x, initial):
    fresh = q["start"] != "existing"
    _need(x["has_path"] == bool(x["parts"]))
    if initial and not fresh:
        _need(x["running"] and x["pid"] > 0 and x["status"] == "running")
        _need(x["started"] >= x["created"] and x["has_path"] and not x["error"])
        return "live"
    _need(not x["running"] and x["pid"] == 0)
    if initial or q["start"] == "pending":
        _need(x["status"] == "created" and not x["started"] and not x["finished"])
        _need(not x["error"] and x["exit"] == 0 and not x["has_path"])
        return "pristine"
    if q["start"] == "failed":
        # The controller must have a definitive first start failure, not a timeout.
        _need(x["error"] and x["exit"] != 0 and x["status"] == "created")
        _need(not x["started"] and not x["finished"])
        return "closed" if x["has_path"] else "failed-no-source"
    _need(x["status"] == "exited" and x["started"] >= x["created"])
    _need(x["finished"] >= x["started"] and x["has_path"])
    return "closed"


def transition(q, before, now):
    state(q, before, True)
    kind = state(q, now, False)
    _need(all(now[k] == before[k] for k in ("engine", "parent", "created")))
    if q["start"] == "existing":
        _need(now["started"] == before["started"])
        # All parts present before stopping must survive, even when rotated.
        shift = len(now["parts"]) - len(before["parts"])
        _need(shift >= 0)
        for old, final in zip(before["parts"], now["parts"]):
            _need(final[0] == old[0] + shift and final[1:3] == old[1:3])
            _need(final[3] == old[3] if old[0] else final[3] >= old[3])
    return kind


def cap(size):
    # Fail closed on growth beyond the actual disk budget, never pre-credit removal.
    _need(0 <= size <= 0xffffffff - 31)
    return size + size // 16 + MARGIN


def transaction(q, fd, eng):
    place = identity(fd)
    key = {k: q[k] for k in BOUND}
    bind = dict(request=key, archive_dir=place, schema="wr-history-v1")

    def check(extra=0):
        eng.remaining()
        v = os.fstatvfs(fd)
        _need(v.f_frsize > 0 and v.f_bavail * v.f_frsize >= q["reserve_bytes"] + MARGIN + extra)

    def custody():
        check()
        other = workspace(q, False)
        try:
            _need(identity(other) == place == identity(fd))
        finally:
            os.close(other)

    def sample():
        custody()
        row = eng.observe(q)
        _need(row["parent"][0] == place[0])
        return row

    def write(name, obj, stable):
        raw = encode(obj)
        _need(0 < len(raw) <= 16384)
        check(16384)
        _save(fd, name, raw, stable)
        stable()
        return digest(raw)

    before_name = "before.json"
    if q["action"] == "before_start":
        a = sample()
        state(q, a, True)
        if q["start"] == "existing":
            check(cap(sum(x[3] for x in a["parts"])) + 2 * 16384)
        def precheck():
            custody()
            if q["start"] == "pending":
                _need(sample() == a)
        return write(before_name, dict(bind, source=a), precheck)

    pre, pre_stamp = read_at(fd, before_name, check, q["before"])
    a = pre["source"]
    _need(pre == dict(bind, source=a))
    b = sample()
    kind = transition(q, a, b)
    final = dict(bind, before=q["before"], before_stamp=pre_stamp,
                 start=q["start"], source=b, disposition=kind)

    def stable():
        _need(sample() == b)
        _need(list(_stamp(os.stat(before_name, dir_fd=fd, follow_symlinks=False))) == pre_stamp)

    archive = "successor-" + q["operation"] + ".mux.gz.candidate"
    inner = "successor-" + q["operation"] + ".receipt.candidate"
    if kind == "closed":
        pieces = tuple(Part(*p) for p in b["parts"])
        profile = ("json-file", "50m", "5") if q["policy"] == "bounded" else ("json-file", "", "")
        generation = digest(encode([key, q["before"], b]))
        pin = Binding(q["service"], q["cid"], generation, digest(encode(b["engine"])),
                      ROOT, place[2], place[0], place[1], pieces[-1].inode, q["operation"])
        # True assertions require the operator's independently accepted custody
        # evidence, plus qualified stock Engine, source and lifecycle checks here.
        obs = Retained(q["cid"], generation, q["operation"], b["finished"], profile,
                       pieces, True, True, True, True, True, q["evidence"])
        budget = cap(obs.logical_size)

        def observe():
            stable()
            return pin, obs

        if q["action"] == "seal":
            inner_hash = closed_successor(pin, fd, observe, eng.peer, check,
                                          eng.deadline / 1e9, budget, q["reserve_bytes"],
                                          MARGIN, finished_ns=b["finished"], proof_pin=q["evidence"])
        else:
            record, _ = read_at(fd, "sealed.json", check, q["receipt"])
            inner_hash = record["archive_receipt"]
        meta, inner_stamp = read_at(fd, inner, check, inner_hash)
        _need(encode(meta["binding"]) == encode(pin._asdict()))
        expected = dict(obs._asdict(), parts=[p._asdict() for p in pieces],
                        retained_bytes=obs.logical_size)
        _need(encode(meta["source"]) == encode(expected))
        if obs.logical_size:
            _need(meta["archive"] == archive and meta["format"] == "wr-retained-mux-v1")
            _, packed = read_at(fd, archive, check, meta["gzip_sha256"], budget, False)
            _need(meta["stamp"] == packed and packed[2] == meta["verified"]["compressed_bytes"])
        else:
            _need(meta["archive"] is None and meta["verified_empty_passes"] == 2 and
                  meta["format"] == "wr-retained-empty-v1" and archive not in os.listdir(fd))
        final.update(archive_receipt=inner_hash, receipt_stamp=inner_stamp)
    else:
        _need(not a["has_path"] and not b["has_path"])
        _need(kind in ("pristine", "failed-no-source"))
        _need(not {archive, inner}.intersection(os.listdir(fd)))
        final.update(archive_receipt=None)

    stable()
    if q["action"] == "seal":
        return write("sealed.json", final, stable)
    accepted, _ = read_at(fd, "sealed.json", check, q["receipt"])
    _need(accepted == final)
    stable()
    return q["receipt"]


def run():
    os.umask(0o077)
    _need(len(sys.argv) == 1 and os.geteuid() == 0)
    raw = sys.stdin.buffer.read(4097)
    _need(0 < len(raw) <= 4096)
    q = json.loads(raw.decode("ascii"), object_pairs_hook=unique)
    validate(q)
    eng = Engine(q["deadline_ns"])
    fd = workspace(q, q["action"] == "before_start")
    try:
        answer = transaction(q, fd, eng)
    finally:
        os.close(fd)
    eng.remaining()
    _need(re.fullmatch("[a-f0-9]{64}", answer))
    _need(os.write(1, (answer + "\n").encode("ascii")) == 65)


if __name__ == "__main__":
    try:
        run()
    except BaseException:
        raise SystemExit(2) from None
