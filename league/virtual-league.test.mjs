import test from 'node:test'
import assert from 'node:assert/strict'
import {leagueMeetings,newLeague,playWeek,confirmWeek,standings,archiveLeague} from '../virtual-league.mjs'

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

test('archive preserves all scores and counts rematches only from detailed seasons',()=>{
  const legacy={rank:2,won:5,start:501,goal:1,pace:45}
  let state={...draw(),archive:[legacy]}
  const name=state.players[state.fixtures[0][0][1]].name
  assert.deepEqual(leagueMeetings(state.archive,name),[])
  for(let week=0;week<7;week++)state=finish(playWeek(state),week!==0)
  const saved=JSON.parse(JSON.stringify(archiveLeague(state)))
  const archived=saved.archive[1]
  assert.deepEqual(standings(archived),standings(state))
  assert.deepEqual(archived.results,state.results)
  assert.equal(archived.results.flat().length,28)
  assert.deepEqual(leagueMeetings(saved.archive,name),[{season:2,you:0,rival:1,won:false}])
  let next=newLeague(saved.archive,50,301,1,()=>0.25)
  for(let week=0;week<7;week++)next=finish(playWeek(next),true)
  const again=archiveLeague(next)
  assert.deepEqual(leagueMeetings(again.archive,name).map(g=>g.won),[false,true])
  assert.deepEqual(again.archive[1],archived)
  assert.deepEqual(leagueMeetings(again.archive,'Unknown'),[])
})
