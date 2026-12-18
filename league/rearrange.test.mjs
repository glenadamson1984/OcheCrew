import test from 'node:test'
import assert from 'node:assert/strict'
import {rearrange,bookingKey} from '../rearrange.mjs'
const stamp=t=>({toMillis:()=>t}),hour=3600000
const m={status:'accepted',players:['a','b'],at:stamp(hour),visits:[],confirmed:[]}
const change=(match,user,action,values=[],others=[])=>rearrange(match,user,action,values,others,0,stamp)
const proposed={...m,...change(m,'a','propose',[2*hour,3*hour])}
test('a request holds the original booking until the opponent accepts one option',()=>{
  assert.notEqual(bookingKey(m),bookingKey(proposed))
  assert.equal(proposed.at,m.at)
  assert.deepEqual(change(proposed,'b','dismiss'),{move:null})
  assert.deepEqual(change(proposed,'a','dismiss'),{move:null})
  const counter={...proposed,...change(proposed,'b','propose',[4*hour])}
  assert.throws(()=>change(counter,'b','accept',[2*hour]))
  const accepted={...counter,...change(counter,'a','accept',[4*hour])}
  assert.equal(accepted.at.toMillis(),4*hour)
  assert.deepEqual(accepted.prior,[m.at])
  assert.equal(accepted.move,null)
  assert.deepEqual(accepted.players,m.players)
})
test('reject stale, self-approved, clashing, unauthorised and invalid changes',()=>{
  for(const patch of [{visits:[0]},{confirmed:['a']},{status:'cancelled'},{status:'invited'}])
    assert.throws(()=>change({...proposed,...patch},'b','accept',[2*hour]))
  for(const user of ['a','other'])assert.throws(()=>change(proposed,user,'accept',[2*hour]))
  for(const values of [[],[0],[hour],[2,2],[1,2,3,4],[Infinity]])
    assert.throws(()=>change(m,'a','propose',values))
  assert.throws(()=>change(proposed,'b','accept',[4*hour]))
  assert.throws(()=>change(proposed,'b','accept',[2*hour],[{...m,at:stamp(2*hour+1)}]))
})
