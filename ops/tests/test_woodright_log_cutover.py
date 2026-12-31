"""Offline controller integration. No host files, Docker, real archive or credentials."""
import importlib.util
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

OPS = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("controller", OPS / "lib/woodright-log-cutover.py")
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)


class OfflineTransaction(c.Transaction):
    def execute(self, action, kind):
        # Production constructs a new Transaction for each call. The fixture
        # reuses one instance to avoid loading any production authorization.
        self.reverting = action in ("allow_restore", "return", "check_return")
        return super().execute(action, kind)


class Controller(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tx = t = object.__new__(OfflineTransaction)
        t.reverting = False  # prepare
        t.scope = ("storefront",)
        t.path = Path(tmp.name)
        t.engine = object()
        t.serial = None
        t.evidence = "a"*64
        t.guard = lambda: None
        t.deadline = time.monotonic_ns() + 60*c.NS
        t.remaining = lambda: 5
        self.original = dict(cid="1"*64, policy="original", image="sha256:" + "2"*64,
                             ref="old", status="running", error=False, restarts=0, started="first")
        self.peer = dict(self.original, cid="b"*64, ref="retained", started="untouched")
        t.plan = dict(component="storefront", operation="c"*32, reserve_bytes=c.FLOOR,
                      services=dict(backend=self.peer, storefront=dict(
                          self.original, target_ref="new", target_image="sha256:" + "3"*64)),
                      stop_before_ns=t.deadline)
        self.live = dict(self.original)
        self.created = 0
        self.calls = []
        self.failure = ""
        self.returning = False
        for key, func in (("run", self.run_command), ("inspect_one", self.inspect),
                          ("image_id", self.image), ("post", self.post)):
            mock = patch.object(c, key, func)
            mock.start()
            self.addCleanup(mock.stop)
        # Keep real one-shot files, serialization, fsync and replay. A temporary
        # directory in a non-root test has the test user's owner and umask.
        orig_read = c.read_file
        mock = patch.object(c, "read_file", lambda p, private=False: orig_read(p))
        mock.start()
        self.addCleanup(mock.stop)
        t.prepare()

    def inspect(self, kind):
        self.assertIn(kind, c.ROLES)
        return dict(self.live if kind == "storefront" else self.peer)

    def image(self, ref):
        return {"old": self.original["image"], "new": "sha256:" + "3"*64}[ref]

    def post(self, engine, cid, action, timeout):
        self.assertEqual(cid, self.live["cid"])
        self.assertNotEqual(cid, self.peer["cid"])
        self.calls.append((action, cid[0]))
        if action == "stop":
            self.live.update(status="exited")
            return True
        self.assertEqual(action, "start")
        if self.failure == "lost":
            raise TimeoutError()
        if self.failure == "negative":
            self.live.update(error=True)
            return False
        self.live.update(status="running", started="new-" + cid)
        return True

    def run_command(self, argv, data=None, *, compose=False, serial=None):
        if compose:
            self.assertEqual(argv, c.COMPOSE + c.FLAGS + ["storefront"])
            self.assertIn("--no-start", argv)
            self.assertIn("--no-deps", argv)
            self.assertEqual(argv[argv.index("--pull")+1], "never")
            self.assertEqual(self.calls[-1][:2], ("verify", "candidate" if self.returning else "original"))
            if self.failure == "create":
                raise c.Hold()
            self.created += 1
            base = self.tx.plan["services"]["storefront"]
            ref = base["ref" if self.returning else "target_ref"]
            self.live = dict(self.original, cid=str(self.created+3)*64, policy="bounded",
                             status="created", started="", image=self.image(ref), ref=ref)
            return
        if data is None:
            self.assertIn("{{.State.Health.Status}}", argv)
            return b"healthy\n"
        self.assertEqual(argv[:3], ["/usr/bin/python3", "-I", "-B"])
        q = json.loads(data)
        self.assertEqual(len(q), 13)
        self.assertEqual(q["cid"], self.live["cid"])
        key = (q["action"], q["role"], q["start"])
        self.calls.append(key)
        if key[0] == "before_start":
            self.assertIsNone(q["before"])
            return b"b"*64 + b"\n"
        self.assertEqual(q["before"], "b"*64)
        self.assertNotEqual(self.live["status"], "running")
        if self.failure == key[0]:
            return b"wrong\n"
        if key[0] == "verify":
            self.assertEqual(q["receipt"], "e"*64)
        return b"e"*64 + b"\n"

    def forward(self):
        self.tx.execute("forward", "storefront")

    def rollback(self):
        self.returning = True
        self.tx.execute("allow_restore", "storefront")
        self.tx.execute("return", "storefront")
        self.tx.execute("check_return", "storefront")

    def test_two_directions_and_terminal_checks(self):
        self.forward()
        self.tx.execute("check_forward", "storefront")
        self.tx.execute("commit_check", "storefront")
        self.rollback()
        self.assertEqual(self.created, 2)
        self.assertEqual(self.live["ref"], "old")
        self.assertEqual(self.live["policy"], "bounded")
        self.assertIn(("seal", "candidate", "started"), self.calls)
        with self.assertRaises(c.Hold):
            self.tx.execute("return", "storefront")
        self.assertEqual(self.created, 2)

    def test_durable_receipt_failure_resumes_only_original(self):
        self.failure = "verify"
        with self.assertRaises(c.Hold):
            self.forward()
        self.rollback()
        self.assertEqual(self.created, 0)
        self.assertEqual(self.calls[-1], ("start", "1"))
        self.assertEqual(self.live["policy"], "original")

    def test_same_digest_never_skips_candidate(self):
        self.tx.plan["services"]["storefront"].update(target_ref="old", target_image=self.image("old"))
        self.forward()
        self.rollback()
        self.assertEqual(self.created, 2)
        self.assertIn(("verify", "candidate", "started"), self.calls)

    def test_negative_first_reply_is_not_a_lost_reply(self):
        self.failure = "negative"
        with self.assertRaises(c.Hold):
            self.forward()
        self.failure = ""
        self.rollback()
        self.assertIn(("verify", "candidate", "failed"), self.calls)

    def test_uncertain_start_never_issues_again(self):
        self.failure = "lost"
        with self.assertRaises(TimeoutError):
            self.forward()
        with self.assertRaises(c.Hold):
            self.rollback()
        with self.assertRaises(c.Hold):
            self.forward()
        self.assertEqual(self.created, 1)
        self.assertEqual(self.calls[-1], ("start", "4"))

    def test_indeterminate_create_blocks_both_paths(self):
        self.failure = "create"
        with self.assertRaises(c.Hold):
            self.forward()
        with self.assertRaises(c.Hold):
            self.rollback()
        self.assertEqual(self.created, 0)

    def test_unaccepted_candidate_history_keeps_id(self):
        self.forward()
        self.failure = "seal"
        with self.assertRaises(c.Hold):
            self.rollback()
        self.assertEqual((self.created, self.live["cid"]), (1, "4"*64))
        self.assertEqual(self.live["status"], "exited")

    def test_changed_peer_or_restarted_candidate(self):
        self.forward()
        self.peer = dict(self.peer, cid="a"*64)
        with self.assertRaises(c.Hold):
            self.tx.execute("check_forward", "storefront")
        self.live["restarts"] += 1
        with self.assertRaises(c.Hold):
            self.rollback()
        self.assertEqual(self.created, 1)


class Wire(unittest.TestCase):
    def test_initial_backend_cannot_be_stopped_by_release_adapter(self):
        approval, source, helper = "1"*64, "2"*40, "3"*40
        plan = dict(schema=1, decision="ALLOW_ONCE", retry=0, approval=approval, source=source,
                    helper=helper, operation="4"*32, supervisor_sha256="5"*64, custody=True,
                    recovery_funded=True, backend_window=True, compose_sha256="6"*64,
                    env_before="7"*64, env_forward="8"*64, stop_before_ns=1,
                    forward_until_ns=2, return_until_ns=3, expires_utc_ns=4,
                    reserve_bytes=c.FLOOR+1024**2, services={})
        ids = ["a"*64, "b"*64]
        refs = []
        for cid, name in zip(ids, c.ROLES):
            ref = "ghcr.io/saintgroovie/woodright-" + name + "@sha256:" + cid
            refs.append(ref)
            plan["services"][name] = dict(cid=cid, ref=ref, target_ref=ref, image="sha256:" + cid,
                                          target_image="sha256:" + cid, policy="original", restarts=0)
        def verify(scope):
            plan["component"] = scope
            c.check_plan(plan, [approval, scope, source, helper, *ids, *refs, *refs])
        verify("storefront")
        for scope in ("backend", "pair"):
            with self.assertRaises(c.Hold):
                verify(scope)
        plan["services"]["backend"]["policy"] = "bounded"
        verify("backend")
        plan["reserve_bytes"] = c.FLOOR
        with self.assertRaises(c.Hold):
            verify("backend")

    def test_only_complete_credential_checked_replies(self):
        class Fake:
            epoch = (1,)
            deadline = time.monotonic_ns() + 60*c.NS
            def service(self):
                return self.epoch
            def peer(self):
                return self
            def __enter__(self):
                return self
            def __exit__(self, *exc):
                pass
            def settimeout(self, limit):
                pass
            def sendall(self, data):
                self.request = data
            def recv_into(self, dst):
                part = self.raw[:7]
                self.raw = self.raw[7:]
                dst[:len(part)] = part
                return len(part)
        fake = Fake()
        fake.raw = b"HTTP/1.0 204 No Content\r\n\r\n"
        self.assertTrue(c.post(fake, "b"*64, "stop", 5))
        body = b'{"message":"fixture"}'
        fake.raw = (b"HTTP/1.0 500 Internal Server Error\r\nContent-Length: "
                    + str(len(body)).encode() + b"\r\n\r\n" + body)
        self.assertFalse(c.post(fake, "b"*64, "start", 5))
        fake.raw = b"HTTP/1.0 500 Internal Server Error\r\nContent-Length: 150\r\n\r\n" + body
        with self.assertRaises(c.Hold):
            c.post(fake, "b"*64, "start", 5)


if __name__ == "__main__":
    unittest.main()
