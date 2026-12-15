const fs=require('node:fs/promises')
const path=require('node:path')
const {constants}=require('node:fs')
async function choose(dialog,win,start,info){
  if(info.kind==='file'){
    const result=await dialog.showSaveDialog(win,{title:'Guardar ficheiro como',defaultPath:path.join(start,info.name),buttonLabel:'Guardar'})
    if(result.canceled||!result.filePath)return null
    try{
      await fs.lstat(result.filePath)
      throw Error('Já existe um ficheiro com esse nome. Escolhe outro nome.')
    }catch(err){if(err.code!=='ENOENT')throw err}
    return {root:path.dirname(result.filePath),file:result.filePath}
  }
  const result=await dialog.showOpenDialog(win,{title:info.kind==='torrent'?'Destino do torrent':'Onde guardar a partilha?',buttonLabel:'Guardar aqui',defaultPath:start,properties:['openDirectory','createDirectory']})
  if(result.canceled||!result.filePaths?.[0])return null
  return {root:result.filePaths[0]}
}
async function commit(temp,list,destination,tag){
  const first=list[0]
  const root=destination.root
  if(destination.file){
    if(list.length!==1||first.size===null||first.name.includes('/'))throw Error('A seleção mudou.')
    const src=path.join(temp,first.name)
    try{
      // Hard links commit without replacing an existing file or duplicating large downloads.
      await fs.link(src,destination.file)
    }catch(err){
      if(err.code==='EEXIST')throw Error('Já existe um ficheiro com esse nome. Escolhe outro nome.')
      await fs.copyFile(src,destination.file,constants.COPYFILE_EXCL)
    }
    await fs.rm(temp,{recursive:true,force:true})
    return destination.file
  }
  const folder=first.size===null&&!first.name.includes('/')&&list.every(x=>x===first||x.name.startsWith(first.name+'/'))
  if(folder){
    const src=path.join(temp,first.name)
    let target=path.join(root,first.name)
    try{await fs.lstat(target);target+=('-'+tag)}catch(err){if(err.code!=='ENOENT')throw err}
    await fs.rename(src,target)
    await fs.rmdir(temp)
    return target
  }
  const target=path.join(root,'Partilha-'+tag)
  await fs.rename(temp,target)
  return target
}
module.exports={choose,commit}
