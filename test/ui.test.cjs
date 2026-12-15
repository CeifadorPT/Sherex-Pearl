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
 assert.match(querySelector('article').innerHTML,/Copiar código/)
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
