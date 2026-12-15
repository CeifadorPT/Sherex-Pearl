import sys
import unittest
from pathlib import Path
from unittest.mock import patch, Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "utils"))
import network as n


class AutoJoin(unittest.TestCase):
    def setUp(self):
        for name in ("ready", "network_names", "password", "open_join", "by_aid", "wait_for"):
            p = patch.object(n, name)
            setattr(self, name, p.start())
            self.addCleanup(p.stop)
        self.wait_for.side_effect = lambda fn, seconds: fn()
        self.password.return_value = "dummy"
        self.win = Mock()

    def test_existing(self):
        self.network_names.return_value = ["Other", "PearlSociety"]
        self.assertEqual(n.auto_join(self.win), "PearlSociety")
        self.password.assert_not_called()
        self.open_join.assert_not_called()

    def test_join(self):
        self.network_names.side_effect = [["Other"], ["Other", "PearlSociety"]]
        name, password, button = Mock(), Mock(), Mock()
        self.by_aid.side_effect = [name, password, button]
        self.assertEqual(n.auto_join(self.win), "PearlSociety")
        name.set_edit_text.assert_called_once_with("PearlSociety")
        password.set_edit_text.assert_called_once_with("dummy")
        button.invoke.assert_called_once()

    def test_refused(self):
        self.network_names.return_value = ["Other"]
        with self.assertRaisesRegex(RuntimeError, "refused"):
            n.auto_join(self.win)

    def test_offline(self):
        self.ready.side_effect = RuntimeError("offline")
        with self.assertRaisesRegex(RuntimeError, "offline"):
            n.auto_join(self.win)
        self.password.assert_not_called()


if __name__ == "__main__":
    unittest.main()
