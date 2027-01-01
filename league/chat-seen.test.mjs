import test from 'node:test'
import assert from 'node:assert/strict'
import {readMarker} from '../chat-seen.mjs'
import {seenKey} from '../chat-model.mjs'

test('open tabs exchange only increasing read times scoped to player and chat',{timeout:3000},async t=>{
  globalThis.window=Object.assign(new EventTarget(),{BroadcastChannel})
  const markers=[]
  t.after(()=>{for(const item of markers)item.close();delete globalThis.window})
  function open(user,room,changed=()=>{}){
    const marker=readMarker(seenKey(user,'fixture',room),changed)
    markers.push(marker)
    return marker
  }
  const first=open('me','one')
  first.mark(100)
  const other=open('other','one'),different=open('me','two')
  const synced=Promise.withResolvers()
  const second=open('me','one',synced.resolve)
  assert.equal(await synced.promise,100)
  second.mark(90)
  assert.equal(second.value,100)
  assert.equal(other.value,0)
  assert.equal(different.value,0)
  second.close()
  second.mark(120)
  assert.equal(second.value,100)
})

test('with messaging blocked, restore the session marker and keep it on history navigation',t=>{
  globalThis.window=new EventTarget()
  const saved=new Map([['room','12']])
  globalThis.sessionStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}
  const updates=[]
  const marker=readMarker('room',at=>updates.push(at))
  t.after(()=>{marker.close();delete globalThis.window;delete globalThis.sessionStorage})
  assert.equal(marker.value,12)
  marker.mark(24)
  assert.equal(saved.get('room'),'24')
  saved.set('room','36')
  window.dispatchEvent(new Event('pageshow'))
  assert.deepEqual(updates,[36])
})
