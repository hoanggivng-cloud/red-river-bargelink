"""Offline regressions for tool boundaries; no public network or producer mutation."""
import importlib.util
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "source_ledger"))
from refresh_policy import guarded_get


def response(status=200, text="", location=None):
    return SimpleNamespace(status_code=status, text=text,
                           is_redirect=status in (301, 302, 303, 307, 308),
                           headers={} if location is None else {"Location": location})


class RefreshBoundaries(unittest.TestCase):
    def test_manual_only_host_never_requested(self):
        with patch("requests.get") as get:
            with self.assertRaises(PermissionError):
                guarded_get("https://bqlckcn.bacninh.gov.vn/evidence.pdf")
            get.assert_not_called()

    def test_robot_denial_does_not_fetch_evidence(self):
        with patch("requests.get", return_value=response(text="User-agent: *\nDisallow: /")) as get:
            with self.assertRaises(PermissionError):
                guarded_get("https://example.com/evidence.pdf")
            self.assertEqual(get.call_count, 1)

    def test_robot_error_is_not_implicit_allow(self):
        with patch("requests.get", return_value=response(status=503)) as get:
            with self.assertRaises(PermissionError):
                guarded_get("https://example.com/evidence.pdf")
            self.assertEqual(get.call_count, 1)

    def test_redirect_to_manual_only_host_is_not_followed(self):
        replies = [response(text="User-agent: *\nAllow: /"),
                   response(status=302, location="https://bacninh.gov.vn/file")]
        with patch("requests.get", side_effect=replies) as get:
            with self.assertRaises(PermissionError):
                guarded_get("https://example.com/evidence.pdf")
            self.assertEqual(get.call_count, 2)

    def test_allowed_source_checks_robots_then_fetches(self):
        artifact = response(text="archived evidence")
        with patch("requests.get", side_effect=[response(text="User-agent: *\nAllow: /"), artifact]) as get:
            self.assertIs(guarded_get("https://example.com/evidence.pdf"), artifact)
            self.assertEqual(get.call_count, 2)
            self.assertFalse(get.call_args.kwargs["allow_redirects"])

    def test_refresh_imports_are_inert(self):
        files = ["build_source_ledger.py", "live_recheck.py", "check_binaries.py",
                 "research_additions.py", "build_notebook.py"]
        with patch("requests.get") as get:
            for name in files:
                spec = importlib.util.spec_from_file_location("inert_" + name[:-3], HERE / "source_ledger" / name)
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
            get.assert_not_called()


if __name__ == "__main__":
    unittest.main()
