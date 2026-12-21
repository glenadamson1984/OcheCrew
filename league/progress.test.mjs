import test from 'node:test'
import assert from 'node:assert/strict'
import {progress} from '../progress.mjs'

function leg(n,fast=true){
  return {players:['a','b'],confirmed:['b','a'],status:'accepted',at:{toMillis:()=>n},
    visits:fast?[180,100,180,140,141]:[180,100,151,140,0,180,170],
    left:fast?[0,261]:[0,81]}
}
test('progress counts closing visits including busts and separates player stats',()=>{
  const {all,previous}=progress([leg(1),leg(2,false)],'a')
  assert.equal(previous,null)
  assert.equal(all.wins,2)
  assert.equal(all.bestFinish,170)
  assert.equal(all.bestLeg,3)
  assert.equal(all.closing,3)
  assert.equal(all.scoringAverage,691/4)
  assert.equal(all.average,1002/7)
  assert.deepEqual([all.tons,all.big,all.maximums],[6,6,3])
  const other=progress([leg(1),leg(2,false)],'b').all
  assert.equal(other.bestLeg,null)
  assert.deepEqual([other.tons,other.big,other.maximums,other.closing,other.wins],[5,3,1,0,0])
})
test('checkout opportunities exclude 169 and include a zero from a finishable score for either player',()=>{
  const game={...leg(1),visits:[180,180,152,152,69,69,0,0,100],left:[0,100]}
  for(const [uid,expected] of [['a',[3,2,1]],['b',[2,1,0]]]){
    const {all}=progress([game],uid)
    assert.deepEqual([all.closing,all.finishable,all.wins],expected)
  }
  assert.equal(progress([leg(1)],'b').all.finishable,0)
})
test('opening statistics count three personal visits including zeros and skip truncated starts',()=>{
  const games=[leg(1),leg(2,false),{...leg(3),confirmed:['a']}]
  const a=progress(games,'a').all,b=progress(games,'b').all
  assert.deepEqual([a.openings,a.bestOpening,a.openingAverage],[2,501,(501+331)/6])
  assert.deepEqual([b.openings,b.bestOpening,b.openingAverage],[1,420,140])
  assert.equal(progress([leg(1)],'b').all.openingAverage,null)
  const zero={...leg(2,false),visits:[180,0,151,0,0,0,170],left:[0,501]}
  assert.equal(progress([zero],'b').all.bestOpening,0)
})
test('compare the newest two sets of five by visit, ignoring outsiders and invalid results',()=>{
  const games=Array.from({length:11},(_,i)=>leg(i,i===0||i>5)).reverse()
  const {all,latest,previous}=progress([...games,{...leg(12),confirmed:['a']},{...leg(13),left:[0,501]}, {...leg(14),at:null}],'a')
  assert.equal(all.legs,11)
  assert.equal(previous.average,501/4)
  assert.equal(previous.openingAverage,331/3)
  assert.equal(latest.openingAverage,167)
  assert.equal(previous.bestLeg,4)
  assert.equal(latest.bestLeg,3)
  assert.equal(latest.average,167)
  assert.equal(progress(games.slice(0,9),'a').previous,null)
  assert.equal(progress(games,'outsider').all.legs,0)
})
