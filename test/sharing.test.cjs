const test=require('node:test'),assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os')
const {EventEmitter}=require('node:events')
const {duplexPair}=require('node:stream')
const {catalogue,interval,broadcast,open}=require('../sharing.cjs')
const {collect}=require('../transfer.cjs')
const sender='26.2.3.4',receiver='26.2.3.5',netmask='255.0.0.0'
test('discovery advertises metadata only and expires after 3 missed broadcasts',()=>{
 assert.equal(interval,3000)
 assert.equal(broadcast(sender,netmask),'26.255.255.255')
 assert.throws(()=>broadcast('192.168.0.1',netmask))
 let clock=0
 const a=catalogue(sender,'PearlSociety'),b=catalogue(receiver,'pearlsociety',()=>clock)
 const data={sources:['C:/private/doc.txt'],list:[{name:'doc.txt',size:4}],total:4}
 const info=a.publish(data)
 const message=Buffer.from(JSON.stringify(info))
 assert.ok(!message.toString().includes('private'))
 const other=catalogue(receiver,'other')
 other.accept(message,sender)
 assert.deepEqual(other.view().offers,[])
 for(const host of [receiver,'192.168.1.1','127.0.0.1'])b.accept(message,host)
 assert.deepEqual(b.view().offers,[])
 b.accept(message,sender)
 clock+=interval;b.accept(message,sender)
 assert.equal(b.view().offers.length,1)
 clock+=interval*3
 assert.equal(b.view().offers.length,0)
})
test('two recipients independently download a folder, only after opting in', {timeout:8000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sherex-'))
 t.after(()=>fs.rm(dir,{recursive:true,force:true}))
 const source=path.join(dir,'source')
 await fs.mkdir(source)
 await fs.writeFile(path.join(source,'note.txt'),'data')
 const pack=await collect([source])
 const servers=new Map(),radios=new Map(),log=[],finished=[]
 t.mock.method(require('node:dgram'),'createSocket',()=>{
   const r=new EventEmitter()
   r.bind=(port,ip)=>{r.ip=ip;r.port=port;radios.set(ip,r);queueMicrotask(()=>r.emit('listening'))}
   r.setBroadcast=()=>{}
   r.send=(msg,port,target,cb)=>{
     assert.equal(target,'26.255.255.255')
     for(const radio of radios.values())radio.emit('message',msg,{port:r.port,address:r.ip})
     cb()
   }
   r.close=()=>radios.delete(r.ip)
   return r
 })
 t.mock.method(require('node:net'),'createServer',fn=>{
   const server=new EventEmitter()
   server.listen=(port,ip)=>{servers.set(ip,fn);queueMicrotask(()=>server.emit('listening'))}
   server.close=()=>{}
   return server
 })
 t.mock.method(require('node:net'),'connect',({host,localAddress})=>{
   const [s,c]=duplexPair()
   s.setTimeout=c.setTimeout=()=>{}
   s.remoteAddress=localAddress
   servers.get(host)(s)
   return c
 })
 const people=[]
 for(const address of [sender,receiver,'26.2.3.6']){
    const user=await open({address,netmask,name:'PearlSociety',chooseDestination:async()=>({root:path.join(dir,address)}),
      track(type){const j={type,id:log.length};log.push(j);return j},
      update:()=>()=>{},finish:j=>finished.push(j),fail:(j,e)=>{j.error=e},stops:new Map()})
    people.push(user);t.after(()=>user.close())
 }
 const [a,b,c]=people
 a.publish(pack)
 assert.equal(log.length,0)
 assert.equal(b.view().offers.length,1)
 assert.equal(c.view().offers.length,1)
 await assert.rejects(b.download('not-a-real-offer'))
 await b.download(b.view().offers[0].ref)
 await c.download(c.view().offers[0].ref)
 for(let i=0;i<100&&finished.length<4;i++)await new Promise(r=>setTimeout(r,15))
 for(const job of log)if(job.error)throw job.error
 assert.equal(finished.length,4)
 for(const ip of [receiver,'26.2.3.6']){
    const [out]=await fs.readdir(path.join(dir,ip))
    assert.equal(await fs.readFile(path.join(dir,ip,out,'note.txt'),'utf8'),'data')
 }
 a.unshare(a.view().shared[0].id)
 assert.deepEqual(b.view().offers,[])
 assert.deepEqual(c.view().offers,[])
})
