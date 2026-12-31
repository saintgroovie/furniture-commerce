"""Root side of cutover-public-production-pair.sh. No standalone maintenance mode.

The publisher provisions a single-use, root-private decision bound to Gate A.
All destructive transitions require the native exclusive lock, a closed receipt
and a fresh generation check. No command is retried after loss of its reply.
"""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import time

ROOT = Path("/var/lib/woodright-log-cutover")
LOCK = Path("/srv/woodright/locks/public_production/live-cutover.lock")
CODE = Path("/etc/dokploy/compose/woodright-public-production/code")
YAML = CODE / "docker-compose.yml"
ENV = CODE / ".env"
HISTORY = Path(__file__).parent / "woodright_log_history/cli.py"
PROJECT = "woodright-public-production"
ROLES = ("backend", "storefront")
FLOOR = 10 * 1024**3
NS = 1_000_000_000
OPTIONS = {"max-size": "50m", "max-file": "5"}
SAFE_ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/nonexistent", "LC_ALL": "C",
            "DOCKER_CONFIG": "/nonexistent", "DOCKER_HOST": "unix:///var/run/docker.sock"}
COMPOSE = ["/usr/bin/docker", "compose", "-f", str(YAML), "--env-file", str(ENV),
           "--project-name", PROJECT]
FLAGS = ["up", "--no-start", "--no-deps", "--no-build", "--pull", "never", "--force-recreate"]


class Hold(Exception):
    pass


def require(ok):
    if not ok:
        raise Hold()


def hexid(value, n=64):
    require(isinstance(value, str) and re.fullmatch("[a-f0-9]{%d}" % n, value) and value != "0"*n)
    return value


def distinct(pairs):
    require(len(pairs) == len(dict(pairs)))
    return dict(pairs)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_file(path, private=False):
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_size <= 2**20)
    if private:
        require(st.st_uid == 0 and stat.S_IMODE(st.st_mode) == 0o600)
    with path.open("rb") as f:
        require(os.path.samestat(st, os.fstat(f.fileno())))
        data = f.read(2**20+1)
    last = path.lstat()
    require(len(data) == st.st_size and os.path.samestat(last, st)
            and last.st_ctime_ns == st.st_ctime_ns and last.st_mtime_ns == st.st_mtime_ns)
    return data


def private_dir(path):
    st = path.lstat()
    require(path.resolve(strict=True) == path and stat.S_ISDIR(st.st_mode)
            and st.st_uid == 0 and stat.S_IMODE(st.st_mode) == 0o700)


