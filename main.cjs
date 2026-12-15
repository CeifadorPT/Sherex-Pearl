const {app,BrowserWindow,dialog,ipcMain,clipboard,shell}=require('electron')
app.setAppUserModelId('Sherex.Pearl')
const os=require('node:os'),net=require('node:net'),path=require('node:path')
const fs=require('node:fs/promises'),{execFile}=require('node:child_process')
const {promisify}=require('node:util')
const helper=require('./helper.cjs')
const transfer=require('./transfer.cjs')
const runAuto=require('./radmin.cjs')
let attempt
const ip=()=>Object.entries(os.networkInterfaces()).find(([n])=>/Radmin VPN/i.test(n))?.[1]?.find(a=>a.family==='IPv4'&&a.address.startsWith('26.'))?.address
const root=()=>path.join(app.getPath('downloads'),'Sherex Pearl')
let win,server,key,local,networkName,selection,client,creating=false
const jobs=[],stops=new Map()
function track(type,name,total=0){
  const job={id:transfer.nonce(),type,name,total,bytes:0,state:'A aguardar'}
  jobs.unshift(job)
  return job
}
const update=j=>(bytes,total)=>Object.assign(j,{bytes,total,state:'Em curso'})
const finish=j=>{if(j.state==='Cancelado')return;j.state='Concluído';j.bytes=j.total;stops.delete(j.id)}
const fail=(j,e)=>{if(j.state==='Cancelado')return;j.state='Erro';j.error=e.message;stops.delete(j.id)}
async function python(mode){
  const {exe,args,cwd}=helper(mode)
  try{
    const {stdout}=await promisify(execFile)(exe,args,{cwd,windowsHide:true,timeout:mode==='create'?90000:20000})
    if(mode!=='create')return JSON.parse(stdout)
    const name=stdout.match(/network created: (.+)/)?.[1],password=stdout.match(/password: (.+)/)?.[1]
    if(name&&password)return {name,password}
  }catch(e){
    if(e.code==='ENOENT')throw Error('Assistente da Pearl em falta. Extrai a pasta completa.')
    if(e.stderr?.includes('ModuleNotFoundError'))throw Error('Assistente incompleto. Extrai a pasta completa.')
  }
  throw Error('Verifica se o Radmin está aberto, em inglês e com sessão iniciada. Consulta a lista de redes antes de repetir.')
}
function disconnect(){
  server?.close()
  server=key=local=networkName=undefined
}
async function connect(name,verified=false){
  const address=ip()
  if(!address||(!verified&&!(await python('status')).includes(name)))throw Error('Abre o Radmin, liga a VPN e volta a verificar a rede.')
  if(server)disconnect()
  const token=transfer.nonce()
  const listener=net.createServer(socket=>{
    let job
    if(!socket.remoteAddress.startsWith('26.')||token!==key)return socket.destroy()
    transfer.receive(socket,transfer.sessionKey(token,name),root(),async(list,total)=>{
      const {response}=await dialog.showMessageBox(win,{type:'question',buttons:['Recusar','Receber'],defaultId:0,cancelId:0,
        message:'Receber de '+socket.remoteAddress+'?',detail:list.slice(0,5).map(x=>x.name).join('\n')+'\n\n'+list.length+' entradas · '+total.toLocaleString('pt-PT')+' bytes\nAceita apenas envios que reconheces.'})
      if(response!==1||socket.destroyed||token!==key)return false
      job=track('Recebido',list[0].name,total)
      stops.set(job.id,()=>socket.destroy())
      return true
    },(...args)=>update(job)(...args)).then(dest=>{if(dest)finish(job)}).catch(e=>{if(job)fail(job,e)}).finally(()=>socket.end())
  })
  listener.maxConnections=6
  await new Promise((resolve,reject)=>{
    listener.once('error',()=>reject(Error('Não foi possível abrir a porta TCP '+transfer.port+'. Fecha outras instâncias da Pearl.')))
    listener.listen(transfer.port,address,resolve)
  })
  server=listener;local=address;key=token;networkName=name
  return {name,ip:local}
}
async function send(code){
  const [host,secret]=String(code).trim().split('/')
  if(!server||ip()!==local||!selection)throw Error('Verifica a rede e escolhe ficheiros.')
  if(!net.isIPv4(host)||!host.startsWith('26.')||!/^[a-f0-9]{32}$/.test(secret))throw Error('Cola o código de receção completo.')
  if(host===local)throw Error('Usa o código da outra pessoa.')
  const pack=selection
  selection=null
  const j=track('Enviado',pack.list[0].name,pack.total)
  const socket=net.connect({host,localAddress:local,port:transfer.port})
  stops.set(j.id,()=>socket.destroy())
  transfer.send(socket,transfer.sessionKey(secret,networkName),pack,update(j)).then(()=>finish(j)).catch(e=>fail(j,e)).finally(()=>socket.end())
}
async function torrent(input){
  if(input===null){
    const res=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Torrent',extensions:['torrent']}]})
    if(res.canceled)return
    if((await fs.stat(res.filePaths[0])).size>16000000)throw Error('Metadados demasiado grandes.')
    input=new Uint8Array(await fs.readFile(res.filePaths[0]))
  }else{
    input=require('./magnet.cjs')(input)
  }
  const {default:WebTorrent}=await import('webtorrent')
  if(!client){
    client=new WebTorrent({webSeeds:false,natUpnp:false,natPmp:false,lsd:false,utp:false})
    client.on('error',e=>dialog.showErrorBox('BitTorrent',e.message))
  }
  const base=path.join(root(),'Torrents')
  await fs.mkdir(base,{recursive:true})
  const dest=await fs.mkdtemp(path.join(base,'BT-'))
  const j=track('Torrent','A procurar metadados')
  try{
    const t=client.add(input,{path:dest})
    const timer=setInterval(()=>{
      j.name=t.name||t.infoHash||j.name
      j.total=t.length||0;j.bytes=t.downloaded||0;j.speed=t.downloadSpeed
      j.state=t.ready?'A descarregar':'A procurar pares'
    },500)
    t.once('close',()=>clearInterval(timer))
    t.on('error',e=>{clearInterval(timer);fail(j,e)})
    t.once('done',()=>{clearInterval(timer);j.name=t.name;j.total=t.length;finish(j);t.destroy()})
    stops.set(j.id,()=>{clearInterval(timer);t.destroy()})
  }catch(e){fail(j,e)}
  return true
}
async function auto(){
  if(attempt)throw Error('Já existe uma tentativa em curso.')
  attempt=runAuto(text=>{if(!win.isDestroyed())win.webContents.send('phase',text)})
  let result
  try{result=await attempt.result}finally{attempt=null}
  const errors={
    missing:'Não encontrei o Radmin VPN instalado.',
    tray:'O Radmin já está aberto mas não consigo aceder à janela. Abre-o pelo ícone junto ao relógio e tenta novamente.',
    process_list:'Não consegui verificar os processos do Windows. A Pearl não abriu outra instância.',
    startup:'O Radmin não abriu a janela a tempo. Verifica se já iniciou e tenta novamente.',
    service:'O serviço Radmin VPN Control Service não está disponível. Inicia o serviço no Windows e tenta novamente.',
    offline:'O Radmin não ficou online. Confirma a ligação e a sessão no Radmin VPN.',
    credential:'Este utilizador do Windows ainda não tem a palavra-passe guardada. Usa a entrada manual uma vez.',
    menu:'Confirma que o idioma do Radmin está em inglês e que o menu Network está ativo.',
    dialog:'Não consegui identificar o formulário Join Network. Conclui a entrada no Radmin e tenta novamente.',
    refused:'A rede PearlSociety não apareceu na lista. Verifica a mensagem do Radmin e as credenciais.'
  }
  if(result.name?.toLowerCase()!=='pearlsociety')throw Error(errors[result.error]||'Não foi possível confirmar a PearlSociety no Radmin.')
  return connect(result.name,true)
}
let checking
async function checkUpdates(){
  if(!app.isPackaged||checking)return false
  checking=new AbortController()
  try{
    const version=await require('./updates.cjs').check(path.join(app.getPath('userData'),'releases'),require('./package.json').version,
      text=>{if(!win.isDestroyed())win.webContents.send('phase',text)},checking.signal)
    if(version){
      app.relaunch()
      app.quit()
      return true
    }
  }catch(err){
    if(!checking.signal.aborted)console.warn('Update skipped:',err.message)
  }finally{checking=null}
  return false
}
const actions={
  update:checkUpdates,skipUpdate:()=>checking?.abort(),
  auto,cancelAuto:()=>attempt?.cancel(),
  status:async launch=>({ip:ip(),names:await python(launch?'open':'status')}),
  join:()=>python('join'),
  async create(){
    if(creating)throw Error('Criação em curso.')
    creating=true
    try{return await python('create')}finally{creating=false}
  },
  connect,disconnect,
  copy(){if(!key||local!==ip())throw Error('Volta a ligar a rede.');clipboard.writeText(local+'/'+key)},
  async choose(folder){
    const res=await dialog.showOpenDialog(win,{properties:folder?['openDirectory']:['openFile','multiSelections']})
    if(res.canceled)return
    selection=await transfer.collect(res.filePaths)
    return {name:selection.list[0].name,count:selection.list.length,total:selection.total}
  },
  send,torrent,
  stop(id){const j=jobs.find(x=>x.id===id);if(!stops.has(id))return;stops.get(id)();stops.delete(id);j.state='Cancelado'},
  async folder(){await fs.mkdir(root(),{recursive:true});const error=await shell.openPath(root());if(error)throw Error(error)},
  jobs:()=>({jobs,online:!!server&&ip()===local})
}
if(!app.isPackaged&&process.argv.includes('--preview'))app.setPath('userData',path.resolve('.local/profile'))
if(!app.requestSingleInstanceLock())app.quit()
else app.whenReady().then(()=>{
  for(const [name,fn] of Object.entries(actions))ipcMain.handle(name,async(e,arg)=>{
    if(e.senderFrame!==win.webContents.mainFrame)throw Error('Origem inválida')
    return fn(arg)
  })
  win=new BrowserWindow({show:false,icon:path.join(__dirname,"ui","pearl.ico"),width:1120,height:760,minWidth:840,minHeight:620,autoHideMenuBar:true,backgroundColor:'#101010',
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  win.once('ready-to-show',()=>win.show())
  win.removeMenu()
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.on('close',e=>{checking?.abort();attempt?.cancel();if(creating){e.preventDefault();dialog.showErrorBox('Sherex Pearl','Aguarda que o Radmin termine a criação.')}})
  win.loadFile(path.join(__dirname,'ui','index.html'))
  if(!app.isPackaged&&process.argv.includes('--preview'))require('./test/preview.cjs')(win,app)
})
app.on('window-all-closed',()=>{disconnect();client?.destroy();app.quit()})

