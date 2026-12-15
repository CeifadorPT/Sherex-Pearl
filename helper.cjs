const fs=require('node:fs')
const path=require('node:path')
function helper(mode){
  const dir=path.join(__dirname,'helper')
  const exe=path.join(dir,'PearlHelper.exe')
  if(fs.existsSync(exe))return {exe,args:[mode],cwd:dir}
  if(process.versions.electron && !process.defaultApp)throw Error('Falta o assistente da Pearl. Extrai a pasta completa.')
  return {exe:'python',args:['-X','utf8','-u','pearl_helper.py',mode],cwd:path.join(__dirname,'utils')}
}
module.exports=helper
