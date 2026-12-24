import test from 'node:test'
import assert from 'node:assert/strict'
import {trainingStops,draftTraining,swapTraining,fixturePlan,scheduleTraining,resolveTraining,scores,dateLabel} from '../virtual-calendar.mjs'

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

test('swap two planned drills without advancing, awarding or replaying after reload',()=>{
  const state={...start,plan:[{day:10,id:2},{day:14,id:0},{day:17,id:1}],matchDay:21}
  const changed=swapTraining(state,10,2,1)
  assert.deepEqual(changed,{...state,plan:[{day:10,id:1},{day:14,id:0},{day:17,id:2}]})
  assert.equal(state.plan[0].id,2)
  const loaded=JSON.parse(JSON.stringify(changed))
  assert.equal(swapTraining(loaded,10,2,1),loaded)
  assert.deepEqual(swapTraining(loaded,10,1,2),state)
  for(const choice of ['skip','done','log']){
    const next=resolveTraining(loaded,10,choice,0)
    assert.equal(next.sessions[0].id,1)
    assert.equal(next.plan[0].day,14)
    assert.equal(swapTraining(next,10,1,2),next)
    assert.deepEqual(scores(next,1),choice==='log'?[0]:[])
    assert.deepEqual(scores(next,2),[])
  }
})

test('never swap in-progress, unplanned or unavailable sessions',()=>{
  const plan=[{day:10,id:0},{day:14,id:1}]
  for(const state of [start,{plan,match:{}},{plan,result:{}},
    {plan:[{...plan[0],attempts:[false]},plan[1]]},
    {plan:[plan[0],{...plan[1],attempts:[true]}]}]){
    assert.equal(swapTraining(state,10,0,1),state)
  }
  const state={plan}
  for(const id of [0,2,3,-1,NaN])assert.equal(swapTraining(state,10,0,id),state)
})

test('manual drafts survive reload without scoring or moving the fixture',()=>{
  const initial={...start,plan:[{day:10,id:0,attempts:[false]},{day:12,id:1}]}
  for(const value of [0,6,10]){
    const state=JSON.parse(JSON.stringify(draftTraining(initial,10,0,value)))
    assert.equal(state.plan[0].draft,value)
    assert.deepEqual(state.plan[0].attempts,[false])
    assert.deepEqual(scores(state,0),[])
    assert.equal(swapTraining(state,10,0,1),state)
    assert.equal(draftTraining(state,10,0,value),state)
    for(const choice of ['skip','skipAll','done','log']){
      const next=resolveTraining(state,10,choice,value)
      assert.deepEqual(scores(next,0),choice==='log'?[value]:[])
      assert.ok(next.sessions.every(s=>!('draft' in s)))
      assert.equal(draftTraining(next,10,0,value),next)
      assert.equal(next.matchDay,initial.matchDay)
      assert.deepEqual(next.results,initial.results)
    }
    for(const invalid of [NaN,11,-1,2.5,null,'']){
      assert.deepEqual(draftTraining(state,10,0,invalid),initial)
    }
  }
})

test('draft alone prevents a swap until cleared and cannot follow a swapped drill',()=>{
  const initial={plan:[{day:10,id:0},{day:12,id:1}]}
  const state=draftTraining(initial,10,0,0)
  assert.equal(swapTraining(state,10,0,1),state)
  const swapped=swapTraining(draftTraining(state,10,0,NaN),10,0,1)
  assert.equal(swapped.plan[0].id,1)
  assert.equal(draftTraining(swapped,10,0,4),swapped)
})

test('fixture comparisons use only earlier measured results for the same drill',()=>{
  const state={matchDay:21,sessions:[
    {id:0,score:4},
    {id:0,day:3,matchDay:7,choice:'skip',score:9},
    {id:0,day:10,matchDay:14,choice:'done',score:0},
    {id:0,day:11,matchDay:14,choice:'log',score:12},
    {id:1,day:12,matchDay:14,choice:'log',score:0},
    {id:2,day:13,matchDay:14,choice:'log',score:8},
    {id:0,day:14,matchDay:21,choice:'log',score:0},
    {id:1,day:16,matchDay:21,choice:'log',score:2},
    {id:2,day:17,matchDay:21,choice:'log',score:8}
  ]}
  assert.deepEqual(scores(state,0),[4,0])
  const copy=structuredClone(state)
  const rows=fixturePlan(state).rows
  assert.deepEqual(rows.map(r=>r.comparison),[
    'Down 4 from 4/10','Up 2 from 0/10','Matched your previous score',undefined])
  assert.deepEqual(fixturePlan(JSON.parse(JSON.stringify(state))).rows,rows)
  assert.deepEqual(state,copy)
})

