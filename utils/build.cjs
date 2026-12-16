const fs=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'..')
const {execFileSync}=require('node:child_process')
const out=path.join(root,'dist','Sherex Pearl')
const frozen=path.join(root,'.local/frozen/PearlHelper')
if(!fs.existsSync(path.join(frozen,'PearlHelper.exe')))throw Error('Run npm run freeze first')
const app=path.join(out,'resources','app')
const from=path.join(root,'node_modules','electron','dist')
const lock=require('../package-lock.json')
require('./webtorrent-fix.cjs')
const shellExe=path.join(out,'Sherex Pearl.exe')
const incoming=fs.mkdtempSync(path.join(root,'.local','shell-'))
const tempExe=path.join(incoming,'Sherex Pearl.exe')
fs.copyFileSync(path.join(from,'electron.exe'),tempExe)
execFileSync('python',['utils/icon.py',tempExe],{cwd:root,stdio:'inherit'})
function copyShell(src,dest){
  if(fs.statSync(src).isDirectory()){
    fs.mkdirSync(dest,{recursive:true})
    for(const n of fs.readdirSync(src))copyShell(path.join(src,n),path.join(dest,n))
  }else if(!fs.existsSync(dest)||!fs.readFileSync(src).equals(fs.readFileSync(dest))){
    fs.copyFileSync(src,dest)
  }
}
for(const name of fs.readdirSync(from)){
  if(name==='resources'||name==='electron.exe')continue
  copyShell(path.join(from,name),path.join(out,name))
}
copyShell(tempExe,shellExe)
fs.unlinkSync(tempExe)
fs.rmdirSync(incoming)
// Never package leftover modules, tests or secrets from an older app directory.
if(fs.existsSync(app)){
  if(fs.realpathSync(app)!==app||fs.lstatSync(app).isSymbolicLink())throw Error('Unexpected app directory')
  const backup=fs.mkdtempSync(path.join(root,'.local','old-app-'))
  fs.renameSync(app,path.join(backup,'app'))
}
fs.mkdirSync(app,{recursive:true})

for(const name of ['destination.cjs','sharing.cjs','chat.cjs','settings.cjs','main.cjs','radmin.cjs','magnet.cjs','preload.cjs','transfer.cjs','klhy.cjs','package.json','ui','bootstrap.cjs','updates.cjs','update-config.json','helper.cjs']){
  fs.cpSync(path.join(root,name),path.join(app,name),{recursive:true})
}
for(const [name,info] of Object.entries(lock.packages)){
  if(!name.startsWith('node_modules/')||info.dev||!fs.existsSync(path.join(root,name)))continue
  fs.cpSync(path.join(root,name),path.join(app,name),{recursive:true})
}
fs.cpSync(frozen,path.join(app,'helper'),{recursive:true})
const exe=shellExe
fs.copyFileSync(path.join(root,'FRIENDS.txt'),path.join(out,'LEIA-ME.txt'))
// The first installation and every signed update carry the same invite.
fs.copyFileSync(path.join(root,'join.txt'),path.join(app,'join.txt'))
console.log(exe)
