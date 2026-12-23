import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewTraining,openSeason,advanceOpening,continueTour,readMessage,rivalry} from '../virtual-inbox.mjs'

const first={season:1,round:1,results:[],target:45,
  result:{event:0,round:0,name:'Rory Flint',wins:[2,1],won:true,award:0}}
test('old save creates one report and a draw, reading never advances the clock',()=>{
  const state=continueTour(first)
  assert.deepEqual(state.inbox.map(m=>m.day),[3,0])
  assert.match(state.inbox[0].body,/decider/)
  assert.match(state.inbox[1].body,/First recorded/)
  const read=readMessage(state,0)
  assert.deepEqual({...read,inbox:state.inbox},state)
  assert.equal(read.inbox[0].read,true)
  assert.equal(readMessage(read,0),read)
  assert.equal(continueTour(read),read)
  assert.equal(continueTour({...read,result:first.result}).history.length,1)
})
test('rematch reflects real history and archives the season finale',()=>{
  const loss=continueTour({...first,results:[0],round:0,result:{...first.result,won:false,wins:[0,2],award:100}})
  const rematch=continueTour({...loss,results:[0,0,0],round:2,result:{...first.result,event:3,round:1}})
  assert.match(rematch.inbox[1].title,/Revenge/)
  assert.match(rivalry(rematch,'Rory Flint'),/1–1/)
  const end=continueTour({...rematch,results:[0,0,0,3],round:0,result:{...first.result,event:3,round:2,award:1000}})
  assert.match(end.inbox[0].title,/lift/)
  assert.equal(end.inbox.length,5)
})
test('quick results do not create career mail or change time',()=>{
  assert.deepEqual(continueTour({result:{won:true},matchDay:7}),{result:null,matchDay:7})
})

import {resolveTraining,dateLabel} from '../virtual-calendar.mjs'
import {withBudget,balance,enter} from '../virtual-budget.mjs'
import {startSeason} from '../virtual-trophies.mjs'

test('opening invitation, draw and optional practice stop before paid entry',()=>{
  const first=openSeason(withBudget({season:1,round:0,results:[],match:null}))
  assert.match(dateLabel(first.openingDay),/^Mon/)
  assert.equal(enter(first,true),null)
  const read=readMessage(first,0)
  assert.equal(read.openingDay,first.openingDay)
  const tuesday=advanceOpening(JSON.parse(JSON.stringify(read)),1)
  assert.equal(tuesday.inbox.length,2)
  assert.equal(tuesday.inbox[1].read,true)
  assert.equal(openSeason(tuesday),tuesday)
  assert.equal(advanceOpening(tuesday,1),tuesday)
  assert.equal(tuesday.plan[0].id,0)
  assert.match(dateLabel(tuesday.plan[0].day),/^Tue/)
  for(const choice of ['skip','done']){
    const ready=resolveTraining(tuesday,tuesday.plan[0].day,choice)
    assert.equal(ready.sessions[0].score,null)
    assert.match(dateLabel(ready.matchDay),/^Sat/)
    assert.equal(ready.match,null)
    assert.equal(balance(ready),150)
    assert.equal(enter(ready,false),null)
    assert.equal(balance(enter(ready,true)),50)
  }
  for(const ready of [advanceOpening(first,1,true),advanceOpening({...first,hideTraining:true},1)]){
    assert.deepEqual(ready.plan,[])
    assert.equal(ready.sessions,undefined)
    assert.equal(ready.inbox[0].day,ready.matchDay)
    assert.equal(balance(ready),150)
    const next=openSeason(startSeason({...ready,results:[0,1,2,3]}))
    assert.equal(next.openingDay,ready.matchDay+2)
    assert.equal(advanceOpening(next,1),next)
    assert.equal(next.inbox.length,3)
  }
})

test('manager compares only measured results for the same drill, once per decision',()=>{
  const tuesday=advanceOpening(openSeason(withBudget({season:1,round:0,results:[]})),1)
  const day=tuesday.plan[0].day
  const prior={...tuesday,sessions:[{id:0,choice:'log',score:3},{id:1,score:8},{id:0,choice:'done',score:null}]}
  for(const [score,description] of [[0,/Down 3/],[3,/matched/],[10,/Up 7/]]){
    const ready=JSON.parse(JSON.stringify(reviewTraining(prior,day,'log',score)))
    assert.match(ready.inbox[0].body,description)
    assert.match(ready.inbox[0].body,/Rory Flint/)
    assert.equal(ready.inbox[0].day,day)
    assert.equal(ready.inbox.length,tuesday.inbox.length+1)
    assert.equal(reviewTraining(ready,day,'log',score),ready)
    assert.equal(readMessage(ready,0).matchDay,ready.matchDay)
    assert.deepEqual(ready.ledger,prior.ledger)
  }
  assert.match(reviewTraining(tuesday,day,'log',0).inbox[0].body,/first measured/)
  assert.equal(reviewTraining(prior,day,'log',null),prior)
  assert.match(reviewTraining(prior,day,'done').inbox[0].body,/without a score/)
  for(const action of ['skip','skipAll'])assert.equal(reviewTraining(prior,day,action).inbox,prior.inbox)
})
