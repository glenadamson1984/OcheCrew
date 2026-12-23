import test from 'node:test'
import assert from 'node:assert/strict'
import {drillStep,sessionScore,updateAttempts} from '../guided-drills.mjs'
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
