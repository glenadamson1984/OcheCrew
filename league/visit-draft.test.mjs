import test from 'node:test'
import assert from 'node:assert/strict'
import {pauseFixture,pubMatch,withBudget} from '../virtual-budget.mjs'
import {readVisitDraft,pauseWithDraft,resumeParked,clearVisitDraft} from '../visit-draft.mjs'

test('parked pub draft is independent of a subsequent career score',()=>{
  const s=pubMatch(withBudget({season:1,results:[],round:0,match:null}))
  for(const draft of [{total:'80'},{left:'02'}]){
    const paused=pauseWithDraft(s,draft.total,draft.left,pauseFixture)
    assert.equal(paused.match,null)
    const next=clearVisitDraft(JSON.parse(JSON.stringify(paused)))
    const resumed=resumeParked(pubMatch(next))
    assert.deepEqual(readVisitDraft(resumed),draft)
    assert.deepEqual(resumed.match.board,s.match.board)
    assert.deepEqual(readVisitDraft(clearVisitDraft(resumed)),{})
  }
})
