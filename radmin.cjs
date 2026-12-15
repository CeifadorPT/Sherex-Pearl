const {spawn}=require('node:child_process')
const helper=require('./helper.cjs')
const {createInterface}=require('node:readline')
const phases={
  window:'A procurar o Radmin VPN no Windows…',
  prepare:'A preparar a janela do Radmin…',
  service:'A verificar o serviço do Radmin VPN…',
  online:'A aguardar que a VPN fique online…',
  membership:'A procurar a PearlSociety nas tuas redes…',
  form:'A abrir o formulário de entrada…',
  confirm:'A aguardar confirmação do Radmin…',
  restore:'A restaurar a janela do Radmin…'
}
function runAuto(progress, {launch=spawn,timeout=45000}={}){
  const {exe,args,cwd}=helper('auto')
  const options={cwd,windowsHide:true,stdio:['pipe','pipe','pipe']}
  const child=launch(exe,args,options)
  if(child.stdin){
    child.stdin.on('error',()=>{})
    let value=''
    try{value=require('node:fs').readFileSync(require('node:path').join(__dirname,'join.txt'),'utf8').trim()}catch{}
    child.stdin.end(value+'\n')
  }
  let cancel
  const result=new Promise((resolve,reject)=>{
    let finished=false,phase='window',stderr='',parked=false,exitTimer
    const lines=createInterface({input:child.stdout})
    const timer=setTimeout(()=>stop('O Radmin não respondeu a tempo.'),timeout)
    function finish(error,data){
      if(finished)return
      finished=true
      clearTimeout(timer)
      clearTimeout(exitTimer)
      lines.close()
      if(error)reject(error)
      else resolve(data)
    }
    function stop(reason){
      if(finished)return
      child.kill()
      child.stdout.destroy()
      child.stderr.destroy()
      if(parked){
        const recovery=launch(exe,helper('recover').args,{...options,stdio:'ignore',timeout:5000})
        recovery.on('error',()=>{})
      }
      finish(Error(reason+' '+phases[phase]))
    }
    cancel=()=>stop('Ligação cancelada.')
    child.on('error',e=>finish(Error(e.code==='ENOENT'?'Python não encontrado. Verifica o PATH.':'Não foi possível iniciar o Python.')))
    child.stderr.setEncoding('utf8')
    child.stderr.on('data',data=>{stderr=(stderr+data).slice(-4096)})
    lines.on('line',line=>{
      let value
      try{value=JSON.parse(line)}catch{return}
      if(!value||typeof value!=='object')return
      if(Object.hasOwn(phases,value.stage)){
        phase=value.stage
        if(phase==='prepare')parked=true
        progress(phases[phase])
      }else if(value.name||value.error)finish(null,value)
    })
    // Wait for the final line, never for a GUI process that inherited a pipe.
    child.on('exit',()=>{
      if(finished)return
      exitTimer=setTimeout(()=>finish(Error(stderr.includes('ModuleNotFoundError')?
        'Faltam componentes do assistente. Extrai a pasta completa.':'O Python terminou sem resposta. '+phases[phase])),250)
    })
  })
  return {result,cancel:()=>cancel()}
}
module.exports=runAuto
