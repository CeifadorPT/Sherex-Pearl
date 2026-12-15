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
  check:'M4 12l5 5L20 6',
  terminal:'M4 17l6-6-6-6M12 19h8',
  console:'M4 17l6-6-6-6M12 19h8'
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
let consoleState={},term=null,pendingJoin=null,approvals=[],approvalShown=''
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
    if(api.consoleState){
      try{const st=await api.consoleState();if(st?.host)show('console')}catch{}
    }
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
function setHTML(sel,html){const el=$(sel);if(el&&el.innerHTML!==html)el.innerHTML=html}
function makeTerm(session,hostUser,hostName){
  return {key:session.ref,session,hostUser:hostUser||session.user||'',hostName:hostName||session.hostName||'',
    shell:localStorage.consoleShell==='cmd'?'cmd':'powershell',chunks:[],size:0,running:false,runningId:null,
    history:[],hist:-1,draft:''}
}
function syncConsole(){
  if(!consoleState)return
  const c=consoleState.client
  if(c?.status==='joined'&&c.session){
    if(!term||term.key!==c.session.ref)term=makeTerm(c.session,c.remote?.user,c.remote?.hostName)
    term.running=!!c.running
    term.runningId=c.running||null
  }else if(term){term=null}
  pendingJoin=c?.status==='pending'?c.session:null
}
function consolePanel(a){
  a.innerHTML+='<p>Gere o acesso a este computador e consulta as sessões na rede.</p>'+
    '<div id="consoleNotice"></div><div class="panel" id="consoleHost"></div>'+
    '<h2>Sessões na rede <span id="sessionCount"></span></h2><div id="consoleSessions"></div><div id="consoleClient"></div>'
  renderConsole()
}
function renderConsole(){
  if(tab!=='console'||!$('#consoleHost'))return
  const st=consoleState||{}
  let notice=''
  if(st.autoError)notice=st.autoError
  else if(st.warning)notice=st.warning
  else if(!st.online)notice='Liga-te à rede Radmin para abrir ou entrar numa sessão de consola.'
  setHTML('#consoleNotice',notice?'<p class="bad">'+esc(notice)+'</p>':'')
  let host='<div class="consoleIdentity">'+icon('terminal')+'<div><strong>'+esc(st.hostName||'Este computador')+'</strong><small>'+esc(st.user||'Utilizador local')+'</small></div><span class="hostStatus'+(st.host?' live':'')+'">'+(st.host?'Sessão aberta':'Sessão fechada')+'</span></div>'
  if(st.host){
    const clients=st.host.clients||[]

    host+=clients.length?'<div class="item"><div><strong>Ligados</strong><small>'+clients.map(c=>esc(c.user)+' · '+esc(c.hostName)+' · '+esc(c.ip)).join('<br>')+'</small></div></div>':'<p class="empty">Ainda ninguém entrou. Os outros utilizadores veem a sessão na lista.</p>'
    host+='<div class="actions">'+btn('console-close','Fechar sessão')+'</div>'
  }else{
    host+='<strong>A minha sessão</strong><small>Quem tiver acesso pode executar comandos como administrador e alterar ou apagar ficheiros.</small>'

    host+='<div class="actions">'+btn('console-open','Abrir sessão','terminal','primary',!st.online)+
      (st.elevated?'':btn('console-restart-admin','Reiniciar como administrador','arrow'))+'</div>'
    if(!st.elevated)host+='<small>Ao abrir, o Windows pede autorização para reiniciar a Pearl como administrador.</small>'
  }
  setHTML('#consoleHost',host)
  let sessions=''
  const list=st.sessions||[]
  setHTML('#sessionCount',String(list.length))
  const busy=!!term||st.client?.status==='pending'
  if(!st.online)sessions='<p class="empty">A rede está desligada.</p>'
  else if(!list.length)sessions='<p class="empty">Nenhuma sessão aberta.</p>'
  else sessions=list.map(s=>'<div class="row item"><div><strong>'+esc(s.user)+'</strong><small>'+esc(s.hostName)+' · '+esc(s.host)+'</small></div>'+
    (busy?'<small>'+(term?'Ligado':'A aguardar…')+'</small>':btn('join-'+s.ref,'Entrar','terminal'))+'</div>').join('')
  setHTML('#consoleSessions',sessions)
  renderClient()
}
function terminalHTML(t){
  const s=t.session||{}
  const radio=(value,label)=>'<label><input type="radio" name="shell" value="'+value+'"'+(t.shell===value?' checked':'')+'>'+label+'</label>'
  return '<div class="terminal" id="termBox" data-key="'+esc(t.key)+'">'+
    '<div class="terminalHead"><div><strong>Consola remota</strong><small>'+esc(t.hostUser||s.user||'')+' · '+esc(t.hostName||s.hostName||'')+' · '+esc(s.host||'')+'</small></div>'+btn('console-leave','Sair da sessão')+'</div>'+
    '<div class="termToolbar"><div class="radioRow">'+radio('powershell','PowerShell')+radio('cmd','CMD')+'</div><div class="actions"><button data-do="term-clear">Limpar</button></div></div>'+
    '<div class="termOutput" id="termOutput" tabindex="0" role="log" aria-live="polite"></div>'+
    '<div class="termInputRow"><span class="prompt" id="termPrompt">'+(t.shell==='cmd'?'C:\\>':'PS>')+'</span><input id="termInput" placeholder="Escreve um comando e carrega em Enter" autocomplete="off" spellcheck="false" aria-label="Comando"><button data-do="term-run" id="termRun">Executar</button><button data-do="term-stop" id="termStop">Parar</button></div>'+
  '</div>'
}
function renderClient(){
  const box=$('#consoleClient')
  if(!box)return
  if(term){
    if($('#termBox')&&$('#termBox').dataset.key===term.key){updateTermControls();return}
    box.innerHTML=terminalHTML(term)
    paintOutput(term)
    updateTermControls()
    const input=$('#termInput')
    if(typeof input?.focus==='function')input.focus()
    return
  }
  const c=consoleState.client
  if(c?.status==='pending'){
    const s=c.session||{}
    setHTML('#consoleClient','<div class="panel"><strong>A aguardar aprovação</strong><small>'+esc(s.user||'')+' ('+esc(s.hostName||'')+') tem de permitir a entrada. A notificação aparece no computador dessa pessoa.</small><div class="actions">'+btn('console-leave','Cancelar')+'</div></div>')
    return
  }
  if(box.innerHTML!=='')box.innerHTML=''
}
function updateTermControls(){
  if(!term||tab!=='console')return
  const run=$('#termRun'),stop=$('#termStop'),prompt=$('#termPrompt')
  if(run)run.disabled=!!term.running
  if(stop)stop.disabled=!term.running
  if(prompt)prompt.textContent=term.shell==='cmd'?'C:\\>':'PS>'
}
const cleanOutput=s=>s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g,'').replace(/\r\n?/g,'\n')
function appendChunk(out,chunk){
  const span=document.createElement('span')
  span.className='term-'+chunk.kind
  span.textContent=chunk.text
  out.appendChild(span)
}
function paintOutput(t){
  const out=$('#termOutput')
  if(!out)return
  out.innerHTML=''
  for(const chunk of t.chunks)appendChunk(out,chunk)
  out.scrollTop=out.scrollHeight
}
function addChunk(t,kind,text){
  if(!text)return
  text=cleanOutput(text)
  if(!text)return
  t.chunks.push({kind,text})
  t.size+=text.length
  while(t.size>400000&&t.chunks.length>1){
    const old=t.chunks.shift()
    t.size-=old.text.length
    const out=$('#termOutput')
    if(out&&out.firstChild)out.removeChild(out.firstChild)
  }
  const out=$('#termOutput')
  if(out){
    appendChunk(out,{kind,text})
    out.scrollTop=out.scrollHeight
  }
}
async function runCommand(){
  if(!term||term.running)return
  const input=$('#termInput')
  if(!input)return
  const command=input.value
  if(!command.trim())return
  term.history.push(command)
  term.hist=-1
  term.draft=''
  addChunk(term,'cmd','\n'+(term.shell==='cmd'?'C:\\> ':'PS> ')+command+'\n')
  input.value=''
  term.running=true
  updateTermControls()
  try{
    const res=await api.consoleExec({shell:term.shell,command})
    if(term&&res?.id)term.runningId=res.id
  }catch(err){
    if(term){
      term.running=false
      term.runningId=null
      addChunk(term,'err',message(err)+'\n')
      updateTermControls()
    }
  }
}
function showApproval(){
  const box=$('#approval')
  if(!box)return
  const req=approvals[0]
  if(!req){box.className='';box.innerHTML='';approvalShown='';return}
  if(approvalShown===req.id)return
  approvalShown=req.id
  box.innerHTML='<div class="approvalCard" role="alertdialog" aria-labelledby="approvalTitle"><div><div class="approvalTitle" id="approvalTitle"><strong>'+esc(req.user)+'</strong> pode aceder ao seu computador via linha de comandos?</div><small>'+esc(req.hostName||'Computador desconhecido')+' · '+esc(req.ip||'')+'</small><small class="bad">Identidade não verificada. O acesso permite alterar ou apagar ficheiros como administrador.</small></div><div class="actions">'+btn('console-deny-'+req.id,'Recusar')+btn('console-allow-'+req.id,'Permitir','check','primary')+'</div></div>'
  box.className='show'
}
function removeApproval(id){
  approvals=approvals.filter(x=>x.id!==id)
  if(approvalShown===id)approvalShown=''
  showApproval()
}
function handleConsoleEvent(event){
  if(!event||typeof event!=='object')return
  if(event.type==='request'){
    if(!approvals.some(x=>x.id===event.request?.id))approvals.push(event.request)
    showApproval()
  }else if(event.type==='request-cancelled'){
    removeApproval(event.id)
  }else if(event.type==='join-pending'){
    pendingJoin=event.session||null
    if(event.session)consoleState.client={status:'pending',session:event.session}
    if(tab==='console')renderConsole()
  }else if(event.type==='joined'){
    pendingJoin=null
    if(!term||term.key!==event.session?.ref)term=makeTerm(event.session||{},event.user,event.hostName)
    consoleState.client={status:'joined',session:event.session,running:null,remote:{user:event.user,hostName:event.hostName}}
    if(tab==='console')renderConsole()
    else toast('Sessão de consola aberta com '+event.user+'.')
  }else if(event.type==='denied'){
    pendingJoin=null
    consoleState.client=null
    if(tab==='console')renderConsole()
    toast(event.reason||'O anfitrião recusou o pedido.')
  }else if(event.type==='left'){
    const had=!!term
    const wasPending=consoleState.client?.status==='pending'
    term=null
    pendingJoin=null
    consoleState.client=null
    if(tab==='console')renderConsole()
    if(event.reason&&((event.approved&&had)||(!event.approved&&wasPending)))toast(event.reason)
  }else if(event.type==='output'){
    if(term)addChunk(term,event.stream==='stderr'?'err':'out',event.data)
  }else if(event.type==='exit'){
    if(term){
      term.running=false
      term.runningId=null
      if(event.cancelled)addChunk(term,'info','[comando cancelado]\n')
      else if(event.code)addChunk(term,'info','[código '+event.code+']\n')
      updateTermControls()
    }
  }else if(event.type==='error'){
    if(term){
      term.running=false
      term.runningId=null
      addChunk(term,'err','[erro] '+event.error+'\n')
      updateTermControls()
    }
  }else if(event.type==='auto-error'){
    toast(event.message||'Não foi possível abrir a sessão de consola.')
  }else if(event.type==='client-connected'||event.type==='client-disconnected'){
    poll().catch(()=>{})
  }
}
api.onConsole?.(handleConsoleEvent)
const tabs={send:'Transferências',down:'Torrents',console:'Consola',net:'Rede',settings:'Definições'}
function show(next){
  stopLoading()
  tab=next
  $('main').innerHTML='<div class="shell"><nav>'+Object.entries(tabs).map(([k,v])=>btn('tab-'+k,v,k,k===next?'active':'')).join('')+btn('folder','Descargas','folder')+'</nav><article></article></div>'
  const a=$('article')
  a.innerHTML='<h1>'+tabs[next]+'</h1>'
  if(next==='settings'){settingsPanel(a);return}
  if(next==='console'){consolePanel(a);return}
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
  if(e.target.name==='shell'&&term){
    term.shell=e.target.value==='cmd'?'cmd':'powershell'
    localStorage.consoleShell=term.shell
    updateTermControls()
    return
  }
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
  if(tab==='console'){renderConsole();return}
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
  const [data,cstate]=await Promise.all([api.jobs(),api.consoleState?api.consoleState().catch(()=>null):null])
  jobs=data.jobs;online=data.online;shares=data.shares||{}
  if(cstate){consoleState=cstate;syncConsole()}
  render()
}
document.addEventListener('input',e=>{
  if(e.target.id==='magnet')magnet=e.target.value
})
document.addEventListener('keydown',e=>{
  if(e.target?.id!=='termInput'||!term)return
  if(e.key==='Enter'){e.preventDefault();runCommand();return}
  if(e.key==='ArrowUp'&&term.history.length){
    if(term.hist===-1){term.draft=e.target.value;term.hist=term.history.length-1}
    else if(term.hist>0)term.hist--
    e.target.value=term.history[term.hist]||''
    e.preventDefault()
  }else if(e.key==='ArrowDown'&&term.hist!==-1){
    if(term.hist<term.history.length-1){term.hist++;e.target.value=term.history[term.hist]||''}
    else{term.hist=-1;e.target.value=term.draft||''}
    e.preventDefault()
  }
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
    if(action.startsWith('console-allow-')){
      const id=action.slice('console-allow-'.length)
      await api.consoleApprove({id,allow:true})
      removeApproval(id)
      return
    }
    if(action.startsWith('console-deny-')){
      const id=action.slice('console-deny-'.length)
      await api.consoleApprove({id,allow:false})
      removeApproval(id)
      return
    }
    if(action.startsWith('join-')){
      const res=await api.consoleJoin(action.slice(5))
      pendingJoin=res?.session||null
      if(res?.session)consoleState.client={status:'pending',session:res.session}
      if(tab==='console')renderConsole()
      return
    }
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
      case 'disconnect':await api.disconnect();active=null;delete localStorage.network;shares={};chosen=null;term=null;pendingJoin=null;consoleState={};approvals=[];showApproval();setup();break
      case 'torrent':show('down');break
      case 'files':case 'dir':chosen=await api.choose(action==='dir')||chosen;if(tab==='send'&&active)selection();break
      case 'publish':await api.publish();chosen=null;if(tab==='send'&&active)selection();await poll();break
      case 'folder':await api.folder();break
      case 'add':case 'open':
        if(await api.torrent(action==='add'?magnet.trim():null)){magnet='';if($('#magnet'))$('#magnet').value='';await poll()}
        break
      case 'console-open':{
        const res=await api.consoleOpen()
        if(res?.restarting)toast('A reiniciar a Pearl como administrador…')
        else if(res?.cancelled)toast('É preciso administrador para abrir uma sessão.')
        else await poll()
        break
      }
      case 'console-restart-admin':
        await api.restartAsAdmin()
        toast('A reiniciar a Pearl como administrador…')
        break
      case 'console-close':await api.consoleClose();await poll();break
      case 'console-leave':
        term=null;pendingJoin=null;consoleState.client=null
        await api.consoleLeave()
        if(tab==='console')renderConsole()
        await poll().catch(()=>{})
        break
      case 'term-run':await runCommand();break
      case 'term-stop':await api.consoleCancel();break
      case 'term-clear':
        if(term){term.chunks=[];term.size=0;const out=$('#termOutput');if(out)out.innerHTML=''}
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
