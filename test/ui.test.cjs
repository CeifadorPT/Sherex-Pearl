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