def sync_dir(path):
    fd = os.open(path, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def record(path, value):
    data = json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    with path.open("xb") as file:
        require(file.write(data) == len(data))
        file.flush()
        os.fsync(file.fileno())
    sync_dir(path.parent)
    require(read_file(path, True) == data)
    return digest(data)


def locked():
    # A *second* description must contend. The inherited description must
    # already own the exclusive flock, otherwise its LOCK_NB also fails.
    require(os.geteuid() == 0 and os.path.samestat(os.fstat(0), LOCK.lstat()))
    with LOCK.open("rb") as probe:
        try:
            fcntl.flock(probe, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            fcntl.flock(0, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return
        raise Hold()


def run(argv, data=None, *, compose=False, serial=None):
    # No shell, inherited Docker context, stdin prompt, raw output or retry.
    # Do not cancel a mutating worker at the response deadline. Its enclosing
    # supervisor must retain the lease through quiescence and reconciliation.
    inherited = os.dup(0)
    try:
        keep = (inherited,) if serial is None else (inherited, serial)
        result = subprocess.run(argv, input=data, stdin=subprocess.DEVNULL if data is None else None,
                                stdout=subprocess.DEVNULL if compose else subprocess.PIPE,
                                stderr=subprocess.DEVNULL if compose else subprocess.PIPE,
                                cwd="/", pass_fds=keep, env=SAFE_ENV, check=False)
    finally:
        os.close(inherited)
    require(result.returncode == 0)
    if not compose:
        require(not result.stderr and len(result.stdout) <= 65536)
        return result.stdout


def load_engine(plan, deadline):
    folder = Path("/usr/local/lib/woodright-log-cutover")
    require(Path(__file__) == folder / "woodright-log-cutover.py")
    require(set(folder.iterdir()) == {Path(__file__), HISTORY.parent})
    names = {"cli.py", "engine.py", "history_stream.py", "history_encoded_guard.py",
             "retained_guard.py", "retained_native.py", "closed_successor.py"}
    require({p.name for p in HISTORY.parent.iterdir()} == names)
    pins = plan["modules"]
    require(set(pins) == names)
    for path in (HISTORY.parent, *HISTORY.parent.parents):
        st = path.lstat()
        require(st.st_uid == 0 and stat.S_ISDIR(st.st_mode) and not st.st_mode & 0o022)
    for name in names:
        path = HISTORY.parent / name
        st = path.lstat()
        require(st.st_uid == 0 and not st.st_mode & 0o022)
        require(digest(read_file(path)) == hexid(pins[name]))
    sys.path.insert(0, str(HISTORY.parent))
    from engine import Engine
    eng = Engine(deadline)
    require(eng.epoch == plan["epoch"])
    return eng


def post(engine, cid, action, timeout):
    # No CLI exit code or proxy response can stand in for a definitive failure.
    require(action in ("start", "stop") and timeout > 0)
    require(engine.service() == engine.epoch)
    request = ("POST /v1.51/containers/%s/%s HTTP/1.0\r\nHost: localhost\r\n"
               "Content-Length: 0\r\nConnection: close\r\n\r\n" % (hexid(cid), action))
    with engine.peer() as peer:
        peer.sendall(request.encode("ascii"))
        buf = bytearray(8192)
        raw = bytearray()
        while True:
            left = (engine.deadline - time.monotonic_ns()) / NS
            require(left > 0)
            peer.settimeout(min(left, timeout))
            size = peer.recv_into(buf)
            if not size:
                break
            raw.extend(buf[:size])
            require(len(raw) <= 65536)
    require(engine.service() == engine.epoch)
    head, sep, body = bytes(raw).partition(b"\r\n\r\n")
    require(sep)
    status, *headers = head.split(b"\r\n")
    lengths = []
    for line in headers:
        key, delim, value = line.partition(b":")
        require(delim and key.strip() == key and key.lower() != b"transfer-encoding")
        if key.lower() == b"content-length":
            lengths.append(value.strip())
    if re.fullmatch(rb"HTTP/1\.[01] 204 No Content", status):
        require(not body and lengths in ([], [b"0"]))
        return True
    require(action == "start" and re.fullmatch(rb"HTTP/1\.[01] 500 Internal Server Error", status))
    require(lengths == [str(len(body)).encode("ascii")])
    error = json.loads(body, object_pairs_hook=distinct)
    require(isinstance(error.get("message"), str) and error["message"].strip())
    return False


# Avoid inspect payloads containing application environment, args or log text.
FIELDS = (
    ".Id", ".Name", ".Image", ".Config.Image", ".State.Status",
    ".State.Running", ".State.Restarting", ".State.Paused", ".State.Dead",
    ".State.Pid", ".State.StartedAt", ".RestartCount", ".HostConfig.AutoRemove",
    ".Config.Tty", ".HostConfig.LogConfig.Type", ".HostConfig.LogConfig.Config",
    'index .Config.Labels "com.docker.compose.project"',
    'index .Config.Labels "com.docker.compose.service"',
    "ne .State.Error \"\"",
)
FORMAT = "[" + ",".join("{{json (" + part + ")}}" for part in FIELDS) + "]"


def inspect_one(service):
    raw = run(["/usr/bin/docker", "container", "ls", "-aq", "--no-trunc",
               "--filter", "label=com.docker.compose.project=" + PROJECT,
               "--filter", "label=com.docker.compose.service=" + service])
    cid = hexid(raw.decode("ascii").strip())
    (actual, name, image, ref, status, running, restarting, paused, dead, pid, started,
     restarts, auto, tty, driver, options, project, kind, error) = json.loads(
        run(["/usr/bin/docker", "container", "inspect", "--format", FORMAT, cid]))
    require(actual == cid and project == PROJECT and kind == service
            and name == "/" + PROJECT + "-" + service)
    require((restarting, paused, dead, auto, tty) == (False,)*5 and driver == "json-file")
    require(options in ({}, OPTIONS) and type(restarts) is int and restarts >= 0)
    require(status in ("created", "running", "exited") and type(pid) is int and pid >= 0)
    require((status == "running") == running == (pid > 0))
    return dict(cid=cid, image=image, ref=ref, status=status, started=started, error=error,
                restarts=restarts, policy="bounded" if options == OPTIONS else "original")


def image_id(ref):
    value = run(["/usr/bin/docker", "image", "inspect", "--format", "{{.Id}}", ref])
    return value.decode("ascii").strip()


def same(obj, pin):
    require(all(obj[key] == pin[key] for key in ("cid", "image", "ref", "policy",
                                                   "started", "restarts")))


def healthy(obj):
    require(obj["status"] == "running" and obj["error"] is False)
    out = run(["/usr/bin/docker", "container", "inspect", "--format",
               "{{.State.Health.Status}}", obj["cid"]])
    require(out == b"healthy\n")


def check_plan(plan, args):
    approval, component, source, helper, be, sf, old_be, old_sf, new_be, new_sf = args
    require(component in (*ROLES, "pair") and type(plan["schema"]) is int and plan["schema"] == 1)
    require(plan["decision"] == "ALLOW_ONCE" and plan["retry"] == 0)
    require(plan["approval"] == hexid(approval) and plan["component"] == component)
    require(plan["source"] == hexid(source, 40) and plan["helper"] == hexid(helper, 40))
    hexid(plan["operation"], 32)
    hexid(plan["supervisor_sha256"])
    hexid(plan["compose_sha256"])
    hexid(plan["env_before"])
    hexid(plan["env_forward"])
    require(plan["custody"] is True and plan["recovery_funded"] is True)
    require(set(plan["services"]) == set(ROLES))
    for key in ("stop_before_ns", "forward_until_ns", "return_until_ns",
                "expires_utc_ns", "reserve_bytes"):
        require(type(plan[key]) is int)
    require(plan["stop_before_ns"] < plan["forward_until_ns"] < plan["return_until_ns"])
    require(FLOOR < plan["reserve_bytes"] < 2**63)
    require(be != sf)
    for service, cid, old, target in zip(ROLES, (be, sf), (old_be, old_sf), (new_be, new_sf)):
        base = plan["services"][service]
        require(base["cid"] == hexid(cid) and base["ref"] == old and base["target_ref"] == target)
        for ref in (old, target):
            require(re.fullmatch(r"ghcr\.io/saintgroovie/woodright-" + service + "@sha256:[a-f0-9]{64}", ref))
        require(base["policy"] in ("original", "bounded") and type(base["restarts"]) is int)
        for key in ("image", "target_image"):
            require(re.fullmatch("sha256:[a-f0-9]{64}", base[key]))
        if component not in ("pair", service):
            require(old == target and base["image"] == base["target_image"])
        elif service == "backend":
            # Never stop the large unbounded backend via the short adapter.
            require(base["policy"] == "bounded" and plan["backend_window"] is True)


class Transaction:
    def __init__(self, action, args, expected):
        locked()
        private_dir(ROOT)
        self.decision = ROOT / (hexid(args[0]) + ".json")
        raw = read_file(self.decision, True)
        self.evidence = digest(raw)
        require(self.evidence == hexid(expected))
        self.plan = p = json.loads(raw, object_pairs_hook=distinct)
        check_plan(p, args)
        self.scope = ROLES if p["component"] == "pair" else (p["component"],)
        self.path = ROOT / p["operation"]
        self.reverting = action in ("allow_restore", "return", "check_return")
        self.deadline = p["return_until_ns" if self.reverting else "forward_until_ns"]
        require(p["expires_utc_ns"] - time.time_ns() >= p["return_until_ns"] - time.monotonic_ns() > 0)
        self.engine = load_engine(p, self.deadline)
        self.env = p["env_before" if self.reverting or action == "prepare" else "env_forward"]
        if action == "allow_restore":
            self.env = digest(read_file(ENV))
            require(self.env in (p["env_before"], p["env_forward"]))
        if action == "prepare":
            self.path.mkdir(mode=0o700)
            sync_dir(ROOT)
            record(self.path / "decision", dict(evidence=self.evidence))
        private_dir(self.path)
        self.serial = os.open(self.path, os.O_DIRECTORY | os.O_NOFOLLOW)
        fcntl.flock(self.serial, fcntl.LOCK_EX | fcntl.LOCK_NB)
        require(json.loads(read_file(self.path / "decision", True)) == {"evidence": self.evidence})
        self.guard()

    def guard(self):
        locked()
        p = self.plan
        require(self.evidence == digest(read_file(self.decision, True)))
        require(digest(read_file(YAML)) == p["compose_sha256"])
        require(digest(read_file(ENV)) == self.env)
        require(self.engine.service() == p["epoch"])
        proof = read_file(ROOT / (p["operation"] + ".supervisor"), True)
        require(digest(proof) == p["supervisor_sha256"])
        attest = json.loads(proof, object_pairs_hook=distinct)
        for key in ("operation", "approval", "component", "epoch", "reserve_bytes",
                    "stop_before_ns", "forward_until_ns", "return_until_ns"):
            require(attest[key] == p[key])
        for key in ("writer_and_reader", "no_eviction", "no_lost_records", "exclusive_window",
                    "recovery_budget", "immutable_bundle", "rendered_config"):
            hexid(attest[key])
        dev = Path("/var/lib/docker").stat().st_dev
        require(dev == self.path.stat().st_dev == ROOT.stat().st_dev == YAML.stat().st_dev)
        fs = os.statvfs(self.path)
        require(fs.f_bavail * fs.f_frsize >= p["reserve_bytes"])
        self.remaining()

    def remaining(self):
        left = min(self.deadline - time.monotonic_ns(), self.plan["expires_utc_ns"] - time.time_ns())
        require(left > 0)
        return left / NS

    def begin(self, service):
        self.service = service
        self.base = self.plan["services"][service]
        self.steps = {}
        # A partial or unreadable record is always indeterminate.
        prefix = service + "-"
        for i, file in enumerate(sorted(self.path.glob(prefix + "*"))):
            require(file.name == prefix + ("%02d" % i))
            item = json.loads(read_file(file, True), object_pairs_hook=distinct)
            require(item["step"] not in self.steps and item["evidence"] == self.evidence)
            self.steps[item["step"]] = item["value"]

    def note(self, step, value=True):
        require(step not in self.steps)
        record(self.path / ("%s-%02d" % (self.service, len(self.steps))),
               dict(step=step, value=value, evidence=self.evidence, at=time.monotonic_ns()))
        self.steps[step] = value

    def adapter(self, action, role, obj, start):
        self.guard()
        req = dict(action=action, operation=self.plan["operation"], service=self.service,
                   role=role, cid=obj["cid"], image=obj["image"], policy=obj["policy"],
                   deadline_ns=self.deadline, start=start, evidence=self.evidence,
                   reserve_bytes=self.plan["reserve_bytes"],
                   before=None if action == "before_start" else self.steps[role + "_before"],
                   receipt=self.steps[role + "_receipt"] if action == "verify" else None)
        out = run(["/usr/bin/python3", "-I", "-B", str(HISTORY)], json.dumps(req).encode(),
                  serial=self.serial)
        require(re.fullmatch(rb"[0-9a-f]{64}\n", out))
        result = hexid(out[:-1].decode("ascii"))
        if action == "verify":
            require(req["receipt"] == result)
        return result

    def prepare(self):
        for service in ROLES:
            self.begin(service)
            obj = inspect_one(service)
            same(obj, self.base)
            healthy(obj)
            if service in self.scope:
                require(image_id(self.base["target_ref"]) == self.base["target_image"])
                require(image_id(self.base["ref"]) == self.base["image"])
                self.note("original_before", self.adapter("before_start", "original", obj, "existing"))
        self.guard()
        require(time.monotonic_ns() < self.plan["stop_before_ns"])
        record(self.path / "ready", dict(evidence=self.evidence))

    def observe(self, pin):
        obj = inspect_one(self.service)
        same(obj, pin)
        return obj

    def close(self, role, pin, start):
        self.guard()
        obj = self.observe(pin)
        if role == "original":
            healthy(obj)
            require(time.monotonic_ns() < self.plan["stop_before_ns"])
        if obj["status"] == "running":
            require(start in ("started", "existing"))
            self.note(role + "_stop_intent", obj["cid"])
            self.guard()
            if role == "original":
                require(time.monotonic_ns() < self.plan["stop_before_ns"])
            require(post(self.engine, obj["cid"], "stop", self.remaining()))
            obj = self.observe(pin)
        require(obj["status"] == ("created" if start in ("pending", "failed") else "exited"))
        if start in ("failed", "pending"):
            require(obj["error"] is (start == "failed"))
        self.note(role + "_closed", obj)
        receipt = self.adapter("seal", role, obj, start)
        # Separate, durable acceptance by the controller. Never infer success
        # from a file left by the worker. Verify immediately before replacement.
        self.note(role + "_receipt", receipt)
        self.adapter("verify", role, obj, start)
        require(self.observe(obj) == obj)

    def launch(self, role, obj):
        self.guard()
        require(self.observe(obj) == obj and obj["status"] == "created")
        self.note(role + "_start_intent", obj["cid"])
        started = post(self.engine, obj["cid"], "start", self.remaining())
        self.guard()
        actual = inspect_one(self.service)
        require(all(actual[k] == obj[k] for k in ("cid", "ref", "image", "policy", "restarts")))
        if not started:
            require(actual["status"] == "created" and actual["error"] is True)
            self.note(role + "_failed", actual)
            raise Hold()
        require(actual["status"] in ("running", "exited") and not actual["error"])
        self.note(role + "_started", actual)
        require(actual["status"] == "running")

    def replace(self, outgoing, pin, start, role):
        target = "target_" if role == "candidate" else ""
        ref, image = self.base[target + "ref"], self.base[target + "image"]
        require(image_id(ref) == image and image_id(self.base["ref"]) == self.base["image"])
        self.close(outgoing, pin, start)
        self.guard()
        self.note(role + "_create_intent", dict(cid=pin["cid"], receipt=self.steps[outgoing + "_receipt"]))
        self.guard()
        require(self.observe(pin) == self.steps[outgoing + "_closed"])
        run(COMPOSE + FLAGS + [self.service], compose=True, serial=self.serial)
        self.guard()
        obj = inspect_one(self.service)
        require(obj["status"] == "created" and not obj["error"] and obj["restarts"] == 0)
        require(obj["cid"] not in (pin["cid"], self.base["cid"]) and obj["policy"] == "bounded")
        require(obj["image"] == image and obj["ref"] == ref)
        self.note(role + "_created", obj)
        self.note(role + "_before", self.adapter("before_start", role, obj, "pending"))
        self.launch(role, obj)

    def restore(self):
        self.note("return_intent")
        if "candidate_create_intent" not in self.steps:
            obj = self.observe(self.base)
            if "original_stop_intent" in self.steps:
                # A stop without its confirmed closing record can still be in flight.
                require(self.steps.get("original_closed") == obj and obj["status"] == "exited")
                self.guard()
                self.note("original_resume_intent", obj["cid"])
                require(post(self.engine, obj["cid"], "start", self.remaining()))
                actual = inspect_one(self.service)
                require(all(actual[k] == obj[k] for k in ("cid", "image", "ref", "policy", "restarts")))
                require(actual["status"] == "running" and not actual["error"])
                obj = actual
            else:
                healthy(obj)
            self.note("original_retained", obj)
            return
        if "candidate_started" in self.steps:
            start = "started"
        elif "candidate_failed" in self.steps:
            start = "failed"
        else:
            require("candidate_start_intent" not in self.steps and "candidate_before" in self.steps)
            start = "pending"
        key = "candidate_" + ("created" if start == "pending" else start)
        self.replace("candidate", self.steps[key], start, "return")

    def check(self):
        for service in ROLES:
            self.begin(service)
            if service not in self.scope:
                pin = self.base
            elif self.reverting:
                pin = self.steps.get("original_retained") or self.steps["return_started"]
            else:
                require("return_intent" not in self.steps)
                pin = self.steps["candidate_started"]
            healthy(self.observe(pin))
        self.guard()

    def execute(self, action, kind):
        if action == "prepare":
            require(kind == self.plan["component"])
            self.prepare()
            return
        require(json.loads(read_file(self.path / "ready", True)) == {"evidence": self.evidence})
        if action == "allow_restore":
            require(kind == self.plan["component"])
            for service in self.scope:
                self.begin(service)
                require("return_intent" not in self.steps)
                for role in ("original", "candidate"):
                    if role + "_stop_intent" in self.steps:
                        require(role + "_closed" in self.steps)
                if "candidate_create_intent" in self.steps:
                    require("candidate_before" in self.steps)
                if "candidate_start_intent" in self.steps:
                    require("candidate_started" in self.steps or "candidate_failed" in self.steps)
            record(self.path / "restore", dict(evidence=self.evidence))
        elif action in ("forward", "return"):
            require(kind in self.scope)
            self.begin(kind)
            if action == "forward":
                require(not (self.path / "restore").exists())
                require(set(self.steps) == {"original_before"})
                self.replace("original", self.base, "existing", "candidate")
            else:
                require(json.loads(read_file(self.path / "restore", True)) == {"evidence": self.evidence})
                self.restore()
            self.guard()
        else:
            require(kind == self.plan["component"] and action in ("check_forward", "commit_check", "check_return"))
            self.check()


if __name__ == "__main__":
    os.umask(0o077)
    try:
        expected, command, kind, *binding = sys.argv[1:]
        Transaction(command, binding, expected).execute(command, kind)
    except Exception:
        sys.exit("LOG_CUSTODY_HOLD")
