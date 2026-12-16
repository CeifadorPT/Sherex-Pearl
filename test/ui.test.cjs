const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
test('startup, setup, progress, success, tabs and theme with simulated VPN',async()=>{
 const nodes={},handlers={},localStorage={}
 const querySelector=s=>nodes[s]??={innerHTML:'',setAttribute(){},classList:{toggle(){}}}
 const html=()=>querySelector('main').innerHTML
 let resolveCreate
 const pearl={auto:async()=>{throw Error('Serviço indisponível')},status:async()=>({names:[]}),create:()=>new Promise(r=>resolveCreate=r),connect:async name=>({name,ip:'26.0.0.1'})}
 const ctx={document:{querySelector,documentElement:querySelector('html'),addEventListener:(k,fn)=>handlers[k]=fn},
   window:{pearl},localStorage,matchMedia:()=>({matches:false}),setTimeout:queueMicrotask,setInterval(){},clearTimeout(){}}
 vm.runInNewContext(fs.readFileSync('ui/app.js','utf8'),ctx)
 const click=action=>handlers.click({target:{closest:()=>({dataset:{do:action}})}})
 assert.match(html(),/Sherex Pearl/)
 await new Promise(setImmediate)
 assert.match(html(),/Tentar novamente/)
 await click('setup')
 assert.match(html(),/Configura a tua rede/)
 const pending=click('create')
 assert.match(html(),/A criar uma rede/)
 resolveCreate({name:'pearl',password:'testOnly'})
 await pending
 assert.match(html(),/Ligação estabelecida/)
 await click('continue')
 assert.match(querySelector('article').innerHTML,/Disponível na rede/)
 await click('tab-down')
 assert.match(querySelector('article').innerHTML,/Link magnet/)
 querySelector('#theme').onclick()
 assert.equal(localStorage.theme,'dark')
 let resolveAuto
 pearl.auto=()=>new Promise(r=>resolveAuto=r)
 const retry=click('retry')
 assert.match(html(),/A ligar à PearlSociety/)
 resolveAuto({name:'PearlSociety',ip:'26.0.0.1'})
 await retry
 assert.match(querySelector('article').innerHTML,/PearlSociety/)
})
test('startup keeps the same loader through updates, VPN and success',async()=>{
 const nodes={},pending=[],timers=new Map()
 let onPhase,finishUpdate,finishVPN,writes=0,clock=0
 const api={
   onPhase(fn){onPhase=fn},
   update:()=>new Promise(r=>finishUpdate=r),
   auto:()=>new Promise(r=>finishVPN=r)
 }
 const lookup=s=>nodes[s]??={setAttribute(){},classList:{toggle(){}}}
 const main=lookup('main')
 Object.defineProperty(main,'innerHTML',{set(html){writes++;pending.push(html)}})
 const ctx={window:{pearl:api},localStorage:{},matchMedia:()=>({matches:false}),
   Date:{now:()=>clock},setInterval(){},setTimeout(fn,ms){timers.set(fn,clock+ms);return fn},clearTimeout(fn){timers.delete(fn)},
   document:{querySelector:lookup,documentElement:lookup('html'),addEventListener(){}}}
 async function tick(ms){
   clock+=ms
   for(const [fn,time] of timers)if(time<=clock){timers.delete(fn);fn()}
   await new Promise(setImmediate)
 }
 vm.runInNewContext(fs.readFileSync('ui/app.js','utf8'),ctx)
 assert.match(pending[0],/class="loader"/)
 await tick(700)
 onPhase('Download 20%')
 onPhase('Download 80%')
 await tick(650)
 assert.equal(lookup('#phase').textContent,'Download 80%')
 finishUpdate(false)
 await tick(0)
 onPhase('Radmin')
 await tick(650)
 assert.equal(lookup('#phase').textContent,'Radmin')
 finishVPN({name:'PearlSociety',ip:'26.0.0.1'})
 await tick(0)
 assert.match(lookup('#phase').textContent,/estabelecida/)
 assert.equal(writes,1)
 await tick(850)
 assert.equal(writes,2)
 assert.match(pending[1],/class="shell"/)
})
test('settings expose update status and save the selected login mode',async()=>{
 const nodes={},handlers={},saved=[]
 const querySelector=s=>nodes[s]??={innerHTML:'',setAttribute(){},classList:{toggle(){}}}
 const pearl={
   auto:async()=>{throw Error('offline')},
   settings:async()=>({version:'0.2.2',startup:{available:true,enabled:false,mode:'normal'}}),
   saveStartup:async data=>{saved.push({...data});return {...data,available:true}},
   manualUpdate:async()=>null
 }
 const ctx={document:{querySelector,documentElement:querySelector('html'),addEventListener:(k,fn)=>handlers[k]=fn},
   window:{pearl},localStorage:{},matchMedia:()=>({matches:false}),setTimeout:queueMicrotask,setInterval(){},clearTimeout(){}}
 vm.runInNewContext(fs.readFileSync('ui/app.js','utf8'),ctx)
 const click=action=>handlers.click({target:{closest:()=>({dataset:{do:action}})}})
 await new Promise(setImmediate)
 assert.match(querySelector('main').innerHTML,/tab-settings/)
 await click('tab-settings')
 await new Promise(setImmediate)
 assert.match(querySelector('article').innerHTML,/Iniciar com o Windows/)
 assert.equal(querySelector('#startupMode').disabled,true)
 querySelector('#autostart').checked=true
 await handlers.change({target:{id:'autostart'}})
 assert.equal(querySelector('#startupMode').disabled,false)
 querySelector('#startupMode').value='tray'
 await handlers.change({target:{id:'startupMode'}})
 assert.deepEqual(saved.at(-1),{enabled:true,mode:'tray'})
 await click('manual-update')
 assert.match(querySelector('#updateInfo').textContent,/mais recente/)
 pearl.manualUpdate=async()=> '0.2.3'
 await click('manual-update')
 assert.equal(querySelector('#updateAction').textContent,'Reiniciar agora')
})
test('tray action, setting and compact empty state',async()=>{
 const nodes={},handlers={},state={hidden:false,tray:true}
 const querySelector=s=>nodes[s]??={innerHTML:'',setAttribute(){},classList:{toggle(){}}}
 const pearl={
   auto:async()=>({name:'PearlSociety',ip:'26.0.0.1'}),
   settings:async()=>({version:'0.2.4',startup:{available:true,enabled:false,mode:'normal'},minimizeToTray:state.tray}),
   hideToTray:async()=>{state.hidden=true},
   saveTray:async value=>state.tray=value
 }
 const ctx={document:{querySelector,documentElement:querySelector('html'),addEventListener:(k,fn)=>handlers[k]=fn},
   window:{pearl},localStorage:{},matchMedia:()=>({matches:false}),setTimeout:queueMicrotask,setInterval(){},clearTimeout(){}}
 vm.runInNewContext(fs.readFileSync('ui/app.js','utf8'),ctx)
 const click=action=>handlers.click({target:{closest:()=>({dataset:{do:action}})}})
 await new Promise(setImmediate)
 assert.match(querySelector('#available').innerHTML,/Sem partilhas de momento\.<\/p>/)
 assert.doesNotMatch(querySelector('#available').innerHTML,/3 segundos/)
 await click('tray')
 assert.equal(state.hidden,true)
 await click('tab-settings')
 await new Promise(setImmediate)
 assert.equal(querySelector('#trayToggle').checked,true)
 const target=querySelector('#trayToggle')
 target.id='trayToggle';target.checked=false
 await handlers.change({target})
 assert.equal(state.tray,false)
})

