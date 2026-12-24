import test from 'node:test'
import assert from 'node:assert/strict'
import {drawCup,startTie,confirmTie,closeCup,cupRecord} from '../virtual-cup.mjs'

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

test('legacy completed draw survives setup, reload and discarding another draw',()=>{
  const first=drawCup(8,50,301,1,()=>0)
  const rival=first.players[1].name
  assert.equal(cupRecord(first.archive,rival),null)
  const lost=finish(startTie(first),false)
  const setup=JSON.parse(JSON.stringify(closeCup(lost)))
  assert.equal(closeCup(setup),setup)
  assert.equal(setup.archive[0].place,'Quarter-final')
  assert.deepEqual(setup.archive[0].results,lost.results)
  const next={...drawCup(4,45,501,1,()=>0),archive:setup.archive}
  const finalist=finish(startTie(next),true)
  assert.deepEqual(closeCup(finalist).archive,setup.archive)
  for(const win of [true,false]){
    const {archive}=closeCup(finish(startTie(finalist),win))
    assert.equal(archive.length,2)
    assert.equal(archive[1].place,win?'Champion':'Runner-up')
    assert.deepEqual(cupRecord(archive,rival),{wins:1,losses:1,last:[1,0]})
  }
})
