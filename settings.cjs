const modes=['normal','minimized','tray']
const argument=mode=>'--sherex-startup='+mode
function launchMode(argv){
  return modes.find(mode=>argv.includes(argument(mode)))||'normal'
}
function loginSettings(app,exe=process.execPath){
  const options=mode=>({path:exe,args:[argument(mode)]})
  function read(){
    if(!app.isPackaged)return {available:false,enabled:false,mode:'normal'}
    for(const mode of modes){
      const state=app.getLoginItemSettings(options(mode))
      if(state.openAtLogin)return {available:true,enabled:state.executableWillLaunchAtLogin!==false,mode}
    }
    return {available:true,enabled:false,mode:'normal'}
  }
  function save(value){
    if(!app.isPackaged||!modes.includes(value?.mode)||typeof value.enabled!=='boolean')
      throw Error('Opção de arranque indisponível.')
    const {enabled,mode}=value
    app.setLoginItemSettings({...options(mode),openAtLogin:enabled,enabled})
    const after=read()
    if(after.enabled!==enabled||(enabled&&after.mode!==mode))
      throw Error('Confirma a permissão de arranque nas Definições do Windows.')
    return after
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
module.exports={loginSettings,launchMode,display}
