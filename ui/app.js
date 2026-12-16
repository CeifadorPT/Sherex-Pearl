const $=s=>document.querySelector(s),api=window.pearl
const paths={
  settings:'M3 6h6m4 0h8M3 18h10m4 0h4M3 12h2m4 0h12M13 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  broadcast:'M9 8a5 5 0 0 0 0 8m6-8a5 5 0 0 1 0 8M6 4a10 10 0 0 0 0 16M18 4a10 10 0 0 1 0 16M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  moon:'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z',
  send:'M3 8h17l-5-5M21 16H4l5 5',
  down:'M12 3v13m-5-5 5 5 5-5M3 16v4h18v-4',
  net:'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0m14 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0M10 8l-4 7m8-7 4 7M8 18h8',
  folder:'M2 6q0-2 2-2h5l2 3h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20',
  file:'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h6',
  plus:'M4 12h16M12 4v16',arrow:'M3 12h17m-7-7 7 7-7 7',
  check:'M4 12l5 5L20 6'
}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(id,label,pic='',cls='',disabled=false)=>'<button data-do="'+id+'" class="'+cls+'"'+(disabled?' disabled':'')+'>'+(pic?icon(pic):'')+label+'</button>'
const art='<svg class="loader" viewBox="0 0 64 64" aria-hidden="true"><circle class="track" cx="32" cy="32" r="26"/><circle class="trail" cx="32" cy="32" r="26" pathLength="100"/><circle class="inner" cx="32" cy="32" r="18" pathLength="100"/></svg>'
let loading=false,phaseTimer,lastPhase=0
function phase(text,immediate=false){
  if(!loading)return
  clearTimeout(phaseTimer)
  const paint=()=>{
    if(!loading)return
    const label=$('#phase')
    if(label.textContent!==text)label.textContent=text
    lastPhase=Date.now()
  }
  const remaining=620-(Date.now()-lastPhase)
  if(immediate||remaining<=0)paint()
  else phaseTimer=setTimeout(paint,remaining)
}
function loadScreen(text,action=''){
  if(!loading){
    tab=''
    $('main').innerHTML='<section class="setup busy">'+art+'<h1>Sherex Pearl</h1><p role="status" id="phase">'+esc(text)+'</p><div class="stack">'+btn('cancel-auto','Cancelar','','link')+'</div></section>'
    loading=true
    lastPhase=Date.now()
  }else phase(text)
  const button=$('.busy button')
  button.disabled=!action
  button.setAttribute('data-do',action)
}
function stopLoading(){
  loading=false
  clearTimeout(phaseTimer)
}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let active,credentials,tab='',chosen,shares={},magnet='',jobs=[],timer,online=false
function theme(dark){
  document.documentElement.classList.toggle('dark',dark)
  $('#theme').innerHTML=icon(dark?'sun':'moon')
  localStorage.theme=dark?'dark':'light'
}
theme(localStorage.theme?localStorage.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches)
$('#theme').onclick=()=>theme(localStorage.theme!=='dark')
function toast(msg){
  clearTimeout(timer);$('#toast').textContent=msg;$('#toast').className='show'
  timer=setTimeout(()=>$('#toast').className='',4500)
}
const message=e=>e.message.split('Error: ').pop()
function screen(title,description='',controls=''){
  stopLoading()
  tab=''
  $('main').innerHTML='<section class="setup"><h1>'+title+'</h1><p>'+esc(description)+'</p><div class="stack">'+controls+'</div></section>'
}
function setup(names=[],hint=''){
  screen(names.length?'Escolhe a tua rede':'Configura a tua rede',hint||'Liga-te pelo Radmin VPN para partilhar ficheiros e pastas com outras pessoas.',
    (names.length?'<select aria-label="Rede" id="network">'+names.map(n=>'<option>'+esc(n)+'</option>').join('')+'</select>'+btn('connect','Ligar à rede','arrow','primary'):'')+
    btn('create','Criar uma rede','plus',names.length?'':'primary')+btn('join','Entrar numa rede','net')+
    btn('refresh','Já tenho uma rede · Verificar','','link')+btn('torrent','Continuar só com torrents','','link')+btn('tab-settings','Definições','settings','link'))
}
function busy(text){loadScreen(text)}
function details(){
  return '<div class="info"><small>Rede</small><b>'+esc(credentials.name)+'</b></div><div class="info"><small>Palavra-passe</small><b>'+esc(credentials.password)+'</b></div>'
}
async function connect(name){
  busy('A verificar a rede e a preparar a receção de ficheiros.')
  active=await api.connect(name);online=true;localStorage.network=name
  screen('Ligação estabelecida',credentials?.name===name?'Guarda estes dados para convidares outras pessoas. A palavra-passe só aparece neste ecrã.':'Já podes partilhar ficheiros em '+name+'.',
    (credentials?.name===name?details():'')+btn('continue','Continuar','check','primary'))
}
api.onPhase?.(text=>{
  if(manualBusy){updateLabel=text;paintUpdate()}
  else phase(text)
})
async function autoConnect(){
  loadScreen('A ligar à PearlSociety…','cancel-auto')
  try{
    active=await api.auto()
    online=true
    phase('Ligação à PearlSociety estabelecida.',true)
    $('.busy button').disabled=true
    await wait(850)
    show('send')
  }catch(err){
    screen('Ligação à PearlSociety',message(err),
      btn('retry','Tentar novamente','arrow','primary')+btn('setup','Outras opções de rede','net')+
      btn('torrent','Continuar só com torrents','','link')+btn('tab-settings','Definições','settings','link'))
  }
}
async function refresh(){
  busy('A procurar as tuas redes no Radmin VPN.')
  const {names}=await api.status(true)
  setup(names,!names.length?'Ainda não encontrei redes. Confirma que o Radmin está ligado e que a janela está aberta.':'')
}
const tabs={send:'Transferências',chat:'Mensagens',down:'Torrents',net:'Rede',settings:'Definições'}
const mounts={}
window.__pearlHost={tabs,mounts,icons:paths,show,toast,currentTab:()=>tab}
function show(next){
  stopLoading()
  tab=next
  $('main').innerHTML='<div class="shell"><nav>'+Object.entries(tabs).map(([k,v])=>btn('tab-'+k,v,k,k===next?'active':'')).join('')+btn('folder','Descargas','folder')+'</nav><article></article></div>'
  const a=$('article')
  a.innerHTML='<h1>'+tabs[next]+'</h1>'
  if(next==='settings'){settingsPanel(a);return}
  if(mounts[next]){mounts[next](a);return}
  if(next==='down'){
    a.innerHTML+='<p>Os torrents usam a Internet e partilham dados com outros pares durante a descarga.</p><div class="panel"><label for="magnet">Link magnet</label><div class="actions"><input id="magnet" placeholder="magnet:?xt=urn:btih:…" value="'+esc(magnet)+'">'+btn('add','Descarregar','down','primary')+btn('open','Abrir .torrent','file')+'</div></div><h2>Descargas desta sessão</h2>'
  }else if(!active){
    a.innerHTML+='<p>Liga uma rede Radmin para enviar e receber ficheiros.</p><div class="actions">'+btn('setup','Configurar rede','net','primary')+'</div>'
  }else{
    a.innerHTML+='<div class="row networkLine"><strong>'+esc(active.name)+'</strong><small id="ip"></small></div>'
    if(next==='net'){
      a.innerHTML+='<h2>Partilhas na rede</h2><p>Qualquer pessoa com acesso à rede pode descarregar o que partilhares. Verifica a origem antes de abrir um ficheiro.</p><h2>Trocar de rede</h2><p>Desligar termina as partilhas e interrompe as transferências da VPN. Os torrents continuam ativos.</p><div class="actions">'+btn('disconnect','Desligar a Pearl')+'</div>'
    }else{
      a.innerHTML+='<div class="panel sharePanel"><strong>Partilhar com a rede</strong><small>Todos na rede podem descarregar a seleção até parares a partilha.</small><div class="actions">'+btn('files','Ficheiros','file')+btn('dir','Pasta','folder')+btn('publish','Partilhar','broadcast','primary')+'</div><p id="chosen"></p><div id="shared"></div></div><h2>Disponível na rede</h2><div id="available"></div>'
      selection()
    }
  }
  if(next==='send')a.innerHTML+='<h2>Atividade desta sessão</h2>'
  if(next!=='net')a.innerHTML+='<div id="jobs"></div>'
  render()
}
function selection(){
  $('#chosen').textContent=chosen?chosen.name+' · '+chosen.count+' entradas · '+size(chosen.total):''
  $('[data-do=publish]').disabled=!chosen||!online
}
function size(n){
  let i=0
  while(n>=1024&&i<4){i++;n/=1024}
  return n.toLocaleString('pt-PT',{maximumFractionDigits:1})+' '+['B','KB','MB','GB','TB'][i]
}
function renderShares(){
  if(!$('#available'))return
  const {shared=[],offers=[],downloading=[],warning}=shares
  const row=(item,action)=>'<div class="row item"><div><strong>'+esc(item.name)+'</strong><small>'+(item.host?esc(item.host)+' · ':'')+item.count+(item.count===1?' entrada':' entradas')+' · '+size(item.total)+'</small></div>'+action+'</div>'
  const published=shared.map(x=>row(x,btn('unshare-'+x.id,'Parar partilha'))).join('')
  const found=offers.map(x=>row(x,downloading.includes(x.ref)?'<small>A descarregar…</small>':btn('get-'+x.ref,'Descarregar','down'))).join('')
  const html=(warning?'<p class="bad">'+esc(warning)+'</p>':'')+(online&&found?found:'<p class="empty">'+(online?'Sem partilhas de momento.':'A rede está desligada.')+'</p>')
  if($('#shared').innerHTML!==published)$('#shared').innerHTML=published
  if($('#available').innerHTML!==html)$('#available').innerHTML=html
}
let updateLabel='',manualBusy=false,readyVersion='',saving=false
function paintUpdate(){
  if(tab!=='settings'||!$('#updateInfo'))return
  $('#updateInfo').textContent=updateLabel
  const button=$('#updateAction')
  button.disabled=manualBusy
  button.textContent=manualBusy?'A verificar…':readyVersion?'Reiniciar agora':'Procurar atualizações'
}
async function settingsPanel(a){
  a.innerHTML+='<h2>Arranque</h2><div class="panel preferences"><div class="row"><label for="autostart">Iniciar com o Windows</label><input id="autostart" type="checkbox" role="switch" disabled></div><div class="row"><label for="startupMode">Abrir como</label><select id="startupMode" disabled><option value="normal">Janela completa</option><option value="minimized">Minimizado</option><option value="tray">No tabuleiro do sistema</option></select></div><small id="startupHint" role="status">A ler as definições…</small><button id="windowsStartup" data-do="windows-startup" hidden>Abrir definições do Windows</button><div class="row"><label for="trayToggle">Usar o botão «–» para enviar para o tabuleiro</label><input id="trayToggle" type="checkbox" role="switch" disabled></div><small>Por defeito, «–» minimiza para a barra de tarefas. O botão Tabuleiro oculta a janela junto ao relógio.</small></div><h2>Atualizações</h2><div class="panel preferences"><div class="row"><div><strong id="version">Sherex Pearl</strong><small id="updateInfo" role="status"></small></div><button class="primary" data-do="manual-update" id="updateAction" disabled>Procurar atualizações</button></div></div>'
  try{
    const data=await api.settings()
    if(tab!=='settings')return
    $('#version').textContent='Sherex Pearl '+data.version
    readyVersion=data.prepared||readyVersion
    if(readyVersion)updateLabel='Versão '+readyVersion+' pronta. Reinicia quando quiseres.'
    if(!updateLabel)updateLabel='Verificação automática ao abrir.'
    paintUpdate()
    $('#trayToggle').checked=data.minimizeToTray===true
    $('#trayToggle').disabled=false
    fillStartup(data.startup)
  }catch(err){if(tab==='settings')$('#startupHint').textContent=message(err)}
}
function fillStartup(data){
  if(tab!=='settings')return
  const toggle=$('#autostart'),menu=$('#startupMode')
  toggle.checked=data.enabled
  toggle.disabled=!data.available
  menu.value=data.enabled||data.blocked?data.mode:localStorage.launchPreference||data.mode
  menu.disabled=!data.available||!data.enabled
  $('#windowsStartup').hidden=!data.blocked
  $('#startupHint').textContent=data.blocked?'O Windows desativou o arranque da Pearl. Ativa a aplicação nas definições de arranque.':!data.available?'Disponível na versão instalada.':!data.enabled?'A Pearl só abre quando a iniciares.':menu.value==='tray'?'Clica no ícone da Pearl junto ao relógio para abrir a janela.':'Esta opção aplica-se ao iniciar sessão no Windows.'
}
document.addEventListener('change',async e=>{
  if(e.target.id==='trayToggle'){
    const control=e.target
    control.disabled=true
    try{control.checked=await api.saveTray(control.checked)}
    catch(err){control.checked=!control.checked;toast(message(err))}
    finally{control.disabled=false}
    return
  }
  if(saving||!['autostart','startupMode'].includes(e.target.id))return
  const toggle=$('#autostart'),menu=$('#startupMode')
  const value={enabled:toggle.checked,mode:menu.value}
  saving=true
  toggle.disabled=menu.disabled=true
  try{
    const data=await api.saveStartup(value)
    localStorage.launchPreference=value.mode
    fillStartup(data)
  }catch(err){
    toast(message(err))
    if(tab==='settings'){
      try{fillStartup((await api.settings()).startup)}catch{toggle.disabled=false}
      if(tab==='settings')$('#windowsStartup').hidden=false
    }
  }finally{saving=false}
})
async function manualUpdate(){
  if(readyVersion)return api.restartUpdate()
  manualBusy=true
  updateLabel='A procurar atualizações no GitHub…'
  paintUpdate()
  try{
    readyVersion=await api.manualUpdate()
    updateLabel=readyVersion?'Versão '+readyVersion+' pronta. Reinicia quando quiseres.':'Tens a versão mais recente.'
  }catch(err){updateLabel=message(err)}
  finally{manualBusy=false;paintUpdate()}
}
function render(){
  if(tab==='settings')return
  if(tab==='send'&&active){renderShares();selection()}
  if(active&&$('#ip')){
    $('#ip').textContent=online?'Radmin VPN · '+active.ip:'Adaptador indisponível'
    $('#ip').className=online?'good':'bad'
  }
  if(!$('#jobs'))return
  const list=jobs.filter(j=>(j.type==='Torrent')===(tab==='down'))
  const html=list.map(j=>{
    const running=!['Concluído','Erro','Cancelado'].includes(j.state)
    return '<div class="item row"><div><strong>'+esc(j.name)+'</strong><small>'+j.type+(j.peer?' · '+esc(j.peer):'')+' · '+size(j.bytes)+' de '+size(j.total)+(running&&j.speed?' · '+size(j.speed)+'/s':'')+'</small>'+
      (running?'<progress max="'+(j.total||1)+'" value="'+j.bytes+'"></progress>':'')+'<p class="'+(j.error?'bad':'')+'">'+esc(j.error||j.state)+'</p></div>'+(running?btn('stop-'+j.id,'Cancelar'):j.location?btn('reveal-'+j.id,'Mostrar na pasta','folder'):'')+'</div>'
  }).join('')||'<p class="empty">'+(tab==='down'?'Ainda não adicionaste torrents.':'Os envios e as receções aparecem aqui.')+'</p>'
  if($('#jobs').innerHTML!==html)$('#jobs').innerHTML=html
}
async function poll(){
  const data=await api.jobs()
  jobs=data.jobs;online=data.online;shares=data.shares||{}
  render()
}
document.addEventListener('input',e=>{
  if(e.target.id==='magnet')magnet=e.target.value
})
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-do]')
  if(!b)return
  const action=b.dataset.do
  b.disabled=true
  try{
    if(action.startsWith('tab-'))return show(action.slice(4))
    if(action.startsWith('reveal-'))return await api.folder(action.slice(7))
    if(action.startsWith('stop-'))return await api.stop(action.slice(5))
    if(action.startsWith('unshare-')){await api.unshare(action.slice(8));return await poll()}
    if(action.startsWith('get-')){await api.download(action.slice(4));return await poll()}
    switch(action){
      case 'tray':await api.hideToTray();break
      case 'windows-startup':
        await api.startupOptions()
        window.addEventListener('focus',async()=>{
          if(tab!=='settings'||saving)return
          try{fillStartup((await api.settings()).startup)}catch(err){toast(message(err))}
        },{once:true})
        break
      case 'manual-update':await manualUpdate();break
      case 'skip-update':await api.skipUpdate();break
      case 'cancel-auto':await api.cancelAuto();break
      case 'retry':await autoConnect();break
      case 'create':
        busy('A criar uma rede no Radmin VPN. Pode demorar alguns segundos.')
        credentials=await api.create()
        await connect(credentials.name);break
      case 'join':
        busy('A abrir o formulário de entrada do Radmin VPN.')
        await api.join()
        screen('Conclui a entrada no Radmin','Introduz o nome e a palavra-passe na janela do Radmin. Depois, volta aqui.',btn('refresh','Verificar ligação','arrow','primary')+btn('setup','Voltar','','link'))
        break
      case 'connect':await connect($('#network').value);break
      case 'continue':credentials=null;show('send');break
      case 'refresh':await refresh();break
      case 'setup':setup();break
      case 'disconnect':await api.disconnect();active=null;delete localStorage.network;shares={};chosen=null;setup();break
      case 'torrent':show('down');break
      case 'files':case 'dir':chosen=await api.choose(action==='dir')||chosen;if(tab==='send'&&active)selection();break
      case 'publish':await api.publish();chosen=null;if(tab==='send'&&active)selection();await poll();break
      case 'folder':await api.folder();break
      case 'add':case 'open':
        if(await api.torrent(action==='add'?magnet.trim():null)){magnet='';if($('#magnet'))$('#magnet').value='';await poll()}
        break
    }
  }catch(err){
    if(tab)toast(message(err))
    else if(credentials)screen('Rede criada','Guarda os dados. Ainda não foi possível iniciar a receção.',details()+btn('refresh','Voltar a verificar','','primary')+btn('setup','Voltar','','link'))
    else setup([],message(err))
  }finally{b.disabled=false;if(tab==='send'&&active)selection()}
})
loadScreen('A iniciar…','skip-update')
setInterval(()=>{if(tab&&tab!=='settings')poll().catch(()=>{})},700)
async function start(){
  if(api.update){
    loadScreen('A procurar atualizações…','skip-update')
    try{if(await api.update())return}catch{}
  }
  await autoConnect()
}
wait(700).then(start)
