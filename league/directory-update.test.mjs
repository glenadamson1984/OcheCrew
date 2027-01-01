import test from 'node:test'
import assert from 'node:assert/strict'
import {updateListing} from './directory-update.mjs'

async function check(rows,expected,writes){
  const updates=[]
  const tx={
    async get(key){
      assert.equal(updates.length,0)
      return {exists:()=>key in rows,data:()=>rows[key]}
    },
    update:(key,patch)=>updates.push([key,patch])
  }
  assert.equal(await updateListing(tx,{approval:'a',member:'m',pool:'p'}),expected)
  assert.deepEqual(updates,writes.map(key=>[key,{listed:true}]))
}
test('directory updates respect a pool opt-out, new opt-in and already listed records',async()=>{
  await check({a:{},m:{}},true,['m'])
  await check({a:{},m:{},p:{}},true,['m','p'])
  await check({a:{},m:{listed:true},p:{}},true,['p'])
  await check({a:{},m:{listed:true},p:{listed:true}},true,[])
})
test('removed members and revoked approvals cannot be published',async()=>{
  await check({m:{},p:{}},false,[])
  await check({a:{},p:{}},false,[])
})
