const {app,BrowserWindow,Tray,Menu,dialog,ipcMain,shell}=require('electron')
app.setAppUserModelId('Sherex.Pearl')
const os=require('node:os'),path=require('node:path')
const fs=require('node:fs/promises'),{execFile,spawn,spawnSync}=require('node:child_process')
const {promisify}=require('node:util')
const helper=require('./helper.cjs')
const transfer=require('./transfer.cjs')
const runAuto=require('./radmin.cjs')
const klhy=require('./klhy.cjs')
const consoleUser=os.userInfo().username,consoleHost=os.hostname()
let consoleAuto=process.argv.includes('--sherex-console-auto')
const elevated=process.platform==='win32'&&(()=>{
  try{return spawnSync('fltmc.exe',[],{windowsHide:true,stdio:'ignore',timeout:5000}).status===0}catch{return false}
})()
let attempt
const adapter=()=>Object.entries(os.networkInterfaces()).find(([n])=>/Radmin VPN/i.test(n))?.[1]?.find(a=>a.family==='IPv4'&&a.address.startsWith('26.'))
const ip=()=>adapter()?.address
let lastFolder
async function chooseDestination(info){
  const picked=await require('./destination.cjs').choose(dialog,win,lastFolder||app.getPath('downloads'),info)
  if(picked)lastFolder=picked.root
  return picked
}
let win,server,local,selection,client,creating=false
let consoleNet,consoleWarning='',consoleAutoError=''
const approvals=new Map()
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
function currentChat(arg){
  if(!server||ip()!==local||server.chat.session!==arg?.session)throw Error('Volta a ligar à rede.')
  return server.chat
}
function disconnect(){
  cancelApprovals()
  consoleNet?.close()
  consoleNet=undefined
  consoleWarning=''
  consoleAutoError=''
  server?.close()
  server=local=selection=undefined
}
async function connect(name,verified=false){
  const iface=adapter()
  if(!iface||(!verified&&!(await python('status')).includes(name)))throw Error('Abre o Radmin, liga a VPN e volta a verificar a rede.')
  if(server)disconnect()
  server=await require('./sharing.cjs').open({address:iface.address,netmask:iface.netmask,name,chooseDestination,track,update,finish,fail,stops})
  local=iface.address
  await startConsoleNetwork(iface.address,iface.netmask,name)
  if(consoleAuto){
    consoleAuto=false
    if(elevated)try{await openConsoleHost()}catch(err){consoleAutoError=err.message;sendConsole({type:'auto-error',message:err.message})}
  }
  return {name,ip:local}
}
function requireOnline(){
  if(!server||ip()!==local)throw Error('Volta a ligar a rede.')
  return server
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
  const destination=await chooseDestination({kind:'torrent'})
  if(!destination)return
  const {default:WebTorrent}=await import('webtorrent')
  if(!client){
    client=new WebTorrent({webSeeds:false,natUpnp:false,natPmp:false,lsd:false,utp:false})
    client.on('error',e=>dialog.showErrorBox('BitTorrent',e.message))
  }
  const base=destination.root
  await fs.mkdir(base,{recursive:true})
  const dest=await fs.mkdtemp(path.join(base,'BT-'))
  const j=track('Torrent','A procurar metadados')
  j.location=dest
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
const {loginSettings,launchMode,display,bindMinimize,readMinimizePreference}=require('./settings.cjs')
const startup=loginSettings(app)
const version=require('./package.json').version
let checking,prepared,tray
let minimizeToTray=false
const trayPreference=()=>path.join(app.getPath('userData'),'minimize-to-tray.json')
async function saveTray(value){
  if(typeof value!=='boolean')throw Error('Opção inválida.')
  await fs.writeFile(trayPreference(),JSON.stringify(value))
  minimizeToTray=value
  return value
}
function bringForward(){
  if(!win||win.isDestroyed())return
  if(win.isMinimized())win.restore()
  win.show()
  win.focus()
  if(tray&&!tray.isDestroyed())tray.destroy()
  tray=undefined
}
function sendConsole(event){if(win&&!win.isDestroyed())win.webContents.send('console/event',event)}
function showNextNotice(){
  const entry=approvals.values().next().value
  if(!entry||entry.popup||entry.reviewing)return
  const {request}=entry
  const deny=()=>emitConsole({type:'request-cancelled',id:request.id})
  try{
    const {screen}=require('electron')
    const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    const width=Math.min(804,area.width)
    const popup=entry.popup=new BrowserWindow({
      x:area.x+Math.floor((area.width-width)/2),y:area.y,width,height:width<580?248:176,
      frame:false,transparent:true,show:false,alwaysOnTop:true,skipTaskbar:true,resizable:false,
      maximizable:false,minimizable:false,hasShadow:false,
      webPreferences:{preload:path.join(__dirname,'ui','notice.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}
    })
    popup.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    popup.webContents.on('will-navigate',e=>e.preventDefault())
    popup.once('closed',()=>{if(entry.popup===popup&&approvals.get(request.id)===entry)deny()})
    popup.webContents.on('ipc-message',(event,channel,action)=>{
      if(channel!=='notice-action'||entry.popup!==popup||approvals.get(request.id)!==entry)return
      if(action==='deny')return deny()
      if(action!=='review')return
      entry.reviewing=true
      entry.popup=null
      popup.destroy()
      bringForward()
      sendConsole({type:'request',request})
    })
    popup.loadFile(path.join(__dirname,'ui','notice.html')).then(()=>{
      if(entry.popup!==popup||popup.isDestroyed())return
      const label=value=>String(value||'').replace(/[\u202a-\u202e\u2066-\u2069]/g,'').slice(0,48)
      popup.showInactive()
      popup.webContents.send('notice-data',{user:label(request.user),device:label(request.hostName)+' · '+request.ip})
    }).catch(()=>{if(approvals.get(request.id)===entry)deny()})
  }catch{deny()}
}
function settleApproval(id,allow){
  const entry=approvals.get(id)
  if(!entry||allow&&!entry.reviewing)return false
  clearTimeout(entry.timer)
  approvals.delete(id)
  entry.popup?.destroy()
  entry.resolve(!!allow)
  queueMicrotask(showNextNotice)
  return true
}
function cancelApprovals(){
  for(const id of approvals.keys())emitConsole({type:'request-cancelled',id})
}
function requestApproval(request){
  return new Promise(resolve=>{
    if(!win||win.isDestroyed()||approvals.has(request.id)){resolve(false);return}
    const timer=setTimeout(()=>emitConsole({type:'request-cancelled',id:request.id}),90000)
    approvals.set(request.id,{resolve,timer,request})
    showNextNotice()
  })
}
function emitConsole(event){
  if(event?.type==='request-cancelled')settleApproval(event.id,false)
  sendConsole(event)
}
function consoleState(){
  const base=consoleNet?consoleNet.state():{sessions:[],host:null,client:null,warning:''}
  return {...base,elevated,online:!!server&&ip()===local,user:consoleUser,hostName:consoleHost,
    warning:consoleWarning||base.warning||'',autoError:consoleAutoError}
}
async function startConsoleNetwork(address,netmask,name){
  try{
    consoleNet=await klhy.open({address,netmask,name,user:consoleUser,hostName:consoleHost,approve:requestApproval,emit:emitConsole})
    consoleWarning=''
  }catch(err){
    consoleNet=undefined
    consoleWarning=err.message
  }
}
async function openConsoleHost(){
  if(!consoleNet)throw Error(consoleWarning||'A consola não está disponível.')
  if(!elevated)throw Error('Abre a Pearl como administrador para criares uma sessão.')
  if(!server||ip()!==local)throw Error('Liga-te à rede Radmin primeiro.')
  await consoleNet.startHost()
  return consoleState()
}
function winArg(value){
  if(value===''||/[\s"]/.test(value))
    return '"'+String(value).replace(/(\\*)"/g,'$1$1\\"').replace(/(\\+)$/,'$1$1')+'"'
  return String(value)
}
function relaunchAsAdmin(extra=[]){
  if(process.platform!=='win32')throw Error('A Pearl só pode ser reiniciada como administrador no Windows.')
  if(elevated)return false
  const args=[...process.argv.slice(1).filter(a=>!a.startsWith('--sherex-startup=')&&a!=='--sherex-console-auto'),...extra]
  const argumentList=args.map(winArg).join(' ')
  const quote=value=>"'"+String(value).replace(/'/g,"''")+"'"
  const script='Start-Sleep -Milliseconds 600; Start-Process -FilePath '+quote(process.execPath)+
    (argumentList?' -ArgumentList '+quote(argumentList):'')+' -Verb RunAs'
  const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',script],
    {windowsHide:true,detached:true,stdio:'ignore'})
  child.on('error',()=>{})
  child.unref()
  app.releaseSingleInstanceLock()
  setTimeout(()=>app.exit(0),250)
  return true
}
function makeTray(){
  if(tray&&!tray.isDestroyed())return
  const item=new Tray(path.join(__dirname,'ui','pearl.ico'))
  item.setToolTip('Sherex Pearl')
  item.setContextMenu(Menu.buildFromTemplate([
    {label:'Abrir Sherex Pearl',click:bringForward},
    {type:'separator'},
    {label:'Sair',click:()=>app.quit()}
  ]))
  item.on('click',bringForward)
  tray=item
}
function restartUpdate(){
  if(!prepared)throw Error('Não há uma atualização pronta.')
  if(stops.size||creating||attempt)throw Error('Aguarda que as transferências e a ligação terminem antes de reiniciar.')
  app.relaunch({args:[]})
  app.quit()
}
async function checkUpdates(manual=false){
  if(!app.isPackaged){
    if(manual)throw Error('Abre Sherex Pearl.exe para procurar atualizações.')
    return false
  }
  if(checking)throw Error('Já existe uma verificação em curso.')
  if(prepared)return prepared
  checking=new AbortController()
  try{
    prepared=await require('./updates.cjs').check(path.join(app.getPath('userData'),'releases'),version,
      text=>{if(!win.isDestroyed())win.webContents.send('phase',text)},checking.signal)
    if(manual)return prepared||null
    if(prepared){
      app.relaunch()
      app.quit()
      return true
    }
  }catch(err){
    if(manual)throw Error(checking.signal.aborted?'Verificação cancelada.':'Não foi possível verificar ou instalar a atualização. Confirma a ligação e a disponibilidade da versão no GitHub.')
    if(!checking.signal.aborted)console.warn('Update skipped:',err.message)
  }finally{checking=null}
  return false
}
const actions={
  settings:()=>({version,startup:startup.read(),prepared,minimizeToTray}),
  saveTray,
  hideToTray(){makeTray();win.hide()},
  startupOptions:()=>shell.openExternal('ms-settings:startupapps'),
  saveStartup:options=>startup.save(options),
  manualUpdate:()=>checkUpdates(true),restartUpdate,
  update:()=>checkUpdates(false),skipUpdate:()=>checking?.abort(),
  auto,cancelAuto:()=>attempt?.cancel(),
  status:async launch=>({ip:ip(),names:await python(launch?'open':'status')}),
  join:()=>python('join'),
  async create(){
    if(creating)throw Error('Criação em curso.')
    creating=true
    try{return await python('create')}finally{creating=false}
  },
  connect,disconnect,
  chatState:revision=>server&&ip()===local?server.chat.view(revision):null,

  chatSend:arg=>currentChat(arg).send(arg.body),
  publish(){
    if(!selection)throw Error('Escolhe ficheiros ou uma pasta.')
    requireOnline().publish(selection)
    selection=null
  },
  unshare:id=>server?.unshare(id),
  download:ref=>requireOnline().download(ref),
  async choose(folder){
    const res=await dialog.showOpenDialog(win,{properties:folder?['openDirectory']:['openFile','multiSelections']})
    if(res.canceled)return
    selection=await transfer.collect(res.filePaths)
    return {name:selection.list[0].name,count:selection.list.length,total:selection.total}
  },
  torrent,
  stop(id){const j=jobs.find(x=>x.id===id);if(!stops.has(id))return;stops.get(id)();stops.delete(id);j.state='Cancelado'},
  async folder(id){
    if(id){
      const job=jobs.find(j=>j.id===id)
      if(!job?.location)throw Error('Destino indisponível.')
      await fs.access(job.location)
      shell.showItemInFolder(job.location)
      return
    }
    const error=await shell.openPath(lastFolder||app.getPath('downloads'))
    if(error)throw Error(error)
  },
  consoleState,
  restartAsAdmin(){
    if(elevated)throw Error('A Pearl já está a correr como administrador.')
    relaunchAsAdmin()
    return {restarting:true}
  },
  async consoleOpen(){
    if(consoleNet?.state().host)return {hosting:true}
    if(!server||ip()!==local)throw Error('Liga-te à rede Radmin primeiro.')
    if(!elevated){
      const choice=await dialog.showMessageBox(win,{type:'question',title:'Consola',message:'A consola precisa de administrador',
        detail:'Para outros utilizadores poderem entrar, a Pearl tem de ser reiniciada como administrador. Continuar?',
        buttons:['Reiniciar como administrador','Cancelar'],defaultId:0,cancelId:1})
      if(choice.response!==0)return {cancelled:true}
      relaunchAsAdmin(['--sherex-console-auto'])
      return {restarting:true}
    }
    await openConsoleHost()
    return {hosting:true}
  },
  consoleClose(){
    cancelApprovals()
    consoleNet?.closeHost()
    return consoleState()
  },
  consoleApprove(payload){
    if(!payload||typeof payload.id!=='string')throw Error('Pedido inválido.')
    return settleApproval(payload.id,payload.allow===true)
  },
  consoleJoin(ref){
    if(!consoleNet)throw Error(consoleWarning||'A consola não está disponível.')
    return consoleNet.join(ref)
  },
  consoleLeave:()=>consoleNet?.leave(),
  consoleExec(args){
    if(!consoleNet)throw Error(consoleWarning||'A consola não está disponível.')
    return consoleNet.exec(args?.shell,args?.command)
  },
  consoleCancel:()=>consoleNet?.cancel(),
  jobs:()=>({jobs,online:!!server&&ip()===local,shares:server?.view()})
}
if(!app.isPackaged&&process.argv.includes('--preview'))app.setPath('userData',path.resolve('.local/profile'))
if(!app.requestSingleInstanceLock())app.quit()
else app.whenReady().then(async()=>{
  minimizeToTray=readMinimizePreference(await fs.readFile(trayPreference(),'utf8').catch(()=>''))
  for(const [name,fn] of Object.entries(actions))ipcMain.handle(name,async(e,arg)=>{
    if(e.senderFrame!==win.webContents.mainFrame)throw Error('Origem inválida')
    return fn(arg)
  })
  win=new BrowserWindow({show:false,icon:path.join(__dirname,"ui","pearl.ico"),width:1120,height:760,minWidth:840,minHeight:620,autoHideMenuBar:true,backgroundColor:'#101010',
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  app.on('second-instance',(_,argv)=>{
    if(!argv.some(v=>v.startsWith('--sherex-startup=')))bringForward()
  })
  const initialMode=launchMode(process.argv)
  bindMinimize(win,initialMode,()=>minimizeToTray,makeTray)
  win.once('ready-to-show',()=>display(win,initialMode,makeTray))
  win.removeMenu()
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.on('close',e=>{checking?.abort();attempt?.cancel();if(creating){e.preventDefault();dialog.showErrorBox('Sherex Pearl','Aguarda que o Radmin termine a criação.')}})
  win.on('closed',()=>cancelApprovals())
  win.loadFile(path.join(__dirname,'ui','index.html'))
  if(!app.isPackaged&&process.argv.includes('--preview'))require('./test/preview.cjs')(win,app)
})
app.on('window-all-closed',()=>{disconnect();client?.destroy();app.quit()})


app.on('will-quit',()=>{tray?.destroy();cancelApprovals();consoleNet?.close()})
