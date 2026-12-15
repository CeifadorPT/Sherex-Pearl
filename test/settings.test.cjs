const test=require('node:test')
const assert=require('node:assert/strict')
const {launchMode,loginSettings,display}=require('../settings.cjs')
test('startup preferences use the current executable and do not change manual launches',()=>{
 let registration
 const app={isPackaged:true,
  setLoginItemSettings(opts){registration=opts},
  getLoginItemSettings({args,path}){return {openAtLogin:!!(registration?.openAtLogin&&args[0]===registration.args[0]&&path===registration.path)}}}
 const config=loginSettings(app,'C:\\Test App\\Sherex Pearl.exe')
 assert.equal(config.read().enabled,false)
 assert.equal(registration,undefined)
 for(const mode of ['normal','minimized','tray']){
   assert.deepEqual(config.save({enabled:true,mode}),{enabled:true,mode,available:true})
   assert.equal(launchMode(registration.args),mode)
   assert.equal(launchMode([]),'normal')
 }
 assert.throws(()=>config.save({enabled:true,mode:'other'}))
 assert.equal(config.save({enabled:false,mode:'tray'}).enabled,false)
})
test('tray and minimized startup avoid showing the main window',()=>{
 const events=[]
 const win={show(){events.push('show')},minimize(){events.push('minimize')}}
 for(const mode of ['normal','minimized','tray'])display(win,mode,()=>events.push('tray'))
 assert.deepEqual(events,['show','minimize','tray'])
 display(win,'tray',()=>{throw Error('Tray unavailable')})
 assert.equal(events.at(-1),'show')
})
