import test from 'node:test'
import assert from 'node:assert/strict'
import {newLeague,playWeek,confirmWeek,standings,archiveLeague} from '../virtual-league.mjs'

const draw=(goal=1)=>newLeague([],50,301,goal,()=>0.25)
function finish(s,win){
  const left=[10,10]
  left[win?s.match.human:1-s.match.human]=0
  return confirmWeek({...s,match:{...s.match,board:{left,visits:[]}}},()=>0.9)
}
test('every pair meets once and everyone plays once per week',()=>{
  const {fixtures}=draw()
  assert.equal(fixtures.length,7)
  assert.equal(new Set(fixtures.flat().map(pair=>pair.slice().sort().join('-'))).size,28)
  for(const week of fixtures){
    assert.equal(new Set(week.flat()).size,8)
    assert.equal(week[0][0],0)
  }
})
test('a completed leg alone cannot advance a week, and losing still produces results',()=>{
  const start=playWeek(draw(2))
  assert.equal(confirmWeek(start),start)
  const s=finish(start,false)
  assert.equal(s.results.length,0)
  assert.equal(s.match.human,1)
  const week=finish(s,false)
  assert.equal(week.results[0].length,4)
  assert.deepEqual(week.results[0][0],[0,2])
  assert.equal(standings(week).find(r=>!r.id).points,0)
  assert.equal(confirmWeek(week),week)
  assert.equal(archiveLeague(week),week)
})
test('points, leg difference and legs won break ties, exact ties share rank',()=>{
  const s=draw(3)
  s.results=[[[3,2],[3,1],[3,1],[3,0]]]
  const rows=standings(s)
  assert.deepEqual(rows.map(r=>r.rank),[1,2,2,4,5,6,6,8])
  s.results.push([[3,0],[3,0],[3,0],[3,0]])
  const table=standings(s)
  for(const [i,row] of table.entries()){
    const prev=table[i-1]
    if(prev&&prev.points===row.points&&prev.diff===row.diff)assert.ok(prev.legs>=row.legs)
  }
})
test('season reload, 28 settled matches, archive once',()=>{
  let s=draw()
  for(let i=0;i<7;i++)s=JSON.parse(JSON.stringify(finish(playWeek(s),true)))
  assert.equal(playWeek(s),s)
  assert.equal(standings(s)[0].points,14)
  assert.equal(standings(s).reduce((sum,r)=>sum+r.points,0),56)
  assert.equal(standings(s).reduce((sum,r)=>sum+r.diff,0),0)
  const next=archiveLeague(s)
  assert.equal(next.archive[0].rank,1)
  assert.equal(archiveLeague(next),next)
  assert.equal(newLeague(next.archive,60,501,2).archive[0].won,7)
})
