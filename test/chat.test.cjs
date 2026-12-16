const test=require('node:test')
const assert=require('node:assert/strict')
const {room}=require('../chat.cjs')
const cipher=require('../ui/chat-crypto.js')
const area='aa'.repeat(32),a='26.0.0.1',b='26.0.0.2'
test('two peers decrypt only with matching secret and intact message',async()=>{
  let wire
  const alice=room(area,a,p=>wire=p),bob=room(area,b)
  const secret='frase secreta partilhada',text='Olá, tudo bem? 🌊'
  const key=await cipher.derive(secret,area)
  assert.equal(key.extractable,false)
  const bytes=await cipher.seal(key,a,text)
  assert.notDeepEqual(await cipher.seal(key,a,text),bytes)
  await alice.send(bytes)
  assert.ok(!wire.includes(secret)&&!wire.includes(text))
  bob.receive(wire,a)
  bob.receive(wire,a)
  assert.equal(bob.view().messages.length,1)
  const [msg]=bob.view().messages
  assert.equal(await cipher.open(null,msg),null)
  assert.equal(await cipher.open(await cipher.derive('outra frase',area),msg),null)
  assert.equal(await cipher.open(await cipher.derive(secret,area),msg),text)
  assert.equal(await cipher.open(key,{...msg,host:b}),null)
  wire[wire.length-1]^=1
  const other=room(area,b)
  other.receive(wire,a)
  assert.equal(await cipher.open(key,other.view().messages[0]),null)
  bob.close()
  assert.deepEqual(bob.view().messages,[])
})
test('network isolation, size checks and bounded history',async()=>{
  const bob=room(area,b),other=room('bb'.repeat(32),b)
  const alice=room(area,a,p=>{bob.receive(p,a);other.receive(p,a)})
  await assert.rejects(alice.send(new Uint8Array(1053)))
  for(let i=0;i<101;i++)await alice.send(Buffer.alloc(29,i))
  assert.equal(bob.view().messages.length,100)
  assert.equal(other.view().messages.length,0)
  assert.equal(bob.view(bob.view().version).unchanged,true)
})
