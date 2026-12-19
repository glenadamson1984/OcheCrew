import {test} from 'node:test'
import assert from 'node:assert/strict'
import {checkInOpen,checkInPatch,attendanceSummary} from './attendance.mjs'
const stamp=t=>({toMillis:()=>t}),start=Date.parse('2027-03-28T00:00Z')
const match={weeklyId:'w1',status:'accepted',players:['a','b'],names:['Sam','Sam'],at:stamp(start),confirmed:[]}
const arrival={uid:'a',booking:match.at,arrived:stamp(start+500)}
test('check-in is confined to the scheduled weekly room and actual participants',()=>{
  assert.equal(checkInOpen(match,'a',start-1),false)
  assert.equal(checkInOpen(match,'b',start),true)
  assert.equal(checkInOpen(match,'b',start+14400000),false)
  assert.equal(checkInOpen(match,'other',start),false)
  for(const change of [{weeklyId:null},{status:'invited'},{status:'cancelled'},{confirmed:['a','b']}])
    assert.equal(checkInOpen({...match,...change},'a',start),false)
})
test('server timestamps are requested only once per player and accepted booking',()=>{
  const marker=Symbol(),factory=()=>marker
  assert.deepEqual(checkInPatch(match,match,'a',null,start,factory),{booking:match.at,arrived:marker})
  assert.equal(checkInPatch(match,match,'a',arrival,start+1000,factory),null)
  const later={...match,at:stamp(start+3600000)}
  assert.throws(()=>checkInPatch(later,match,'a',arrival,start+3600000,factory))
  assert.throws(()=>checkInPatch({...match,weeklyId:'w2'},match,'a',null,start,factory))
  assert.equal(checkInPatch(later,later,'a',arrival,start+3600000,factory).booking,later.at)
})
test('review distinguishes identical names and excludes stale, premature or future evidence',()=>{
  const review=rows=>attendanceSummary(match,rows,start+900000).map(r=>r.arrival)
  assert.deepEqual(review([arrival]),[start+500,null])
  for(const data of [{uid:'x'},{arrived:stamp(start-1)},{arrived:stamp(start+900001)},{booking:stamp(start-1)}])
    assert.deepEqual(review([{...arrival,...data}]),[null,null])
  assert.deepEqual(attendanceSummary({...match,status:'cancelled'},[arrival],start+900000),[])
})
