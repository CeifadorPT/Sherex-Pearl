const fs=require('node:fs/promises')
module.exports=async(win,app)=>{
 const w=win.webContents
 w.on('console-message',(_,level,msg)=>console.log(msg))
 await new Promise(resolve=>w.once('did-finish-load',resolve))
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 await wait(4100)
 for(const [name,js] of [['setup',''],['other','document.querySelector("#theme").click()'],['torrent','document.querySelector("[data-do=torrent]").click()'],['files','active={name:"Teste local",ip:"26.0.0.1"};show("send")']]){
   if(js)await w.executeJavaScript(js)
   await wait(800)
   await fs.writeFile('.local/'+name+'.png',(await w.capturePage()).resize({width:720}).toPNG())
 }
 app.quit()
}
