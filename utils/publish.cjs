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
 'destination.cjs','sharing.cjs','settings.cjs','main.cjs','radmin.cjs','updates.cjs','helper.cjs','preload.cjs','bootstrap.cjs','transfer.cjs','magnet.cjs','klhy.cjs',
 'ui/index.html','ui/notice.html','ui/notice.cjs','ui/klhy-ui.js','ui/app.js','ui/style.css','ui/pearl.ico','ui/pearl.png',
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
 const result=syncRelease({run:gh,tag:'v'+version,repository:repo,commit,paths:[full,file,manifest]})
 console.log(result.status+': '+result.url)
}
function syncRelease({run,tag,repository,commit,paths,digest=hash}){
 const options=['--repo',repository]
 const api='repos/'+repository+'/releases'
 // A successful, empty list is different from a failed lookup. Include draft releases.
 function lookup(){
   const data=run('api',api+'?per_page=100','--paginate','--jq',
     '.[] | select(.tag_name == '+JSON.stringify(tag)+') | {id,tag_name,draft,prerelease,immutable,html_url}').trim()
   if(!data)return null
   const release=JSON.parse(data)
   if(release.tag_name!==tag||!Number.isSafeInteger(release.id))throw Error('Unexpected release response')
   if(release.prerelease)throw Error(tag+' is marked as a prerelease. Check the release in GitHub before publishing.')
   return release
 }
 function remoteHash(asset){
   if(/^sha256:[a-f0-9]{64}$/i.test(asset.digest||''))return asset.digest.slice(7).toLowerCase()
   // Older assets sometimes have no digest. Verify a temporary copy instead.
   const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'sherex-check-'))
   const target=path.join(temp,asset.name)
   try{
     run('release','download',tag,...options,'--pattern',asset.name,'--dir',temp)
     return digest(target)
   }finally{
     fs.rmSync(target,{force:true})
     fs.rmdirSync(temp)
   }
 }
 const expected=paths.map(p=>({p,name:path.basename(p),sha:digest(p)}))
 function missing(release){
   const assets=JSON.parse(run('api',api+'/'+release.id+'/assets?per_page=100','--paginate','--slurp')).flat()
   return expected.filter(entry=>{
     const asset=assets.find(a=>a.name===entry.name)
     if(!asset)return true
     if(asset.state!=='uploaded')throw Error('GitHub has an unfinished upload for '+entry.name+'. Check the release assets before retrying.')
     if(remoteHash(asset)!==entry.sha)throw Error(tag+' already contains a different '+entry.name+'. No assets replaced. For changed files, build and sign a new version.')
     return false
   })
 }
 let release=lookup()
 const created=!release
 if(!release){
   run('release','create',tag,...options,'--draft','--target',commit,'--title','Sherex Pearl '+tag.slice(1),'--notes',
    'Download Sherex-Pearl-Windows-x64.zip for first installation. Extract the complete folder and open Sherex Pearl.exe. Radmin VPN must be installed. The shared network invite is public. Sherex-Pearl.zip is for automatic updates only.')
   release=lookup()
   if(!release)throw Error('The draft is not yet visible. Run the publisher again to resume.')
 }
 const pending=missing(release)
 if(pending.length&&release.immutable)throw Error(tag+' is immutable. Publish a new version to add the missing files.')
 // Never replace an existing asset. Publish the manifest last.
 for(const entry of pending)run('release','upload',tag,...options,entry.p)
 if(pending.length&&missing(release).length)throw Error('Some assets are still missing. Run the publisher again to resume.')
 if(release.draft){
   run('release','edit',tag,...options,'--draft=false')
   const live=lookup()
   if(!live||live.draft)throw Error('Release publication not confirmed. Retry to verify.')
   release=live
   return {status:created?'Published':'Resumed and published',url:release.html_url}
 }
 return {status:pending.length?'Completed missing assets':'Already published and verified',url:release.html_url}
}

module.exports={syncRelease}
if(require.main===module){
 try{
   prepare()
   if(!process.argv.includes('--prepare-only'))publish()
 }catch(err){console.error(err.message);process.exitCode=1}
}
