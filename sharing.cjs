const dgram=require('node:dgram')
const net=require('node:net')
const {createHash}=require('node:crypto')
const {once}=require('node:events')
const transfer=require('./transfer.cjs')
const interval=3000,ttl=interval*3
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const validId=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s)
const vpn=addr=>net.isIPv4(addr)&&addr.startsWith('26.')
function broadcast(address,mask){
  if(!vpn(address)||!net.isIPv4(mask)||!mask.startsWith('255.'))throw Error('Adaptador Radmin inválido.')
  const m=mask.split('.')
  return address.split('.').map((n,i)=>n|255-Number(m[i])).join('.')
}
function catalogue(address,name,now=Date.now){
  const area=digest(['sherex/2',name.normalize('NFC').trim().toLowerCase()])
  const mine=new Map(),peers=new Map()
  function publish(pack){
    if(mine.size>=12)throw Error('Termina uma das 12 partilhas antes de iniciar outra.')
    const {list,total}=pack
    if(Buffer.byteLength(JSON.stringify(list))>4194000)throw Error('A lista de ficheiros é demasiado grande.')
    const kind=list[0].size===null?'folder':list.length===1?'file':'batch'
    const info={area,id:transfer.nonce(),kind,name:list[0].name,count:list.length,total,hash:digest(list)}
    if(Buffer.byteLength(JSON.stringify(info))>1400)throw Error('Nome demasiado longo.')
    mine.set(info.id,{info,pack})
    return info
  }
  function accept(buf,host){
    if(!vpn(host)||host===address||buf.length>1400)return
    let m
    try{m=JSON.parse(buf.toString())}catch{return}
    if(!m||m.area!==area||!validId(m.id))return
    const ref=host+'/'+m.id
    if(m.end===true){peers.delete(ref);return}
    if(typeof m.name!=='string'||!m.name||m.name.length>255||/[\\/:<>"|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(m.name)
      ||!Number.isInteger(m.count)||m.count<1||m.count>20000||!Number.isSafeInteger(m.total)||m.total<0
      ||typeof m.hash!=='string'||!/^[a-f0-9]{64}$/.test(m.hash))return
    if(!['folder','batch','file'].includes(m.kind)||m.kind==='file'&&m.count!==1)return
    try{transfer.validate([{name:m.name,size:m.total}])}catch{return}
    const old=peers.get(ref)
    if(!old&&peers.size>=250)return
    if(old&&old.hash!==m.hash)return
    peers.set(ref,{ref,host,kind:m.kind,id:m.id,name:m.name,total:m.total,count:m.count,hash:m.hash,expires:now()+ttl})
  }
  function expire(){
    for(const [k,v] of peers)if(v.expires<=now())peers.delete(k)
  }
  function view(){
    expire()
    return {shared:[...mine.values()].map(({info:{name,count,total,id}})=>({id,name,count,total})),
      offers:[...peers.values()].map(({name,total,host,count,ref})=>({name,total,host,count,ref}))}
  }
  return {mine,peers,publish,accept,expire,view,area}
}
async function requestId(socket){
  socket.setTimeout(8000,()=>socket.destroy(Error('Tempo esgotado.')))
  let id=Buffer.alloc(0)
  while(id.length<32){
    const chunk=socket.read()
    if(chunk){
      if(chunk.length>32-id.length)throw Error('Pedido inválido.')
      id=Buffer.concat([id,chunk]);continue
    }
    if(socket.destroyed||socket.readableEnded)throw Error('Ligação interrompida.')
    await new Promise((resolve,reject)=>{
      function clear(){socket.off('readable',ready);socket.off('close',closed);socket.off('end',closed)}
      function ready(){clear();resolve()}
      function closed(){clear();reject(Error('Ligação interrompida.'))}
      socket.once('readable',ready);socket.once('close',closed);socket.once('end',closed)
    })
  }
  const value=id.toString('utf8')
  if(!validId(value))throw Error('Pedido inválido.')
  return value
}
async function open({address,netmask,name,chooseDestination,track,update,finish,fail,stops}){
  const target=broadcast(address,netmask)
  const book=catalogue(address,name)
  const chat=require('./chat.cjs').room(book.area,address,packet=>new Promise((resolve,reject)=>{
    if(closed)return reject(Error('Rede desligada.'))
    udp.send(packet,transfer.port,target,err=>err?reject(err):resolve())
  }))
  const udp=dgram.createSocket('udp4')
  const sockets=new Map(),downloading=new Set()
  let timer,closed=false,warning=''
  function announce(info){
    if(closed)return
    udp.send(Buffer.from(JSON.stringify(info)),transfer.port,target,err=>{
      warning=err?'Não foi possível anunciar na VPN. Verifica a porta UDP '+transfer.port+'.':''
    })
  }
  function tick(){
    book.expire()
    for(const {info} of book.mine.values())announce(info)
  }
  function monitor(socket,id){
    socket.on('error',()=>{})
    sockets.set(socket,id)
    socket.once('close',()=>sockets.delete(socket))
  }
  const tcp=net.createServer(async socket=>{
    if(closed||!vpn(socket.remoteAddress)||socket.remoteAddress===address)return socket.destroy()
    monitor(socket,null)
    let job
    try{
      const id=await requestId(socket)
      const entry=book.mine.get(id)
      if(!entry||closed)return socket.destroy()
      sockets.set(socket,id)
      job=track('Enviado',entry.info.name,entry.info.total)
      job.peer=socket.remoteAddress
      stops.set(job.id,()=>socket.destroy())
      await transfer.send(socket,transfer.sessionKey(id,name),entry.pack,update(job))
      finish(job)
    }catch(err){if(job)fail(job,err);socket.destroy()}finally{if(!socket.destroyed)socket.end()}
  })
  tcp.maxConnections=12
  function unshare(id){
    if(!book.mine.delete(id))return
    announce({area:book.area,id,end:true})
    for(const [socket,key] of sockets)if(key===id)socket.destroy()
  }
  function close(){
    if(closed)return
    clearInterval(timer)
    for(const id of book.mine.keys())unshare(id)
    closed=true
    chat.close()
    for(const socket of sockets.keys())socket.destroy()
    try{udp.close()}catch{}
    tcp.close()
  }
  try{
    tcp.listen(transfer.port,address)
    await once(tcp,'listening')
    udp.bind(transfer.port,address)
    await once(udp,'listening')
    udp.setBroadcast(true)
    udp.on('message',(buf,r)=>{
      if(r.port!==transfer.port||!vpn(r.address)||r.address===address)return
      if(buf[0]===0x50)chat.receive(buf,r.address)
      else book.accept(buf,r.address)
    })
    udp.on('error',()=>{warning='Não foi possível receber anúncios na VPN.'})
    tcp.on('error',()=>{warning='Ligação TCP indisponível. Volta a ligar a VPN.'})
    timer=setInterval(tick,interval)
  }catch{
    close()
    throw Error('Não foi possível abrir a porta '+transfer.port+' (UDP e TCP) no Radmin. Fecha outras instâncias da Pearl.')
  }
  async function download(ref){
    book.expire()
    const info=book.peers.get(ref)
    if(!info||closed)throw Error('A partilha já não está disponível.')
    if(downloading.has(ref))throw Error('Esta descarga já está em curso.')
    downloading.add(ref)
    let destination
    try{destination=await chooseDestination(info)}finally{downloading.delete(ref)}
    if(!destination)return
    book.expire()
    if(closed||book.peers.get(ref)?.hash!==info.hash)throw Error('A partilha terminou enquanto escolhias o destino.')
    const socket=net.connect({host:info.host,port:transfer.port,localAddress:address})
    monitor(socket,null)
    downloading.add(ref)
    const job=track('Recebido',info.name,info.total)
    job.peer=info.host
    stops.set(job.id,()=>socket.destroy())
    socket.write(info.id)
    transfer.receive(socket,transfer.sessionKey(info.id,name),destination,
      (list,total)=>list[0].name===info.name&&list.length===info.count&&total===info.total&&digest(list)===info.hash,update(job))
      .then(dir=>{if(!dir)throw Error('A partilha mudou.');job.location=dir;finish(job)})
      .catch(e=>fail(job,e)).finally(()=>{socket.end();downloading.delete(ref)})
  }
  return {chat,close,download,unshare,publish(pack){announce(book.publish(pack))},
    view(){return {...book.view(),warning,downloading:[...downloading]}}}
}
module.exports={open,catalogue,interval,broadcast,requestId}
