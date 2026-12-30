import test from 'node:test'
import assert from 'node:assert/strict'
import {trainingCall,practiceDrills} from '../guided-drills.mjs'

test('training calls use board language and advance only from logged marks',()=>{
  assert.match(trainingCall(0,[]),/41. Single 9. Then Double 16/)
  assert.match(trainingCall(1,[true,false],'miss'),/Miss. Turn 3. Double 16/)
  assert.match(trainingCall(2,Array(5).fill(false),'undo'),/Turn undone. Turn 6. Score 60 or more. Aim for nineteens/)
  assert.match(trainingCall(3,Array(7).fill(true),'hit'),/Treble 18/)
  assert.match(trainingCall(4,[true,false],'correct'),/Corrected. 1 out of 2. Turn 3. Outer single 19/)
  for(const id of practiceDrills.keys()){
    const attempts=Object.freeze(Array(10).fill(false))
    assert.match(trainingCall(id,attempts,'miss'),/complete. 0 out of ten. Review before saving/)
  }
})
