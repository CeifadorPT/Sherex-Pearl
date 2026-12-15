const net = require('node:net')
const fs = require('node:fs/promises')
const path = require('node:path')
const {createHmac,randomBytes,timingSafeEqual} = require('node:crypto')
const {once} = require('node:events')
const port = 48172
const nonce = () => randomBytes(16).toString('hex')
const mac = key => createHmac('sha256',key)
const sign = (key,str) => mac(key).update(str).digest('hex')
function check(a,b){
  if(typeof a !== 'string'|| Buffer.byteLength(a)!==b.length || !timingSafeEqual(Buffer.from(a),Buffer.from(b)))
    throw Error('A partilha expirou ou os dados foram alterados.')
}
function validate(list){
  if(!Array.isArray(list)||!list.length||list.length>20000) throw Error('Seleção inválida ou demasiado grande.')
  let total=0
  const seen=new Set()
  for(const {name,size} of list){
    if(typeof name!=='string'||name.length>1024||name.split('/').some(s=>
      !s||/[. ]$|[\\<>:"|?*\x00-\x1f]|^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i.test(s))
      ||seen.has(name.toLowerCase()))throw Error('Nome inválido ou repetido.')
    seen.add(name.toLowerCase())
    if(size!==null && (!Number.isSafeInteger(size)||size<0))throw Error('Tamanho inválido.')
    total+=size
  }
  if(!Number.isSafeInteger(total))throw Error('Tamanho excessivo.')
  return total
}
async function collect(files){
  const list=[], sources=[], snapshots=[]
  async function visit(file,name){
    const st=await fs.lstat(file)
    if(st.isSymbolicLink()||!(st.isFile()||st.isDirectory()))throw Error('A seleção inclui uma ligação ou ficheiro especial.')
    if(list.length>=20000)throw Error('Limite de 20 000 entradas.')
    list.push({name,size:st.isDirectory()?null:st.size})
    sources.push(file)
    snapshots.push({resolved:await fs.realpath(file),ino:st.ino,mtime:st.mtimeMs})
    if(st.isDirectory())for(const child of await fs.readdir(file))await visit(path.join(file,child),name+'/'+child)
  }
  for(const f of files)await visit(f,path.basename(f))
  return {list,sources,snapshots,total:validate(list)}
}
function channel(socket){
  socket.on('error',()=>{})
  socket.setTimeout(120000,()=>socket.destroy(Error('Tempo esgotado.')))
  const iter=socket[Symbol.asyncIterator]()
  let buf=Buffer.alloc(0)
  async function read(n){
    if(!buf.length){
      const {value,done}=await iter.next()
      if(done)throw Error('Ligação interrompida.')
      buf=value
    }
    const part=buf.subarray(0,n)
    buf=buf.subarray(n)
    return part
  }
  async function exact(n){
    const parts=[]
    while(n){const p=await read(n);parts.push(p);n-=p.length}
    return Buffer.concat(parts)
  }
  async function write(chunk){
    if(socket.destroyed)throw Error('Ligação encerrada.')
    if(!socket.write(chunk))await once(socket,'drain')
  }
  function frame(n){
    if(n>4194304)throw Error('Lista demasiado grande.')
    return n
  }
  return {read,write,exact,
    async say(obj){
      const data=Buffer.from(JSON.stringify(obj)),h=Buffer.alloc(4)
      h.writeUInt32BE(frame(data.length))
      await write(h);await write(data)
    },
    async get(){return JSON.parse((await exact(frame((await exact(4)).readUInt32BE()))).toString())}
  }
}
async function send(socket,key,{list,sources,snapshots,total},progress){
  const c=channel(socket)
  const hello=nonce()
  await c.say({hello})
  const {challenge,proof}=await c.get()
  check(proof,sign(key,'receiver'+hello+challenge))
  const id=sign(key,'offer'+challenge+JSON.stringify(list))
  await c.say({list,id})
  const reply=await c.get()
  if(!reply.ok)throw Error('Pedido recusado ou partilha expirada.')
  check(reply.ok,sign(key,'accept'+id))
  let done=0
  for(const [i,item] of list.entries()){
    if(item.size===null)continue
    const hash=mac(key).update(id+'/'+i)
    let left=item.size
    const snap=snapshots[i]
    if(await fs.realpath(sources[i])!==snap.resolved)throw Error('A origem mudou. Volta a partilhar.')
    const handle=await fs.open(sources[i],'r')
    try{
      const stat=await handle.stat()
      if(!stat.isFile()||stat.ino!==snap.ino||stat.mtimeMs!==snap.mtime||stat.size!==item.size)
        throw Error('O ficheiro mudou. Volta a partilhar.')
      for await(const data of handle.createReadStream({autoClose:false})){
      if((left-=data.length)<0)throw Error('O ficheiro mudou.')
      hash.update(data)
      await c.write(data)
      progress(done+=data.length,total)
      }
    }finally{await handle.close()}
    if(left)throw Error('O ficheiro mudou.')
    await c.write(hash.digest())
  }
  check((await c.get()).done,sign(key,'done'+id))
}
async function receive(socket,key,destination,approve,progress){
  const root=typeof destination==='string'?destination:destination.root
  const c=channel(socket),challenge=nonce()
  const {hello}=await c.get()
  if(!/^[a-f0-9]{32}$/.test(hello))throw Error('Pedido inválido.')
  await c.say({challenge,proof:sign(key,'receiver'+hello+challenge)})
  const {list,id}=await c.get()
  check(id,sign(key,'offer'+challenge+JSON.stringify(list)))
  const total=validate(list)
  if(!await approve(list,total)){await c.say({ok:false});return}
  await fs.mkdir(root,{recursive:true})
  const temp=await fs.mkdtemp(path.join(root,'.parcial-'))
  let done=0
  try{
    await c.say({ok:sign(key,'accept'+id)})
    for(const [i,{name,size}] of list.entries()){
      const dest=path.join(temp,name)
      await fs.mkdir(size===null?dest:path.dirname(dest),{recursive:true})
      if(size===null)continue
      const hash=mac(key).update(id+'/'+i)
      const file=await fs.open(dest,'wx')
      try{
        let left=size
        while(left){
          const data=await c.read(left)
          await file.writeFile(data)
          hash.update(data)
          left-=data.length
          progress(done+=data.length,total)
        }
        check((await c.exact(32)).toString('hex'),hash.digest('hex'))
      }finally{await file.close()}
    }
    const final=await require('./destination.cjs').commit(temp,list,typeof destination==='string'?{root}:destination,challenge.slice(0,10))
    await c.say({done:sign(key,'done'+id)})
    return final
  }catch(e){await fs.rm(temp,{recursive:true,force:true});throw e}
}
const sessionKey=(secret,name)=>sign(secret,'Pearl/1/'+name.normalize('NFC').trim().toLowerCase())
module.exports={port,nonce,validate,collect,receive,send,sessionKey}
