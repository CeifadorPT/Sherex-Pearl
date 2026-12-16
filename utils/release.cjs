const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const crypto=require('node:crypto')
const {verify}=require('../updates.cjs')
const root=path.resolve(__dirname,'..')
const app=path.join(root,'dist','Sherex Pearl','resources','app')
const version=require('../package.json').version
const release=path.join(root,'releases',version)
const file=path.join(release,'Sherex-Pearl.zip')
const manifest=path.join(release,'latest.json')
if(require(path.join(app,'package.json')).version!==version)throw Error('Rebuild before signing')
const allow=new Set(['bootstrap.cjs','destination.cjs','sharing.cjs','chat.cjs','settings.cjs','main.cjs','preload.cjs','radmin.cjs','transfer.cjs','magnet.cjs','klhy.cjs','updates.cjs','helper.cjs','update-config.json','ui','helper','package.json','node_modules','join.txt'])
const names=fs.readdirSync(app)
if(names.some(n=>!allow.has(n))||names.length!==allow.size)throw Error('Unexpected release contents')
const invite=fs.readFileSync(path.join(app,'join.txt'))
if(!invite.length||!invite.equals(fs.readFileSync(path.join(root,'join.txt'))))throw Error('Empty invitation')
function check(dir){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const p=path.join(dir,entry.name)
    if(entry.isSymbolicLink()||/\.dpapi$|^release\.pem$/i.test(entry.name))throw Error('Private or linked file: '+entry.name)
    if(entry.isDirectory())check(p)

  }
}
const portable=path.join(root,'dist','Sherex Pearl')
check(portable)
fs.mkdirSync(release,{recursive:true})
execFileSync(path.join(process.env.SystemRoot,'System32','tar.exe'),['-a','-cf',file,...names],{cwd:app,stdio:'inherit'})
const full=path.join(release,'Sherex-Pearl-Windows-x64.zip')
execFileSync(path.join(process.env.SystemRoot,'System32','tar.exe'),['-a','-cf',full,'Sherex Pearl'],{cwd:path.dirname(portable),stdio:'inherit'})
const fullSha256=crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')
const zip=fs.readFileSync(file)
const payload=Buffer.from(JSON.stringify({product:'sherex-pearl-win32-x64',version,fullSha256,bytes:zip.length,sha256:crypto.createHash('sha256').update(zip).digest('hex')}))
const signature=crypto.sign(null,payload,fs.readFileSync(path.join(root,'.signing','release.pem')))
const env={payload:payload.toString('base64'),signature:signature.toString('base64')}
verify(env)
fs.writeFileSync(manifest,JSON.stringify(env))
console.log('Signed',version,zip.length,'bytes')
