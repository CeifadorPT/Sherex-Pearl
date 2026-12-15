import sys
from pathlib import Path
import unittest
from unittest.mock import patch, Mock

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"utils"))
import radmin_create_network as r

class ExistingInstance(unittest.TestCase):
    @patch.object(r.subprocess,"Popen")
    @patch.object(r,"running_pids",return_value={123})
    @patch.object(r,"find_main",return_value=None)
    def test_tray_never_relaunches(self,find,pids,launch):
        with self.assertRaisesRegex(RuntimeError,"tray"):
            r.ensure_running(timeout_s=0)
        launch.assert_not_called()

    @patch.object(r.subprocess,"Popen")
    @patch.object(r,"running_pids",return_value={123})
    @patch.object(r,"find_main")
    @patch.object(r,"user32")
    def test_reuse(self,user,find,pids,launch):
        user.IsIconic.return_value=False
        self.assertIs(r.ensure_running(), find.return_value)
        launch.assert_not_called()

if __name__=="__main__":
    unittest.main()
