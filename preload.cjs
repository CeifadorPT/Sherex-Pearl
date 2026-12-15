const {contextBridge,ipcRenderer}=require('electron')
const methods=['settings','saveTray','hideToTray','startupOptions','saveStartup','manualUpdate','restartUpdate','update','skipUpdate','auto','cancelAuto','status','join','create','connect','choose','publish','unshare','download','torrent','stop','folder','jobs','disconnect']
contextBridge.exposeInMainWorld('pearl',{
  ...Object.fromEntries(methods.map(key=>[key,(arg)=>ipcRenderer.invoke(key,arg)])),
  onPhase(callback){ipcRenderer.on('phase',(_,text)=>callback(text))}
})
