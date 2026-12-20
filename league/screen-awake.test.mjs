import test from 'node:test'
import assert from 'node:assert/strict'
import {screenAwake} from '../screen-awake.mjs'

function setup(api){
  const button={setAttribute(key,value){this[key]=value}},status={}
  const panel={hidden:true,querySelector:key=>key==='button'?button:status}
  return {button,status,panel,stop:screenAwake(panel,api)}
}
function sentinel(){
  const lock=new EventTarget()
  lock.release=async()=>{lock.released=true;lock.dispatchEvent(new Event('release'))}
  return lock
}
test('screen stays under user control and resets on browser release and call exit',async()=>{
  const locks=[]
  const {button,panel,status,stop}=setup({request:async type=>{
    assert.equal(type,'screen')
    locks.push(sentinel())
    return locks.at(-1)
  }})
  assert.equal(locks.length,0)
  await button.onclick()
  assert.equal(button['aria-pressed'],'true')
  await locks[0].release()
  assert.equal(button['aria-pressed'],'false')
  assert.match(status.textContent,/may dim/)
  await button.onclick()
  await button.onclick()
  assert.ok(locks[1].released)
  await button.onclick()
  stop()
  assert.ok(locks[2].released)
  assert.ok(panel.hidden)
})
test('leaving during a pending screen request releases the late lock',async()=>{
  const lock=sentinel()
  const {button,stop,panel}=setup({request:async()=>lock})
  const pending=button.onclick()
  stop()
  await pending
  assert.ok(lock.released)
  assert.ok(panel.hidden)
})
test('unsupported and declined screen requests leave camera controls independent',async()=>{
  const unsupported=setup()
  assert.ok(unsupported.panel.hidden)
  unsupported.stop()
  const {button,status}=setup({request:async()=>{throw Error('Denied')}})
  await button.onclick()
  assert.match(status.textContent,/may dim/)
  assert.equal(button.disabled,false)
})
