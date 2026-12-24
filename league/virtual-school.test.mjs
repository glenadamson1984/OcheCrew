import test from 'node:test'
import assert from 'node:assert/strict'
import {preparePro,pathway,startPro,settlePro} from '../virtual-school.mjs'
import {balance} from '../virtual-budget.mjs'
import {reviewTraining,continueTour} from '../virtual-inbox.mjs'
import {startSeason} from '../virtual-trophies.mjs'

const initial={results:[0,0,0,0],target:50,ledger:[],season:1,matchDay:70}
function play(s,won){
  let next=startPro(preparePro(s,pathway(s).id,true))
  while(next.match){
    const m=next.match
    const left=[40,40]
    left[won?m.human:1-m.human]=0
    next=settlePro({...next,match:{...m,board:{left,visits:[]}}})
  }
  assert.equal(settlePro(next),next)
  return continueTour(JSON.parse(JSON.stringify(next)))
}
test('qualification locked until tour ends and blocked while another result is pending',()=>{
  const locked={...initial,results:[1,2,3]}
  assert.equal(startPro(locked),locked)
  const pending={...initial,result:{won:true}}
  assert.equal(startPro(pending),pending)
  assert.equal(pathway(initial).day,77)
})
test('two defeats reset trial without a fee, split results allow a decider',()=>{
  let s=play(play(initial,false),false)
  assert.equal(pathway(s).attempt,2)
  assert.equal(pathway(s).stage,0)
  assert.equal(balance(s),0)
  s=play(play(s,true),false)
  assert.equal(pathway(s).stage,2)
  s=play(s,true)
  assert.equal(pathway(s).stage,3)
  assert.match(s.inbox[0].title,/card secured/)
  assert.equal(s.matchDay,105)
})
test('Masters and world retries, payout once, new season retains pro history',()=>{
  let s=play(play(initial,true),true)
  s=play(s,false)
  assert.equal(pathway(s).stage,3)
  s=play(s,true)
  assert.equal(balance(s),500)
  s=play(play(s,true),false)
  assert.equal(pathway(s).stage,4)
  s=play(play(s,true),true)
  assert.equal(pathway(s).stage,6)
  assert.equal(balance(s),2500)
  assert.equal(s.ledger.length,2)
  assert.equal(startPro(s),s)
  assert.equal(s.inbox.filter(m=>m.source==='Virtual News').length,8)
  assert.deepEqual(s.results,initial.results)
  const next=startSeason(s)
  assert.equal(pathway(next),null)
  assert.equal(next.proHistory.length,8)
  assert.equal(pathway({...next,results:initial.results}).stage,0)
})

test('Tuesday drill or skip leads to the same unpaid Saturday qualifier exactly once',()=>{
  const id=pathway(initial).id
  const tuesday=JSON.parse(JSON.stringify(preparePro(initial,id)))
  assert.equal(tuesday.plan[0].day,73)
  assert.equal(tuesday.inbox.length,1)
  assert.equal(preparePro(tuesday,id),tuesday)
  assert.equal(startPro(tuesday),tuesday)
  assert.equal(preparePro(initial,'stale'),initial)
  assert.equal(reviewTraining(tuesday,73,'log',null),tuesday)
  for(const choice of ['done','skip','log']){
    const ready=reviewTraining(tuesday,73,choice,4)
    assert.equal(reviewTraining(ready,73,choice,4),ready)
    assert.equal(ready.sessions[0].score,choice==='log'?4:null)
    assert.equal(ready.inbox[0].proNext,id)
    assert.match(ready.inbox[0].body,/Tess Nolan/)
    assert.doesNotMatch(ready.inbox[0].body,/undefined/)
    assert.equal(pathway(ready).day,77)
    assert.equal(ready.match,undefined)
    const started=startPro(JSON.parse(JSON.stringify(ready)))
    assert.equal(started.match.pro,id)
    assert.equal(started.match.name,'Tess Nolan')
    assert.equal(balance(started),0)
  }
  const hidden=preparePro({...initial,hideTraining:true},id)
  assert.deepEqual(hidden.plan,[])
  assert.equal(hidden.sessions,undefined)
  const next=play(hidden,true)
  assert.equal(preparePro(next,id),next)
  assert.equal(preparePro({...next,hideTraining:false},pathway(next).id).plan[0].day,80)
  assert.deepEqual(startSeason(tuesday).plan,[])
})

test('pro calendar targets measured weaknesses and keeps world final checkout practice',()=>{
  let s={...initial,sessions:[{id:0,score:8},{id:1,score:1}]}
  assert.equal(preparePro(s,pathway(s).id).plan[0].id,1)
  for(let i=0;i<4;i++)s=play(s,true)
  const p=pathway(s)
  assert.equal(p.stage,5)
  const tuesday=preparePro(s,p.id)
  assert.deepEqual(tuesday.plan,[{id:0,day:p.day-4}])
  const ready=reviewTraining(tuesday,p.day-4,'done')
  assert.match(ready.inbox[0].body,/World Championship · Final against Zara King/)
  assert.equal(pathway(ready).day,p.day)
})
