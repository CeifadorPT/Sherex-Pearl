const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const pearlCipher=require('../ui/chat-crypto.js')
test('chat clears input, sends only sealed bytes and locks on leaving',async()=>{
  let observer,packet
  const messages=[],address='26.1.1.1'
  const pearl={
    chatState:async()=>({address,area:'aa'.repeat(32),session:'s',messages}),
    chatSend:async arg=>{
      packet=arg
      messages.push({host:address,time:Date.now(),body:Buffer.from(arg.body).toString('base64')})
    }
  }
  const host={icons:{},mounts:{},toast:assert.fail}
  function node(){
    return {value:'',children:[],focus(){},append(...nodes){this.children.push(...nodes)},
      replaceChildren(...nodes){this.children=nodes}}
  }
  const fields={}
  const article={isConnected:true,classList:{add(){}},insertAdjacentHTML(){},querySelector:id=>fields[id.slice(1)]??=node()}
  vm.runInNewContext(fs.readFileSync('ui/chat.js','utf8'),{
    window:{pearl,__pearlHost:host},pearlCipher,document:{querySelector(){},createElement:node},
    MutationObserver:class{constructor(fn){observer=fn}observe(){}disconnect(){}},
    setInterval(){},clearInterval(){}
  })
  host.mounts.chat(article)
  await new Promise(setImmediate)
  const {salt,unlock,draft,post,chatLog}=fields
  salt.value='local secret'
  salt.oninput()
  const pending=unlock.onclick()
  assert.equal(salt.value,'')
  await pending
  draft.value='hello'
  draft.oninput()
  await post.onclick()
  assert.deepEqual(Object.keys(packet),['session','body'])
  assert.equal(chatLog.children[0].children[1].textContent,'hello')
  article.isConnected=false
  observer()
  assert.equal(chatLog.children.length,0)
  assert.ok(draft.disabled)
  article.isConnected=true
  host.mounts.chat(article)
  await new Promise(setImmediate)
  assert.equal(chatLog.children[0].children[1].textContent,messages[0].body)
})
