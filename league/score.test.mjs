import test from 'node:test'
import assert from 'node:assert/strict'
import {visit,undo} from '../score.mjs'

test('a checkout must be achievable on a double and undo restores the correct thrower',()=>{
  const start={left:[501,501],visits:[]}
  const leg=[180,100,180,60].reduce((state,n)=>visit(state,n),start)
  assert.deepEqual(leg.left,[141,341])
  assert.deepEqual(visit(leg,141).left,leg.left)
  const win=visit(leg,141,true)
  assert.deepEqual(win.left,[0,341])
  assert.throws(()=>visit(win,60))
  assert.deepEqual(undo({...win,confirmed:['a']}),{...leg,confirmed:[]})
  assert.throws(()=>undo({...win,confirmed:['a','b']}))
})
test('bust, bogey checkout, impossible totals and bull',()=>{
  const state={left:[50,169],visits:[50]}
  assert.throws(()=>visit(state,169,true))
  for(const n of [179,-1,181,1.5])assert.throws(()=>visit(state,n))
  for(const n of [168,180]){
    const bust=visit(state,n)
    assert.deepEqual(bust.left,state.left)
    assert.deepEqual(bust.visits,[50,0])
    assert.deepEqual(visit(bust,50,true).left,[0,169])
  }
})
