const fs=require('node:fs')
const fsp=require('node:fs/promises')
const crypto=require('node:crypto')
const path=require('node:path')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {pipeline}=require('node:stream/promises')
const {Transform}=require('node:stream')
const {repo,publicKey}=require('./update-config.json')
const base='https://github.com/'+repo+'/releases/'
const limit=536870912
const versionPattern=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
function newer(a,b){
  if(!versionPattern.test(a)||!versionPattern.test(b))return false
  const p=a.split('.'),q=b.split('.')
  for(let i=0;i<3;i++)if(p[i]!==q[i])return Number(p[i])>Number(q[i])
  return false
}
function verify(envelope,key=publicKey){
  const payload=Buffer.from(envelope.payload,'base64')
  if(!crypto.verify(null,payload,key,Buffer.from(envelope.signature,'base64')))throw Error('Assinatura da atualização inválida.')
  const m=JSON.parse(payload)
  if(m.product!=='sherex-pearl-win32-x64'||!versionPattern.test(m.version)||!/^[a-f0-9]{64}$/.test(m.sha256)
    ||!Number.isSafeInteger(m.bytes)||m.bytes<=0||m.bytes>limit)throw Error('Manifesto inválido.')
  return m
}
function installed(folder,current){
  try{
    const names=fs.readdirSync(folder).filter(n=>newer(n,current)).sort((a,b)=>newer(a,b)?-1:1)
    for(const name of names){
      try{
        const dir=path.join(folder,name)
        const m=verify(JSON.parse(fs.readFileSync(path.join(dir,'verified.json'),'utf8')))
        if(m.version===name&&valid(dir,name))return dir
      }catch{}
    }
  }catch{}
}
function valid(dir,v){
  const p=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'))
  return p.version===v&&p.name==='sherex-pearl'&&['main.cjs','preload.cjs','ui/index.html','helper/PearlHelper.exe'].every(f=>fs.existsSync(path.join(dir,f)))
}
async function request(url,signal){
  const res=await fetch(url,{signal,headers:{'User-Agent':'Sherex-Pearl','Cache-Control':'no-cache'}})
  if(!res.ok||!res.url.startsWith('https://'))throw Error('GitHub indisponível.')
  return res
}
async function install(folder,env,res,progress,signal){
  const m=verify(env)
  await fsp.mkdir(folder,{recursive:true})
  const tmp=await fsp.mkdtemp(path.join(folder,'.download-'))
  try{
    const archive=path.join(tmp,'update.zip'),dir=path.join(tmp,'app')
    const hash=crypto.createHash('sha256')
    let bytes=0,last=-1
    await pipeline(res.body,new Transform({transform(chunk,_,cb){
      bytes+=chunk.length
      if(bytes>m.bytes)return cb(Error('Tamanho inválido.'))
      hash.update(chunk)
      const pc=Math.floor(100*bytes/m.bytes)
      if(pc!==last){last=pc;progress('A descarregar Sherex Pearl '+m.version+' · '+pc+'%')}
      cb(null,chunk)
    }}),fs.createWriteStream(archive,{flags:'wx'}),{signal})
    if(bytes!==m.bytes||hash.digest('hex')!==m.sha256)throw Error('Ficheiro de atualização danificado.')
    progress('A instalar Sherex Pearl '+m.version+'…')
    await fsp.mkdir(dir)
    await promisify(execFile)(path.join(process.env.SystemRoot,'System32','tar.exe'),['-xf',archive,'-C',dir],{windowsHide:true,timeout:90000,signal})
    if(!valid(dir,m.version))throw Error('Atualização incompleta.')
    await fsp.writeFile(path.join(dir,'verified.json'),JSON.stringify(env))
    await fsp.rename(dir,path.join(folder,m.version))
    return m.version
  }finally{await fsp.rm(tmp,{recursive:true,force:true}).catch(()=>{})}
}
async function check(folder,current,progress,signal){
  const res=await request(base+'latest/download/latest.json',AbortSignal.any([signal,AbortSignal.timeout(6000)]))
  let text=''
  for await(const part of res.body){
    text+=Buffer.from(part).toString('utf8')
    if(text.length>16384)throw Error('Manifesto demasiado grande.')
  }
  const env=JSON.parse(text),m=verify(env)
  if(!newer(m.version,current))return
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(300000)])
  const data=await request(base+'download/v'+m.version+'/Sherex-Pearl.zip',timeout)
  return install(folder,env,data,progress,timeout)
}
module.exports={newer,verify,installed,install,check}
