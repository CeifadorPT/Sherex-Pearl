const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {PassThrough}=require('node:stream')
const runAuto=require('../radmin.cjs')
function fixture(timeout=1000){
 const calls=[],phases=[]
 function launch(_cmd,args){
   const cp=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough(),kill(){this.killed=true}})
   calls.push({cp,mode:args.at(-1)})
   return cp
 }
 const task=runAuto(text=>phases.push(text),{launch,timeout})
 return {...task,calls,phases,child:calls[0].cp}
}
test('result delivered even when pipes stay open',async()=>{
 const {result,child,phases}=fixture()
 child.stdout.write('{"stage":"window"}\n{"name":"PearlSociety"}\n')
 assert.deepEqual(await result,{name:'PearlSociety'})
 assert.equal(phases.length,1)
})
test('timeout stops a stuck helper and requests restoration',async()=>{
 const {child,calls,result}=fixture(25)
 child.stdout.write('{"stage":"prepare"}\n')
 await assert.rejects(result,/não respondeu/)
 assert.equal(child.killed,true)
 assert.equal(calls[1].mode,'recover')
})
test('cancel before window manipulation does not open Radmin',async()=>{
 const {calls,result,cancel}=fixture()
 cancel()
 await assert.rejects(result,/cancelada/)
 assert.equal(calls.length,1)
})
