const test=require('node:test')
const assert=require('node:assert/strict')
const {launchMode,loginSettings,display}=require('../settings.cjs')
test('startup preferences use the current executable and do not change manual launches',async()=>{
 let registration
 const app={isPackaged:true,
  setLoginItemSettings(opts){registration=opts},
  getLoginItemSettings({args,path}){return {openAtLogin:!!(registration?.openAtLogin&&args[0]===registration.args[0]&&path===registration.path)}}}
 const config=loginSettings(app,'C:\\Test App\\Sherex Pearl.exe')
 assert.equal(config.read().enabled,false)
 assert.equal(registration,undefined)
 for(const mode of ['normal','minimized','tray']){
   assert.deepEqual(await config.save({enabled:true,mode}),{enabled:true,mode,available:true})
   assert.equal(launchMode(registration.args),mode)
   assert.equal(launchMode([]),'normal')
 }
 await assert.rejects(()=>config.save({enabled:true,mode:'other'}))
 assert.equal((await config.save({enabled:false,mode:'tray'})).enabled,false)
})
test('tray and minimized startup avoid showing the main window',()=>{
 const events=[]
 const win={show(){events.push('show')},minimize(){events.push('minimize')}}
 for(const mode of ['normal','minimized','tray'])display(win,mode,()=>events.push('tray'))
 assert.deepEqual(events,['show','minimize','tray'])
 display(win,'tray',()=>{throw Error('Tray unavailable')})
 assert.equal(events.at(-1),'show')
})
test('Electron 38: Windows lookup with spaces, delayed entry, disabled and removal',async()=>{
 const exe='C:\\Users\\ceifas\\Desktop\\Pearl Society\\dist\\Sherex Pearl\\Sherex Pearl.exe'
 let record,blocked=false,visible=false
 const fake={isPackaged:true,
  setLoginItemSettings(opts){
   assert.equal(opts.path,exe)
   assert.equal(opts.name,'Sherex.Pearl')
   record=opts.openAtLogin?opts:null
  },
  getLoginItemSettings(opts){
    if(!record||!visible||opts.path!=='"'+exe+'"')return {openAtLogin:false,executableWillLaunchAtLogin:false,launchItems:[]}
    return {openAtLogin:false,executableWillLaunchAtLogin:!blocked,launchItems:[
      {path:exe,scope:'user',name:'Sherex.Pearl',args:record.args,enabled:!blocked}
    ]}
  }
 }
 const prefs=loginSettings(fake,exe,async()=>{visible=true})
 assert.deepEqual(await prefs.save({enabled:true,mode:'tray'}),{available:true,enabled:true,mode:'tray'})
 blocked=true
 assert.equal(prefs.read().blocked,true)
 assert.equal(prefs.read().enabled,false)
 assert.equal((await prefs.save({enabled:false,mode:'tray'})).enabled,false)
})
test('minimize shortcut keeps tray accessible, respects preferences and initial taskbar mode',()=>{
 const {bindMinimize}=require('../settings.cjs')
 const win=new (require('events').EventEmitter)()
 let active=true,canCreate=true
 const log=[]
 win.hide=()=>log.push('hidden')
 bindMinimize(win,'minimized',()=>active,()=>{if(!canCreate)throw Error('unavailable');log.push('tray')})
 win.emit('minimize')
 assert.deepEqual(log,[])
 win.emit('restore')
 win.emit('minimize')
 assert.deepEqual(log,['tray','hidden'])
 active=false
 win.emit('minimize')
 active=true;canCreate=false
 win.emit('minimize')
 assert.equal(log.length,2)
})
test('normal minimize stays on taskbar by default, even after an explicit tray launch',()=>{
 const {readMinimizePreference,bindMinimize}=require('../settings.cjs')
 const {EventEmitter}=require('node:events')
 for(const mode of ['normal','tray']){
   const w=new EventEmitter()
   let hidden=false,created=false
   w.hide=()=>{hidden=true}
   let pref
   bindMinimize(w,mode,()=>readMinimizePreference(pref),()=>{created=true})
   w.emit('minimize')
   assert.equal(hidden,false)
   assert.equal(created,false)
   pref='true'
   w.emit('minimize')
   assert.equal(hidden,true)
   assert.equal(created,true)
 }
 assert.equal(readMinimizePreference('false'),false)
 assert.equal(readMinimizePreference(''),false)
})
