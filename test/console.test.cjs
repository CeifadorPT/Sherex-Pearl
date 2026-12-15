const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {duplexPair}=require('node:stream')
const remote=require('../console.cjs')
const {port,ttl,areaFor,splitText}=remote

function network(t){
  const servers=new Map(),radios=new Map()
  t.mock.method(require('node:dgram'),'createSocket',()=>{
    const radio=new EventEmitter()
    radio.bind=(p,ip)=>{radio.ip=ip;radio.port=p;radios.set(ip,radio);queueMicrotask(()=>radio.emit('listening'))}
    radio.setBroadcast=()=>{}
    radio.send=(message,p,target,callback)=>{
      for(const other of radios.values())other.emit('message',Buffer.from(message),{port:p,address:radio.ip})
      callback?.()
    }
    radio.close=()=>radios.delete(radio.ip)
    return radio
  })
  t.mock.method(require('node:net'),'createServer',handler=>{
    const server=new EventEmitter()
    server.listen=(p,ip)=>{servers.set(ip,handler);queueMicrotask(()=>server.emit('listening'))}
    server.close=()=>{}
    return server
  })
  t.mock.method(require('node:net'),'connect',({host,localAddress})=>{
    const [serverSide,clientSide]=duplexPair()
    serverSide.setTimeout=clientSide.setTimeout=()=>{}
    serverSide.remoteAddress=localAddress
    serverSide.once('close',()=>clientSide.destroy())
    clientSide.once('close',()=>serverSide.destroy())
    serverSide.on('end',()=>clientSide.destroy())
    clientSide.on('end',()=>serverSide.destroy())
    servers.get(host)(serverSide)
    queueMicrotask(()=>clientSide.emit('connect'))
    return clientSide
  })
  return {radios}
}
function service(address,user,hostName,{approve=async()=>true,emit=()=>{}}={}){
  return remote.open({address,netmask:'255.0.0.0',name:'PearlSociety',user,hostName,approve,emit})
}
async function until(test,label,timeout=8000){
  const start=Date.now()
  while(Date.now()-start<timeout){
    if(test())return
    await new Promise(resolve=>setTimeout(resolve,15))
  }
  throw Error('Timeout: '+label)
}
test('discovery carries only session metadata, ignores invalid peers and expires',async t=>{
  t.mock.timers.enable({apis:['setInterval','Date']})
  const {radios}=network(t)
  const bob=await service('26.2.3.5','bob','PC-B')
  t.after(()=>bob.close())
  const radio=radios.get('26.2.3.5')
  const area=areaFor('PearlSociety')
  const packet=user=>({app:'sherex-console',v:1,area,id:'a'.repeat(32),user,hostName:'PC-A',port})
  radio.emit('message',Buffer.from(JSON.stringify({...packet('alice'),area:'bad'})),{port,address:'26.2.3.4'})
  radio.emit('message',Buffer.from(JSON.stringify(packet('alice'))),{port,address:'192.168.1.4'})
  radio.emit('message',Buffer.from(JSON.stringify(packet('alice'))),{port,address:'26.2.3.5'})
  assert.deepEqual(bob.state().sessions,[])
  radio.emit('message',Buffer.from(JSON.stringify(packet('alice'))),{port,address:'26.2.3.4'})
  assert.deepEqual(bob.state().sessions,[
    {ref:'26.2.3.4/'+'a'.repeat(32),id:'a'.repeat(32),host:'26.2.3.4',port,user:'alice',hostName:'PC-A'}
  ])
  t.mock.timers.tick(ttl+1)
  assert.deepEqual(bob.state().sessions,[])
})
test('host requires approval and streams CMD and PowerShell output',{timeout:20000},async t=>{
  network(t)
  const requests=[],hostEvents=[],clientEvents=[]
  const host=await service('26.2.3.4','alice','PC-A',{
    approve:async request=>{requests.push(request);return request.user!=='mallory'},
    emit:event=>hostEvents.push(event)
  })
  const bob=await service('26.2.3.5','bob','PC-B',{emit:event=>clientEvents.push(event)})
  const denied=await service('26.2.3.6','mallory','PC-C',{emit:event=>clientEvents.push(event)})
  t.after(()=>{bob.close();denied.close();host.close()})
  await host.startHost()
  await until(()=>bob.state().sessions.length===1,'session discovery')
  const session=bob.state().sessions[0]
  bob.join(session.ref)
  await until(()=>bob.state().client?.status==='joined','host approval')
  assert.equal(requests.length,1)
  assert.equal(requests[0].user,'bob')
  assert.equal(requests[0].hostName,'PC-B')
  assert.equal(requests[0].ip,'26.2.3.5')
  assert.equal(host.state().host.clients[0].user,'bob')
  assert.throws(()=>bob.exec('bash','whoami'),/PowerShell ou CMD/)

  bob.exec('cmd','echo olá')
  await until(()=>clientEvents.some(event=>event.type==='exit'),'cmd exit')
  const cmdExit=clientEvents.find(event=>event.type==='exit')
  const cmdOut=clientEvents.filter(event=>event.type==='output'&&event.id===cmdExit.id).map(event=>event.data).join('')
  assert.match(cmdOut,/olá/)
  assert.equal(cmdExit.code,0)

  clientEvents.length=0
  bob.exec('cmd','echo "hello world"')
  await until(()=>clientEvents.some(event=>event.type==='exit'),'quoted cmd exit')
  const quotedExit=clientEvents.find(event=>event.type==='exit')
  const quotedOut=clientEvents.filter(event=>event.type==='output'&&event.id===quotedExit.id).map(event=>event.data).join('')
  assert.match(quotedOut,/"hello world"/)
  assert.doesNotMatch(quotedOut,/\\"/)

  clientEvents.length=0
  bob.exec('powershell','Write-Output "olá"')
  await until(()=>clientEvents.some(event=>event.type==='exit'),'powershell exit')
  const psExit=clientEvents.find(event=>event.type==='exit')
  const psOut=clientEvents.filter(event=>event.type==='output'&&event.id===psExit.id).map(event=>event.data).join('')
  assert.match(psOut,/olá/)
  assert.equal(psExit.code,0)

  bob.leave()
  await until(()=>!host.state().host?.clients.length,'host sees disconnect')
  const pending=denied.join(session.ref)
  assert.equal(pending.pending,true)
  await until(()=>denied.state().client===null,'denied clears')
  assert.equal(requests.length,2)
  assert.equal(requests[1].user,'mallory')
  assert.ok(clientEvents.some(event=>event.type==='denied'))
  assert.equal(host.state().host.clients.length,0)
  assert.ok(hostEvents.some(event=>event.type==='client-connected'))
})
test('splitText keeps surrogate pairs intact and limits chunks',()=>{
  const text='a'.repeat(5)+'😀'.repeat(3)
  assert.equal(splitText(text,6).join(''),text)
  for(const part of splitText(text,6))assert.ok(!/[\uD800-\uDBFF]$/.test(part))
})
