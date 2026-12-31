"""Offline transitions only. No command, service, production path or log access."""
from pathlib import Path
import sys
import time
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib" / "woodright_log_history"))
import cli
from retained_guard import _qualified, Part, Retained


class FirstAttempt(unittest.TestCase):
    def test_definitive_failure_or_hold(self):
        for service in ("backend", "storefront"):
            q = dict(service=service, action="seal", operation="1"*32, role="candidate",
                     cid="2"*64, image="sha256:" + "3"*64, policy="bounded",
                     deadline_ns=time.monotonic_ns() + 60*10**9, start="failed",
                     before="4"*64, receipt=None, evidence="5"*64, reserve_bytes=cli.FLOOR)
            cli.validate(q)
            a = dict(engine=[123], created=1, parent=[1, 2, 3], has_path=False, parts=[],
                     status="created", pid=0, running=False, started=0, finished=0,
                     exit=0, error=False)
            b = dict(a, error=True, exit=128)
            self.assertEqual(cli.transition(q, a, b), "failed-no-source")
            for changed in (dict(engine=[456]), dict(parent=[1, 8, 3]),
                            dict(error=False), dict(pid=4), dict(started=1),
                            dict(has_path=True), dict(parts=[[0, 1, 5, 0, 1, 1]])):
                with self.assertRaises(ValueError):
                    cli.transition(q, a, dict(b, **changed))
            with self.assertRaises(ValueError):
                cli.validate(dict(q, start="timeout"))
            with self.assertRaises(ValueError):
                cli.transition(dict(q, start="pending"), a, b)
            with self.assertRaises(ValueError):
                cli.validate(dict(q, reserve_bytes=cli.FLOOR - 1))
            p = Part(0, 1, 17, 52, 4, 5)
            self.assertEqual(cli.transition(q, a, dict(b, has_path=True, parts=[list(p)])), "closed")
            rec = Retained(q["cid"], "epoch", q["operation"], 0, ("json-file", "50m", "5"),
                           (p,), True, True, True, True, True, q["evidence"])
            self.assertEqual(_qualified(rec), rec)
            live = dict(a, started=1, has_path=True, pid=7, status="running",
                        running=True, parts=[list(p)])
            old = dict(q, role="original", start="existing")
            closed = dict(live, pid=0, status="exited", running=False, finished=4)
            self.assertEqual(cli.transition(old, live, closed), "closed")
            with self.assertRaises(ValueError):
                cli.transition(old, live, dict(closed, parts=[[0, 1, 18, 52, 4, 5]]))
            with self.assertRaises(ValueError):
                _qualified(rec._replace(log_config=("json-file", "", ""),
                                       parts=(p._replace(slot=1, size=50_000_000), p)))
        with self.assertRaises(ValueError):
            cli.validate(dict(old, service="backend", policy="original"))


if __name__ == "__main__":
    unittest.main()
