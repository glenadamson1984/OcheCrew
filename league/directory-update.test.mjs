import test from 'node:test'
import assert from 'node:assert/strict'
import {approveAndList,missingListings} from './directory-update.mjs'

function transaction(rows){
  const writes=[]
  return {writes,async get(key){
    assert.equal(writes.length,0)
    return {exists:()=>rows.includes(key)}
  },update:(key,value)=>writes.push([key,value])}
}
const review=tx=>tx.writes.push('approval')
test('approval includes the county and only a currently joined pool in one transaction',async()=>{
  for(const opted of [true,false]){
    const refs=opted?['member','pool']:['member']
    const tx=transaction(refs)
    await approveAndList(tx,'member','pool',review)
    assert.deepEqual(tx.writes,['approval',...refs.map(ref=>[ref,{listed:true}])])
  }
})
test('a deleted member or failed review stops listing',async()=>{
  const tx=transaction(['pool'])
  await assert.rejects(approveAndList(tx,'member','pool',review),/Membership changed/)
  assert.deepEqual(tx.writes,[])
  const current=transaction(['member'])
  await assert.rejects(approveAndList(current,'member','pool',async()=>{throw Error('Changed')}),/Changed/)
  assert.deepEqual(current.writes,[])
})
test('only missing approved listings need a warning',()=>{
  const row=(id,listed)=>({id,data:()=>({listed})})
  const members=[row('pending'),row('listed',true),row('county'),row('pooled',true)]
  const ready=new Set(['listed','county','pooled'])
  assert.deepEqual(missingListings(members,ready,[row('pooled',false)]),members.slice(2))
  assert.deepEqual(missingListings(members.slice(0,2),ready,[]),[])
})