test('a first recorded zero is a benchmark and unmeasured decisions have no comparison',()=>{
  const state={matchDay:14,sessions:[
    {id:1,day:3,matchDay:14,choice:'done',score:5},
    {id:2,day:7,matchDay:14,choice:'skip',score:7},
    {id:0,day:10,matchDay:14,choice:'log',score:0}
  ]}
  const {rows}=fixturePlan(state)
  assert.deepEqual(rows.map(r=>r.status),['Self-reported','Skipped','0/10','Today'])
  assert.deepEqual(rows.map(r=>r.comparison),[undefined,undefined,'First recorded score',undefined])
})

import {focusReason,trainingFocus,trainingBrief,formReport} from '../virtual-calendar.mjs'

test('Mick breaks a tie with equally many recent scores and explains the same choice after reload',()=>{
  const sessions=[
    {id:0,score:0},{id:0,score:9},{id:0,score:3},
    {id:1,score:0},{id:1,choice:'done',score:10},{id:1,choice:'skip',score:9},
    {id:1,choice:'log',score:3},{id:2,score:4}
  ]
  const state={...round,round:1,sessions,result:{event:1,scoring:{visits:8,points:480,high:90}}}
  const reason=focusReason(state,1)
  assert.match(reason,/Checkout combinations 12\/20 · Doubles ladder 3\/20/)
  assert.equal(focusReason(state,0),'')
  assert.ok(trainingBrief(state,1).includes(reason))
  assert.equal(trainingFocus(state),1)
  const report=formReport(state,state.result)
  assert.equal(report.drillId,1)
  assert.ok(report.body.includes(reason))
  assert.equal(scheduleTraining(JSON.parse(JSON.stringify(state))).plan[0].id,1)
  assert.equal(scheduleTraining({...state,round:2}).plan[0].id,0)
  const falling=formReport(state,state.result,[{scoring:{visits:5,points:400}}])
  assert.equal(falling.drillId,2)
  assert.ok(!falling.body.includes(reason))
})

test('tied drills ignore older outliers and avoid claiming a difference on sparse or equal totals',()=>{
  const sets=(...rows)=>({sessions:rows.flatMap((row,id)=>row.map(score=>({id,score})))})
  const state=sets([0,4,5,2],[10,3,5,2],[10,1,2,2])
  assert.equal(trainingFocus(state),2)
  assert.match(focusReason(state,2),/Scoring rhythm 5\/30/)
  for(const tied of [sets([3],[1,3]),sets([4,3],[4,3])]){
    assert.equal(trainingFocus(tied),0)
    assert.equal(focusReason(tied,0),'')
  }
})

test('training choices preview the actual next drill or match day without advancing',()=>{
  const week={...scheduleTraining({...round,round:0}),result:null}
  const before=structuredClone(week)
  const match=dateLabel(21)+' · Match day'
  assert.deepEqual(trainingStops(week),{next:dateLabel(14)+' · Doubles ladder',skipAll:match})
  assert.deepEqual(trainingStops({...week,hideTraining:true}),{next:match,skipAll:null})
  assert.deepEqual(week,before)
  for(const choice of ['done','skip','log','skipAll']){
    const ready=resolveTraining(week,10,choice,0)
    const row=fixturePlan(ready).rows.find(r=>r.current)
    assert.equal(dateLabel(row.day)+' · '+row.name,trainingStops(week)[choice==='skipAll'?'skipAll':'next'])
  }
  assert.deepEqual(trainingStops(start),{next:dateLabel(14)+' · Match day',skipAll:null})
  assert.equal(trainingStops(resolveTraining(start,10,'skip')),null)
})
