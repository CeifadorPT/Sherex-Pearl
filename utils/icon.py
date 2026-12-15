from pathlib import Path
import sys
from PyInstaller.utils.win32.icon import CopyIcons

root = Path(__file__).resolve().parents[1]
exe = Path(sys.argv[1]).resolve()
from PyInstaller import config
config.CONF['workpath'] = str(root / '.local')
CopyIcons(str(exe), [str(root / 'ui' / 'pearl.ico')])

