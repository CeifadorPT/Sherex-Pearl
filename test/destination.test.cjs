const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {choose,commit}=require('../destination.cjs')
const {duplexPair}=require('node:stream')
const {send,receive,collect,nonce}=require('../transfer.cjs')
async function temp(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sherex-save-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  return dir
}
test('cancel file, folder, batch and torrent pickers',async()=>{
 const cancel=async()=>({canceled:true})
 for(const kind of ['file','folder','batch','torrent'])
   assert.equal(await choose({showSaveDialog:cancel,showOpenDialog:cancel},null,'home',{kind,name:'a.txt'}),null)
})
test('download uses chosen file and never overwrites it',async t=>{
 const root=await temp(t),source=path.join(root,'original.txt')
 await fs.writeFile(source,'contents')
 const target=path.join(root,'selected','renamed.txt')
 const dialog={showSaveDialog:async()=>({filePath:target})}
 const info={kind:'file',name:'original.txt'}
 const destination=await choose(dialog,null,root,info)
 const pack=await collect([source])
 const key=nonce(),[rx,tx]=duplexPair()
 rx.setTimeout=tx.setTimeout=()=>{}
 const [saved]=await Promise.all([
   receive(rx,key,destination,()=>true,()=>{}).finally(()=>rx.end()),
   send(tx,key,pack,()=>{}).finally(()=>tx.end())])
 assert.equal(saved,target)
 assert.equal(await fs.readFile(target,'utf8'),'contents')
 await assert.rejects(choose(dialog,null,root,info),/existe/)
 assert.equal(await fs.readFile(target,'utf8'),'contents')
})
test('folder collisions preserve both folders in the selected directory',async t=>{
 const root=await temp(t),stage=path.join(root,'stage')
 const dialog={showOpenDialog:async()=>({filePaths:[root]})}
 for(const kind of ['batch','torrent','folder'])assert.deepEqual(await choose(dialog,null,root,{kind}),{root})
 await fs.mkdir(path.join(root,'Photos'))
 await fs.mkdir(path.join(stage,'Photos'),{recursive:true})
 await fs.writeFile(path.join(stage,'Photos','test'),'ok')
 const saved=await commit(stage,[{name:'Photos',size:null},{name:'Photos/test',size:2}],{root},'unique')
 assert.equal(saved,path.join(root,'Photos-unique'))
 assert.deepEqual(await fs.readdir(path.join(root,'Photos')),[])
 assert.equal(await fs.readFile(path.join(saved,'test'),'utf8'),'ok')
})
