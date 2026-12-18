import test from 'node:test'
import assert from 'node:assert/strict'
import {competitionPlan,reviewCompetition} from './competition.mjs'

const snapshot={phase:'competitive',seasonId:'spring',ids:['a','b','c','d','e'],county:1,bestOf:3}
const resultId='bo3_abcdefghijklmnopqrst'
test('private schedule freezes slots, gives one bye each and includes every pairing once',()=>{
  const plan=competitionPlan(snapshot)
  assert.equal(plan.rounds,5)
  assert.equal(plan.fixtures.length,10)
  assert.equal(new Set(plan.fixtures.map(f=>[...f.players].sort().join(''))).size,10)
  assert.deepEqual(plan.byes.map(b=>b.player).sort(),snapshot.ids)
  assert.deepEqual(competitionPlan({...snapshot,ids:[...snapshot.ids].reverse()}).fixtures,plan.fixtures)
  for(let round=1;round<=plan.rounds;round++){
    const week=plan.fixtures.filter(f=>f.round===round).flatMap(f=>f.players)
    week.push(plan.byes.find(b=>b.round===round).player)
    assert.deepEqual(week.sort(),snapshot.ids)
  }
  for(const change of [{phase:'pre-season'},{seasonId:''},{ids:['a','a']},{county:32},{bestOf:2}])
    assert.throws(()=>competitionPlan({...snapshot,...change}))
})
test('season review rejects cross-season, changed or duplicated reservations and keeps IDs private',()=>{
  const [a,b]=competitionPlan(snapshot).fixtures
  const link={...a,seasonId:'spring',resultId}
  for(const change of [{seasonId:'old'},{players:b.players},{slot:'missing'},{bestOf:5},{resultId:null}]){
    assert.throws(()=>reviewCompetition(snapshot,[{...link,...change}],[]))
  }
  assert.throws(()=>reviewCompetition(snapshot,[link,link],[]))
  assert.throws(()=>reviewCompetition(snapshot,[link,{...link,...b}],[]))
  const review=reviewCompetition(snapshot,[link],[])
  assert.equal(review.games[0].status,'Result missing')
  assert.equal(review.games[1].status,'No result linked')
  assert.equal(review.outstanding,10)
  assert.equal(review.cutoff,null)
  assert.ok(!JSON.stringify(review).includes(resultId))
  assert.equal(competitionPlan(snapshot).fixtures[0].resultId,undefined)
})
