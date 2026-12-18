import test from 'node:test'
import assert from 'node:assert/strict'
import {seriesTable} from '../series.mjs'
import {recordLine} from '../score.mjs'
const key='bo3_abcdefghijklmnopqrst_'
function leg(n,winner,confirmed=['a','b']){
  const players=n===2?['b','a']:['a','b']
  return {id:key+n,data:()=>({players,names:players.map(id=>id.toUpperCase()),status:'accepted',confirmed,
    left:players.map(p=>p===winner?0:361),visits:[180,60,180,80,141]})}
}
test('first to two, alternating throwers, restores a decider out of order',()=>{
  const a=leg(1,'a'),b=leg(2,'b'),c=leg(3,'a')
  assert.equal(seriesTable([a]).get(a.id).next,b.id)
  assert.equal(seriesTable([a,b]).get(b.id).next,c.id)
  const final=seriesTable([b,c,a]).get(c.id)
  assert.equal(final.champion,'A')
  assert.equal(final.score,'2–1')
  assert.equal(final.next,null)
  const straight=seriesTable([a,leg(2,'a'),c])
  assert.equal(straight.get(b.id).champion,'A')
  assert.equal(straight.has(c.id),false)
})
test('unconfirmed and unrelated results cannot advance the series',()=>{
  const a=leg(1,'a',['a']),b=leg(2,'b')
  assert.equal(seriesTable([a,b]).get(a.id).next,null)
  assert.equal(seriesTable([a,b]).has(b.id),false)
  assert.equal(seriesTable([b]).size,0)
  assert.equal(seriesTable([{...a,id:'ordinary'}]).size,0)
  const wrong={...b,data:()=>({...b.data(),players:['c','a']})}
  assert.equal(seriesTable([leg(1,'a'),wrong]).has(b.id),false)
})
test('personal stats count own completed visits only',()=>{
  const matches=[leg(1,'a').data(),leg(1,'a',[]).data()]
  assert.match(recordLine(matches,'a'),/100% won · Points per visit 167.0 · Highest visit 180 · 180s 2 · Best checkout 141/)
  assert.match(recordLine(matches,'b'),/0% won · Points per visit 70.0/)
})
