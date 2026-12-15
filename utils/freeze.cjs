const {execFileSync}=require('node:child_process')
const path=require('node:path')
const cwd=path.resolve(__dirname,'..')
execFileSync('python',['-m','PyInstaller','--noconfirm','--onedir','--noupx','--log-level','WARN',
  '--name','PearlHelper','--specpath','.local','--workpath','.local/pybuild','--distpath','.local/frozen',
  '--collect-submodules','pywinauto.controls','--hidden-import','win32timezone','utils/pearl_helper.py'],
  {cwd,stdio:'inherit',env:{...process.env,PYINSTALLER_CONFIG_DIR:path.join(cwd,'.local','pycache')}})
execFileSync(path.join(cwd,'.local/frozen/PearlHelper/PearlHelper.exe'),['check'],{cwd,stdio:'inherit'})
