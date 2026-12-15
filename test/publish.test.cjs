const test=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const {syncRelease}=require('../utils/publish.cjs')
const paths=['Sherex-Pearl-Windows-x64.zip','Sherex-Pearl.zip','latest.json']
const digest=f=>String(paths.indexOf(path.basename(f))+1).repeat(64)
const asset=name=>({name,digest:'sha256:'+digest(name),state:'uploaded'})
function scenario({exists=true,draft=false,assets=paths.map(asset),offline=false}={}){
 const changes=[]
 let release=exists?{id:5,tag_name:'v0.2.5',draft,html_url:'release-url'}:null
 function run(cmd,sub,...args){
   if(cmd==='api'){
     if(offline)throw Error('offline')
     if(sub.includes('/assets?'))return JSON.stringify([assets])
     assert.ok(args.includes('--paginate'))
     return release?JSON.stringify(release):''
   }
   assert.equal(cmd,'release')
   assert.equal(args[0],'v0.2.5')
   assert.ok(!args.includes('--clobber'))
   changes.push(sub)
   if(sub==='create'){
     assert.equal(release,null)
     assert.ok(args.includes('--draft'))
     release={id:5,tag_name:'v0.2.5',draft:true,html_url:'release-url'}
   }else if(sub==='upload'){
     const name=args.at(-1)
     assert.ok(!assets.some(a=>a.name===name))
     assets.push(asset(name))
   }else if(sub==='edit'){
     assert.equal(release.draft,true)
     assert.ok(args.includes('--draft=false'))
     assert.equal(assets.length,3)
     release.draft=false
   }else if(sub!=='download')assert.fail('unknown command '+sub)
   return ''
 }
 return {changes,assets,go:()=>syncRelease({run,tag:'v0.2.5',repository:'example/project',commit:'abc',paths,digest})}
}
test('already published release is a success on repeat with no modifications',()=>{
 const s=scenario()
 assert.match(s.go().status,/Already published/)
 assert.equal(s.go().url,'release-url')
 assert.deepEqual(s.changes,[])
})
test('resume an incomplete draft, upload only missing assets and publish',()=>{
 const s=scenario({draft:true,assets:[asset(paths[0])]})
 s.go()
 s.go()
 assert.deepEqual(s.assets.map(a=>a.name),paths)
 assert.deepEqual(s.changes,['upload','upload','edit'])
})
test('repair a live release without editing the tag',()=>{
 const s=scenario({assets:paths.slice(1).map(asset)})
 s.go()
 assert.deepEqual(s.changes,['upload'])
})
test('conflicting assets block every upload, including previously missing ones',()=>{
 const s=scenario({assets:[{...asset(paths[1]),digest:'sha256:'+'f'.repeat(64)}]})
 assert.throws(s.go,/different/)
 assert.deepEqual(s.changes,[])
})
test('fresh publication uses a draft, verifies and publishes once',()=>{
 const s=scenario({exists:false,assets:[]})
 s.go()
 s.go()
 assert.deepEqual(s.changes,['create','upload','upload','upload','edit'])
 assert.deepEqual(s.assets.map(a=>a.name),paths)
})
test('network errors are not mistaken for an absent release',()=>{
 const s=scenario({offline:true})
 assert.throws(s.go,/offline/)
 assert.deepEqual(s.changes,[])
})
test('no GitHub digest uses read-only download comparison',()=>{
 const s=scenario()
 delete s.assets[0].digest
 s.go()
 assert.deepEqual(s.changes,['download'])
})
