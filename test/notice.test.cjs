const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const vm=require('node:vm')
const fs=require('node:fs')
const code=fs.readFileSync(require.resolve('../main.cjs'),'utf8')
test('desktop requests do not focus Pearl, grant access or survive expiry',async()=>{
  const popups=[],timers=[]
  class Popup extends EventEmitter{
    constructor(opts){
      super()
      this.opts=opts
      this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){},send(){}})
      popups.push(this)
    }
    loadFile(){return Promise.resolve()}
    showInactive(){this.visible=true}
    isDestroyed(){return this.dead}
    destroy(){this.dead=true;this.emit('closed')}
  }
  const screen={getCursorScreenPoint:()=>({}),getDisplayNearestPoint:()=>({workArea:{x:-1920,y:40,width:1920}})}
  const ctx={require:()=>({screen}),BrowserWindow:Popup,path:require('node:path'),__dirname,
    win:{isDestroyed:()=>false},approvals:new Map(),queueMicrotask,sendConsole(){},
    setTimeout:fn=>timers.push(fn),clearTimeout(){},bringForward(){assert.fail('stole focus')}}
  vm.runInNewContext(code.slice(code.indexOf('function showNextNotice'),code.indexOf('function consoleState')),ctx)
  const one=ctx.requestApproval({id:'a'}),two=ctx.requestApproval({id:'b'})
  await Promise.resolve()
  assert.equal(popups.length,1)
  assert.equal(popups[0].visible,true)
  assert.equal(popups[0].opts.x,-1362)
  assert.equal(popups[0].opts.y,40)
  popups[0].webContents.emit('ipc-message',{},'notice-action','allow')
  assert.equal(ctx.settleApproval('a',true),false)
  popups[0].webContents.emit('ipc-message',{},'notice-action','deny')
  assert.equal(await one,false)
  assert.equal(popups.length,2)
  timers[1]()
  assert.equal(await two,false)
  assert.ok(popups.every(p=>p.dead))
})