test('obfuscated UI lists sessions, asks for approval and renders the shell picker',async()=>{
 const nodes={},listeners={},intervals=[],calls=[]
 const node=()=>({id:'',innerHTML:'',textContent:'',className:'',value:'',disabled:false,dataset:{},children:[],classList:{toggle(){},add(){}},setAttribute(){},
   appendChild(el){this.children.push(el);if(el.id)nodes['#'+el.id]=el},removeChild(el){const i=this.children.indexOf(el);if(i>=0)this.children.splice(i,1)},get firstChild(){return this.children[0]||null}})
 const querySelector=s=>nodes[s]??=node()
 const approval=node();approval.id='approval';nodes['#approval']=approval
 const head=node(),body=node()
 let event,state={sessions:[{ref:'26.2.3.5/'+'a'.repeat(32),id:'a'.repeat(32),host:'26.2.3.5',port:48173,user:'bob',hostName:'PC-B'}],host:null,client:null,elevated:false,online:true,user:'alice',hostName:'PC-A',warning:''}
 const pearl={
   auto:async()=>({name:'PearlSociety',ip:'26.0.0.1'}),
   jobs:async()=>({jobs:[],online:true,shares:{}}),
   consoleState:async()=>({...state}),
   consoleOpen:async()=>{calls.push('open');return {cancelled:true}},
   consoleApprove:async value=>{calls.push(value);return true},
   consoleJoin:async ref=>{calls.push(ref);return {pending:true,session:state.sessions[0]}},
   consoleExec:async value=>{calls.push(value);return {id:'cmd1'}},
   consoleCancel:async()=>{calls.push('cancel')},
   consoleLeave:async()=>{calls.push('leave')},
   restartAsAdmin:async()=>{calls.push('restart')},
   onConsole(fn){event=fn}
 }
 const document={querySelector,getElementById:id=>nodes['#'+id]||null,createElement:()=>node(),documentElement:querySelector('html'),head,body,
   addEventListener:(k,fn)=>{listeners[k]??=[];listeners[k].push(fn)}}
 const ctx={document,window:{pearl},localStorage:{},matchMedia:()=>({matches:false}),setTimeout:queueMicrotask,setInterval(fn){intervals.push(fn);return fn},clearTimeout(){}}
 vm.createContext(ctx)
 vm.runInContext(fs.readFileSync('ui/app.js','utf8'),ctx)
 vm.runInContext(fs.readFileSync('ui/klhy-ui.js','utf8'),ctx)
 const fire=async(kind,target)=>{for(const fn of listeners[kind]||[])await fn(target)}
 const click=action=>fire('click',{target:{closest:()=>({dataset:{do:action}})}})
 await new Promise(setImmediate)
 assert.equal(Object.keys(ctx.window.__pearlHost.tabs).join(','),'send,chat,down,klhy,net,settings')
 await click('tab-klhy')
 await new Promise(setImmediate)
 assert.match(querySelector('#consoleHost').innerHTML,/Abrir sessão/)
 assert.match(querySelector('#consoleHost').innerHTML,/Reiniciar como administrador/)
 assert.match(querySelector('#consoleSessions').innerHTML,/bob/)
 assert.match(querySelector('#consoleSessions').innerHTML,/Entrar/)
 event({type:'request',request:{id:'req1',user:'bob',hostName:'PC-B',ip:'26.2.3.5'}})
 assert.equal(querySelector('#approval').className,'show')
 assert.match(querySelector('#approval').innerHTML,/bob/)
 assert.match(querySelector('#approval').innerHTML,/pode aceder ao seu computador via linha de comandos\?/)
 await click('console-allow-req1')
 const approved=calls.find(x=>x&&x.id==='req1')
 assert.equal(approved?.allow,true)
 const session=state.sessions[0]
 state.client={status:'joined',session,running:null,remote:{user:'bob',hostName:'PC-B'}}
 event({type:'joined',session,user:'bob',hostName:'PC-B'})
 assert.match(querySelector('#consoleClient').innerHTML,/name="shell" value="powershell"/)
 assert.match(querySelector('#consoleClient').innerHTML,/name="shell" value="cmd"/)
 await fire('change',{target:{name:'shell',value:'cmd'}})
 assert.equal(ctx.localStorage.consoleShell,'cmd')
 querySelector('#termInput').value='echo hi'
 await fire('keydown',{target:{id:'termInput'},key:'Enter',preventDefault(){}})
 await new Promise(setImmediate)
 const exec=calls.find(x=>x&&x.shell)
 assert.equal(exec?.shell,'cmd')
 assert.equal(exec?.command,'echo hi')
 event({type:'output',stream:'stdout',data:'hello\n'})
 assert.ok(querySelector('#termOutput').children.some(child=>child.textContent==='hello\n'))
})
