import test from 'node:test'
import assert from 'node:assert/strict'
import {fixtureSummary,reviewAfter} from '../availability.mjs'

const now=Date.parse('2027-06-07T17:00:00Z')
const at=h=>({toMillis:()=>now+h*3600000})
const game={players:['a','b'],names:['Anne','Ben'],status:'accepted',at:at(1),left:[501,501],confirmed:[]}
test('weekly review grace period follows the accepted booking and ignores unaccepted changes',()=>{
  const match={...game,weeklyId:'w',visits:[],move:{options:[at(2)]}}
  assert.equal(reviewAfter(match),now+75*60000)
  assert.equal(reviewAfter({...match,at:at(2),prior:[at(1)]}),now+135*60000)
  for(const patch of [{weeklyId:null},{status:'invited'},{status:'cancelled'},{visits:[0]},{confirmed:['a']}])
    assert.equal(reviewAfter({...match,...patch}),null)
})
test('only the recipient sees a live rearrangement prompt before scoring',()=>{
  const request={...game,move:{by:'a',options:[at(-1),at(2)]}}
  const prompted=(uid,m)=>fixtureSummary([m],uid,now).some(line=>line.includes('rearrangement'))
  assert.ok(prompted('b',request))
  assert.ok(!prompted('a',request))
  assert.ok(!prompted('b',{...request,visits:[0]}))
  assert.ok(!prompted('b',{...request,move:{by:'a',options:[at(-1)]}}))
})
test('player summary picks nearest accepted Irish start and valid incoming offers',()=>{
  const matches=[{...game,at:at(3)},game,{...game,status:'invited',at:at(-1),alternatives:[at(2)]}]
  const summary=fixtureSummary(matches,'b',now)
  assert.equal(summary.length,2)
  assert.match(summary[0],/invitation/)
  assert.match(summary[1],/Anne.*19:00/)
  assert.equal(fixtureSummary(matches,'a',now).length,1)
  assert.deepEqual(fixtureSummary(matches,'c',now),[])
})
test('completed, cancelled and expired fixtures need no response',()=>{
  const active={...game,at:at(-1)}
  const result={...active,left:[0,80],confirmed:['a']}
  assert.deepEqual(fixtureSummary([result,{...active,status:'cancelled'},{...active,status:'invited'},
    {...result,confirmed:['a','b']}],'a',now),[])
  assert.deepEqual(fixtureSummary([active,result],'b',now),['Scoring is open for one match.','One result needs your confirmation.'])
})
