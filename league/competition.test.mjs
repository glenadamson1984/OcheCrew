import test from 'node:test'
import assert from 'node:assert/strict'
import {competitionPlan,reviewCompetition,inFixtureWeek} from './competition.mjs'

test('Irish fixture weeks close exactly at local Monday even when clocks change',()=>{
  for(const [day,start,hours] of [['2027-03-22','2027-03-22T00:00Z',167],['2027-10-25','2027-10-24T23:00Z',169]]){
    const open=Date.parse(start),close=open+hours*3600000
    assert.deepEqual([open-1,open,close-1,close].map(t=>inFixtureWeek(day,t)),[false,true,true,false])
  }
})
test('dated schedule requires evidence of a timely start even with a confirmed result',()=>{
  const draft={...snapshot,ids:['a','b'],bestOf:1,firstMonday:'2027-03-22'}
  const [game]=competitionPlan(draft).fixtures
  const link={...game,seasonId:draft.seasonId,resultId:'abcdefghijklmnopqrst'}
  const record={id:link.resultId,data:()=>({players:game.players,names:['A','B'],confirmed:game.players,
    status:'accepted',visits:[180,0,180,0,141],left:[0,501]})}
  const review=change=>reviewCompetition(draft,[{...link,...change}],[record])
  assert.throws(()=>review({monday:'2027-03-29'}))
  assert.equal(review({}).games[0].status,'Start unverified')
  const deadline=Date.parse('2027-03-28T23:00Z')
  const late=review({startedAt:deadline})
  assert.equal(late.games[0].status,'Outside fixture week')
  assert.equal(late.complete,false)
  assert.ok(late.rows.every(row=>!row.points))
  assert.equal(review({startedAt:deadline-1}).rows[0].points,2)
})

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
