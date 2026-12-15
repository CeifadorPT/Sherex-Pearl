const {ipcRenderer}=require('electron')
window.addEventListener('DOMContentLoaded',()=>{
  const el=id=>document.getElementById(id)
  document.documentElement.classList.toggle('dark',localStorage.theme==='dark')
  ipcRenderer.once('notice-data',(_,data)=>{
    el('user').textContent=data.user
    el('device').textContent=data.device
    el('deny').onclick=()=>ipcRenderer.send('notice-action','deny')
    el('review').onclick=()=>ipcRenderer.send('notice-action','review')
    document.body.classList.add('visible')
  })
})
