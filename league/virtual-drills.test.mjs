import test from 'node:test'
import assert from 'node:assert/strict'
import {savePractice,targetProgress,drillStep,sessionScore,updateAttempts} from '../guided-drills.mjs'
import {resolveTraining,scores} from '../virtual-calendar.mjs'

test('follow real checkout routes, doubles and scoring targets',()=>{
  assert.match(drillStep(0,[]),/41/)
  assert.match(drillStep(0,[true,false]),/52/)
  assert.equal(drillStep(1,Array(9)),'D8')
  assert.match(drillStep(2,Array(4)),/20s/)
  assert.match(drillStep(2,Array(5)),/19s/)
})
test('only ten attempts qualify, undo and resume preserve actual scores',()=>{
  let a=[]
  for(let i=0;i<10;i++)a=updateAttempts(a,i<4?'hit':'miss')
  assert.equal(sessionScore(a),4)
  assert.equal(updateAttempts(a,'hit'),a)
  const b=updateAttempts(JSON.parse(JSON.stringify(a)),'undo')
  assert.equal(sessionScore(b),null)
  assert.equal(sessionScore(updateAttempts(b,'hit')),5)
  assert.equal(sessionScore(Array(10).fill(false)),0)
})
test('partial practice does not award points after a skip or an unscored completion',()=>{
  const state={plan:[{id:1,day:3,attempts:[true,true]}]}
  for(const choice of ['skip','done'])assert.deepEqual(scores(resolveTraining(state,3,choice),1),[])
})

test('target history excludes partial attempts and legacy totals, includes zero and survives reload',()=>{
  const old={scores:[8],attempts:[true]}
  assert.equal(savePractice(old),old)
  assert.equal(targetProgress(0,old),null)
  const first=savePractice({...old,attempts:Array(10).fill(false)})
  assert.deepEqual(first.scores,[8,0])
  assert.equal(targetProgress(0,first).targets[0].change,null)
  assert.equal(savePractice(first),first)
  const second=savePractice({...first,attempts:[false,false,...Array(8).fill(true)]})
  const progress=targetProgress(0,JSON.parse(JSON.stringify(second)))
  assert.equal(progress.count,2)
  assert.match(progress.focus,/41/)
  assert.equal(progress.targets[1].change,2)
  assert.equal(progress.targets[0].total,0)
  assert.deepEqual(second.attempts,[])
})

test('standalone target windows roll over independently of lifetime scores',()=>{
  let record={scores:[]}
  for(let i=0;i<6;i++)record=savePractice({...record,attempts:Array(10).fill(i!==5)})
  assert.equal(record.sets.length,5)
  assert.equal(record.scores.length,6)
  const scoring=targetProgress(2,record)
  assert.equal(scoring.focus,null)
  assert.deepEqual(scoring.targets.map(t=>t.total),[20,20])
  assert.equal(scoring.targets[0].change,-5)
  assert.match(scoring.targets[1].name,/19s/)
  const doubles=targetProgress(1,record)
  assert.equal(doubles.targets[0].name,'D20')
  assert.equal(doubles.targets.length,5)
})
