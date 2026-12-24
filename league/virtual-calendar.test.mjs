import test from 'node:test'
import assert from 'node:assert/strict'
import {fixturePlan,scheduleTraining,resolveTraining,scores,dateLabel} from '../virtual-calendar.mjs'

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

test('two-week plan tracks only the selected fixture and distinguishes scores from attendance',()=>{
  const state={...scheduleTraining({...round,round:0}),result:null,sessions:[{id:0,day:3,choice:'done'}]}
  const copy=structuredClone(state)
  assert.deepEqual(fixturePlan(state).rows.map(r=>r.day),[10,14,17,21])
  assert.equal(fixturePlan(state).days,11)
  assert.deepEqual(state,copy)
  const done=resolveTraining(state,10,'done')
  const logged=resolveTraining(done,14,'log',0)
  assert.equal(fixturePlan(logged).days,4)
  assert.deepEqual(fixturePlan(logged).rows.map(r=>r.status),['Self-reported','0/10','Today','Upcoming'])
  const ready=JSON.parse(JSON.stringify(resolveTraining(logged,17,'skip')))
  assert.deepEqual(fixturePlan(ready).rows.map(r=>r.status),['Self-reported','0/10','Skipped','Today'])
  assert.equal(fixturePlan(ready).rows.filter(r=>r.current).length,1)
  assert.equal(fixturePlan({...ready,matchDay:28}),null)
  assert.equal(fixturePlan({...state,plan:[]}),null)
  const direct=resolveTraining(state,10,'skipAll')
  assert.equal(fixturePlan(direct).days,0)
  assert.equal(fixturePlan(direct).rows.filter(r=>r.status==='Skipped').length,3)
})

test('Mick’s scoring advice leads the next week, with checkout practice reserved for finals',()=>{
  const state={...round,round:1,history:[{scoring:{points:600,visits:10}}],
    sessions:[{id:1,score:2},{id:2,score:7}],
    result:{event:1,round:0,scoring:{points:400,visits:10,high:90}}}
  assert.deepEqual(scheduleTraining(state).plan,[{day:10,id:2}])
  assert.deepEqual(scheduleTraining({...state,round:2}).plan,[{day:10,id:0}])
  assert.deepEqual(scheduleTraining({...state,hideTraining:true}).plan,[])
})

test('two-week plans put measured practice needs first without losing or repeating drills',()=>{
  const state={...round,round:0,sessions:[{id:1,score:0},{id:0,choice:'done',score:null}],
    result:{event:1,scoring:{points:450,visits:10,high:60}}}
  const plan=scheduleTraining(state).plan
  assert.deepEqual(plan,[{day:10,id:1},{day:14,id:2},{day:17,id:0}])
  const reloaded=JSON.parse(JSON.stringify({...state,plan,result:null}))
  assert.deepEqual(resolveTraining(reloaded,10,'skip').plan,plan.slice(1))
  assert.deepEqual(scheduleTraining({...state,result:{event:1},sessions:[]}).plan.map(s=>s.id),[2,1,0])
})
