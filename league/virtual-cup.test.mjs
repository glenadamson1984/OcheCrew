import test from 'node:test'
import assert from 'node:assert/strict'
import {drawCup,startTie,confirmTie} from '../virtual-cup.mjs'

function finish(s,win){
  const {human}=s.match
  const left=[12,16]
  left[win?human:1-human]=0
  return confirmTie({...s,match:{...s.match,board:{left,visits:[]}}},()=>0.95)
}

for(const size of [4,8,16])test(size+' players progress through a full bracket with no duplicate results',()=>{
  let s=drawCup(size,50,301,2)
  assert.equal(new Set(s.players.map(p=>p.name)).size,size)
  while(!s.champion){
    const before=s
    s=finish(startTie(s),true)
    assert.equal(s.results.length,before.results.length)
    assert.equal(s.match.human,1)
    s=JSON.parse(JSON.stringify(finish(s,true)))
    assert.equal(s.players.length,before.players.length/2)
    assert.equal(confirmTie(s),s)
    assert.deepEqual(s.players.map(p=>p.name),s.results.at(-1).map(t=>t.wins[0]>t.wins[1]?t.a:t.b))
  }
  assert.equal(s.champion,'You')
  assert.equal(s.results.flat().length,size-1)
  assert.equal(startTie(s),s)
})
test('elimination resolves remaining CPU ties without replaying the player',()=>{
  const s=finish(startTie(drawCup(16,42,501,1)),false)
  assert.notEqual(s.champion,'You')
  assert.equal(s.results.flat().length,15)
  assert.equal(s.results.flat().filter(t=>t.a==='You').length,1)
})
test('invalid draw and incomplete results are rejected',()=>{
  assert.throws(()=>drawCup(6,42,501,1))
  const s=startTie(drawCup(4,50,501,1))
  assert.equal(confirmTie(s),s)
})
