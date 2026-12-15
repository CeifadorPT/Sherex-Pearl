const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const crypto=require('node:crypto')
const {repo}=require('../update-config.json')
const {verify}=require('../updates.cjs')
const version=require('../package.json').version
const root=path.resolve(__dirname,'..')
const dir=path.join(root,'releases',version)
const file=path.join(dir,'Sherex-Pearl.zip')
const full=path.join(dir,'Sherex-Pearl-Windows-x64.zip')
const manifest=path.join(dir,'latest.json')
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const gh=(...args)=>execFileSync('gh',args,{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim()
const source=path.join(root,'.local','github-source')
const url='https://github.com/'+repo+'.git'
const git=(...args)=>execFileSync('git',['-c','credential.helper=','-c','credential.helper=!gh auth git-credential','-c','core.autocrlf=false',...args],{cwd:source,encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim()
const files=['.gitignore','.npmrc','README.md','FRIENDS.txt','Publish-Sherex-Pearl.cmd','package.json','package-lock.json','update-config.json','join.txt',
 'destination.cjs','sharing.cjs','settings.cjs','main.cjs','radmin.cjs','updates.cjs','helper.cjs','preload.cjs','bootstrap.cjs','transfer.cjs','magnet.cjs',
 'ui/index.html','ui/app.js','ui/style.css','ui/pearl.ico','ui/pearl.png',
 'utils/build.cjs','utils/freeze.cjs','utils/icon.py','utils/network.py','utils/pearl_helper.py','utils/publish.cjs','utils/release.cjs',
 'utils/radmin_create_network.py','utils/webtorrent-fix.cjs','utils/tcp-only/index.js','utils/tcp-only/package.json',
 ...fs.readdirSync(path.join(root,'test')).filter(n=>/^[\w.-]+\.(cjs|py)$/.test(n)).map(n=>'test/'+n)]
function prepare(){
 fs.mkdirSync(source,{recursive:true})
 if(!fs.existsSync(path.join(source,'.git')))git('init','-b','main')
 for(const rel of files){
   const dest=path.join(source,rel)
   fs.mkdirSync(path.dirname(dest),{recursive:true})
   fs.copyFileSync(path.join(root,rel),dest)
 }
 git('add','--',...files)
 const tracked=git('ls-files').split('\n')
 if(tracked.length!==files.length||tracked.some(f=>!files.includes(f)))throw Error('Unexpected files in publishing checkout')
 if(git('status','--porcelain','--untracked-files=no')){
   git('-c','user.name='+repo.split('/')[0],'-c','user.email='+repo.split('/')[0]+'@users.noreply.github.com','commit','-m','Sherex Pearl v'+version)
 }
 if(!git('remote').includes('origin'))git('remote','add','origin',url)
 if(git('remote','get-url','--push','origin')!==url)throw Error('Unexpected remote')
 console.log('Prepared source',git('rev-parse','--short','HEAD'),tracked.length,'files')
}
function publish(){
 const m=verify(JSON.parse(fs.readFileSync(manifest)))
 if(m.version!==version||hash(file)!==m.sha256||hash(full)!==m.fullSha256)throw Error('Rebuild and sign release first')
 const owner=gh('api','user','--jq','.login')
 if(owner.toLowerCase()!==repo.split('/')[0].toLowerCase())throw Error('Switch to the GitHub account '+repo.split('/')[0])
 let existing
 try{existing=JSON.parse(gh('repo','view',repo,'--json','nameWithOwner,visibility'))}
 catch{console.log(gh('repo','create',repo,'--public','--description','Sherex Pearl for Windows'))}
 if(existing&&(existing.nameWithOwner.toLowerCase()!==repo.toLowerCase()||existing.visibility!=='PUBLIC'))throw Error('Unexpected repository or visibility')
 git('push','-u','origin','HEAD:refs/heads/main')
 const commit=git('rev-parse','HEAD')
 console.log(gh('release','create','v'+version,'--target',commit,'--repo',repo,'--title','Sherex Pearl '+version,'--notes',
 'Download Sherex-Pearl-Windows-x64.zip for first installation. Extract the complete folder and open Sherex Pearl.exe. Radmin VPN must be installed. The shared network invite is public. Sherex-Pearl.zip is for automatic updates only.',full,file,manifest))
}
try{
 prepare()
 if(!process.argv.includes('--prepare-only'))publish()
}catch(err){console.error(err.message);process.exitCode=1}
