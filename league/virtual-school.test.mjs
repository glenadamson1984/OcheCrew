import test from 'node:test'
import assert from 'node:assert/strict'
import {pathway,startPro,settlePro} from '../virtual-school.mjs'
import {balance} from '../virtual-budget.mjs'
import {continueTour} from '../virtual-inbox.mjs'
import {startSeason} from '../virtual-trophies.mjs'

const initial={results:[0,0,0,0],target:50,ledger:[],season:1,matchDay:70}
function play(s,won){
  let next=startPro(s)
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
  assert.equal(s.inbox.length,8)
  assert.deepEqual(s.results,initial.results)
  const next=startSeason(s)
  assert.equal(pathway(next),null)
  assert.equal(next.proHistory.length,8)
  assert.equal(pathway({...next,results:initial.results}).stage,0)
})
