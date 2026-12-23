import test from 'node:test'
import assert from 'node:assert/strict'
import {scheduleTraining,resolveTraining,scores,dateLabel} from '../virtual-calendar.mjs'

const round={results:[3],round:2,target:48,result:{event:1,round:1},matchDay:7}
const start={...scheduleTraining(round),result:null}
test('Tuesday checkout session before Saturday final keeps bracket and target',()=>{
  assert.deepEqual(start.plan,[{day:10,id:0}])
  assert.match(dateLabel(10),/^Tue/)
  assert.match(dateLabel(start.matchDay),/^Sat/)
  for(const choice of ['skip','done','log']){
    const s=resolveTraining(JSON.parse(JSON.stringify(start)),10,choice,0)
    assert.equal(s.plan.length,0)
    assert.deepEqual(s.results,[3])
    assert.equal(s.round,2)
    assert.equal(s.target,48)
    assert.deepEqual(scores(s,0),choice==='log'?[0]:[])
    assert.equal(resolveTraining(s,10,choice,0),s)
  }
})
test('invalid scores cannot advance time',()=>{
  for(const value of [null,NaN,11,-1,2.5])assert.equal(resolveTraining(start,10,'log',value),start)
})
test('two-week gap, stale actions and reversible preference',()=>{
  const s={...scheduleTraining({...round,round:0}),result:null}
  assert.equal(s.matchDay,21)
  assert.equal(s.plan.length,3)
  const next=resolveTraining(s,10,'done')
  assert.equal(resolveTraining(next,10,'done'),next)
  assert.equal(resolveTraining(next,14,'skipAll').plan.length,0)
  assert.deepEqual(scheduleTraining({...round,hideTraining:true}).plan,[])
  assert.equal(scheduleTraining({...round,hideTraining:false}).plan.length,1)
  assert.equal(scheduleTraining({...s,result:{won:true}}).plan,s.plan)
})
