const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {Readable}=require('node:stream')
const {verify,newer,install,installed,check}=require('../updates.cjs')
const v=require('../package.json').version
const release=path.resolve('releases',v)
const env=JSON.parse(fs.readFileSync(path.join(release,'latest.json')))
test('version checking prevents downgrades and aliases',()=>{
 assert.ok(newer('0.10.0','0.9.9'))
 for(const n of ['0.1.0','1.2.0','../bad','1.2.1-beta'])assert.equal(newer(n,'1.2.0'),false)
})
test('modified release metadata is rejected',()=>{
 assert.equal(verify(env).version,v)
 assert.throws(()=>verify({...env,payload:Buffer.from('{}').toString('base64')}))
})
test('partial download is rejected before extraction',async t=>{
 const dir=fs.mkdtempSync(path.resolve('.local','update-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 await assert.rejects(install(dir,env,{body:Readable.from(['partial'])},()=>{},new AbortController().signal),/danificado/)
 assert.deepEqual(fs.readdirSync(dir),[])
})
test('signed update from simulated GitHub endpoint installs and loads with automatic joining',async t=>{
 const dir=fs.mkdtempSync(path.resolve('.local','install-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 let calls=0
 const fetch=global.fetch
 t.after(()=>{global.fetch=fetch})
 global.fetch=async url=>{
   calls++
   assert.ok(url.startsWith('https://github.com/CeifadorPT/Sherex-Pearl/releases/'))
   const file=url.endsWith('latest.json')?'latest.json':'Sherex-Pearl.zip'
   return {ok:true,url,body:fs.createReadStream(path.join(release,file))}
 }
 const signal=new AbortController().signal
 assert.equal(await check(dir,v,()=>{},signal),undefined)
 assert.equal(calls,1)
 assert.equal(await check(dir,'0.1.0',()=>{},signal),v)
 const dest=installed(dir,'0.1.0')
 assert.equal(dest,path.join(dir,v))
 assert.ok(fs.readFileSync(path.join(dest,'join.txt')).equals(fs.readFileSync('join.txt')))
 assert.equal(installed(dir,v),undefined)
 const cmd=require(path.join(dest,'helper.cjs'))('check')
 const output=require('node:child_process').execFileSync(cmd.exe,cmd.args,{cwd:cmd.cwd,env:{...process.env,PATH:process.env.SystemRoot+'\\System32'},windowsHide:true})
 assert.ok(JSON.parse(output).python.startsWith('3.12'))
})
