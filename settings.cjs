const path=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')
const modes=['normal','minimized','tray']
const argument=mode=>'--sherex-startup='+mode
const itemName='Sherex.Pearl'
function launchMode(argv){
  return modes.find(mode=>argv.includes(argument(mode)))||'normal'
}
const unquote=value=>String(value).trim().replace(/^"|"$/g,'')
const normalized=value=>path.win32.normalize(unquote(value)).toLowerCase()
function loginSettings(app,exe=process.execPath,pause=delay){
  const options=mode=>({path:exe,args:[argument(mode)]})
  function read(){
    if(!app.isPackaged)return {available:false,enabled:false,mode:'normal'}
    // Electron 38 parses a lookup path as a command line (electron/electron#54364).
    // Only quote the lookup. setLoginItemSettings already quotes the executable.
    const paths=exe.includes(' ')?['"'+exe+'"',exe]:[exe]
    for(const lookup of paths){
      for(const mode of modes){
        const state=app.getLoginItemSettings({...options(mode),path:lookup})
        const own=state.launchItems?.find(entry=>
          entry.scope==='user'&&entry.name?.toLowerCase()===itemName.toLowerCase()&&
          normalized(entry.path)===normalized(exe))
        if(own){
          const args=(own.args||[]).map(unquote)
          const actual=modes.find(value=>args.includes(argument(value)))
          if(actual||state.openAtLogin){
            if(own.enabled===false)return {available:true,enabled:false,mode:actual||mode,blocked:true}
            return {available:true,enabled:true,mode:actual||mode}
          }
        }
        if(state.openAtLogin&&state.executableWillLaunchAtLogin!==false)return {available:true,enabled:true,mode}
      }
    }
    return {available:true,enabled:false,mode:'normal'}
  }
  async function save(value){
    if(!app.isPackaged||!modes.includes(value?.mode)||typeof value.enabled!=='boolean')
      throw Error('Opção de arranque indisponível.')
    const {enabled,mode}=value
    app.setLoginItemSettings({...options(mode),name:itemName,openAtLogin:enabled,enabled})
    let after
    for(const wait of [0,120,350,750]){
      if(wait)await pause(wait)
      after=read()
      if(!after.blocked&&after.enabled===enabled&&(!enabled||after.mode===mode))return after
    }
    if(after.blocked&&enabled)return after
    throw Error(enabled?'O Windows não confirmou o registo de arranque da Pearl.':'O Windows não confirmou a remoção da Pearl do arranque.')
  }
  return {read,save}
}
function display(win,mode,makeTray){
  if(mode==='tray'){
    try{makeTray();return}catch{win.show();return}
  }
  if(mode==='minimized')win.minimize()
  else win.show()
}
function readMinimizePreference(value){
  return value?.trim()==='true'
}
function bindMinimize(win,mode,enabled,makeTray){
  // The explicitly minimized login mode must start in the taskbar.
  let startingMinimized=mode==='minimized'
  win.on('restore',()=>{startingMinimized=false})
  win.on('minimize',()=>{
    if(startingMinimized){startingMinimized=false;return}
    if(!enabled())return
    try{makeTray();win.hide()}catch{} // Keep the taskbar entry if the tray is unavailable.
  })
}
module.exports={loginSettings,launchMode,display,bindMinimize,readMinimizePreference}
