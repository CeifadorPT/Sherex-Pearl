const {contextBridge,ipcRenderer}=require('electron')
const methods=['update','skipUpdate','auto','cancelAuto','status','join','create','connect','copy','choose','send','torrent','stop','folder','jobs','disconnect']
contextBridge.exposeInMainWorld('pearl',{
  ...Object.fromEntries(methods.map(key=>[key,(arg)=>ipcRenderer.invoke(key,arg)])),
  onPhase(callback){ipcRenderer.on('phase',(_,text)=>callback(text))}
})
