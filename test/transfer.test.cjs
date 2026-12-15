const test=require('node:test')
const assert=require('node:assert/strict')
const net=require('node:net'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {once}=require('node:events')
const {collect,validate,send,receive,nonce}=require('../transfer.cjs')
test('unsafe paths and lengths',()=>{
  for(const name of ['../foo','a/../b','NUL','C:/x','/f','x\\y','x:y','a./b'])
    assert.throws(()=>validate([{name,size:0}]))
  assert.throws(()=>validate([{name:'x',size:-1}]))
})
for(const mode of ['accept','deny','wrong code'])test(mode,{timeout:10000},async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pearl-'))
  const from=path.join(dir,'Álbum'),to=path.join(dir,'out')
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  await fs.mkdir(path.join(from,'empty'),{recursive:true})
  const bytes=require('node:crypto').randomBytes(2000031)
  await fs.writeFile(path.join(from,'ç.txt'),bytes)
  await fs.writeFile(path.join(from,'zero'),'')
  const pack=await collect([from]),key=nonce()
  const [sock,out]=require("node:stream").duplexPair()
  sock.setTimeout=out.setTimeout=()=>{}
  const [rx,tx]=await Promise.allSettled([
    receive(sock,key,to,()=>mode==='accept',()=>{}).finally(()=>sock.end()),
    send(out,mode==='wrong code'?nonce():key,pack,()=>{}).finally(()=>out.end())])
  if(mode==='accept'){
    assert.equal(tx.status,'fulfilled',String(tx.reason))
    assert.deepEqual(await fs.readFile(path.join(rx.value,'ç.txt')),bytes)
    assert.deepEqual(await fs.readdir(path.join(rx.value,'empty')),[])
    assert.equal((await fs.stat(path.join(rx.value,'zero'))).size,0)
  }else{
    assert.equal(tx.status,'rejected')
    await assert.rejects(fs.stat(to))
  }
})
test('the same code is scoped to the selected network',()=>{
  const {sessionKey}=require('../transfer.cjs')
  const key=nonce()
  assert.notEqual(sessionKey(key,'Pearl'),sessionKey(key,'Other'))
  assert.equal(sessionKey(key,'Pearl'),sessionKey(key,'pearl'))
})
