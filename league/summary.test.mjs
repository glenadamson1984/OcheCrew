import test from 'node:test'
import assert from 'node:assert/strict'
import {fixtureActions,weeklyOffers} from '../availability.mjs'
import {fixtureSummary,reviewAfter,weeklyAction,closedOffer,bookingReview,protectsOpeningVisit} from '../availability.mjs'

const now=Date.parse('2027-06-07T17:00:00Z')
const at=h=>({toMillis:()=>now+h*3600000})
const game={players:['a','b'],names:['Anne','Ben'],status:'accepted',at:at(1),left:[501,501],confirmed:[]}
test('missing confirmation data cannot imply a missed start during admin review',()=>{
  const match={...game,weeklyId:'week',weekOf:'2027-06-07',visits:[],confirmed:null}
  assert.equal(reviewAfter(match),null)
  assert.deepEqual(bookingReview(match,now+8*86400000,String),['Booked · '+match.at.toMillis()])
})
test('weekly shortcuts reflect whose reply is needed and never target friendlies',()=>{
  const action=(patch,uid='a')=>weeklyAction({...game,weeklyId:'week',...patch},uid,now)
  assert.equal(action({weeklyId:null}),null)
  assert.equal(action({},'other'),null)
  assert.equal(action({status:'cancelled'}),null)
  assert.equal(action({status:'invited'},'b'),'Reply to invitation')
  assert.equal(action({status:'invited'}),'View sent invitation')
  assert.equal(action({status:'invited',at:at(-1)}),'View expired invitation')
  assert.equal(action({status:'invited',at:at(-1),alternatives:[at(2)]},'b'),'Reply to invitation')
  assert.equal(action({move:{by:'b',options:[at(3)]}}),'Review new times')
  assert.equal(action({move:{by:'a',options:[at(3)]}}),'View booking')
  assert.equal(action({at:at(-1)}),'Go to scoring')
  assert.equal(action({at:at(-1),visits:[179],left:[322,501]}),'Check recorded visits')
  assert.equal(action({left:[0,100]}),'Review score')
  const finish={left:[0,501],visits:[180,0,180,0,141]}
  assert.equal(action({...finish,confirmed:['a']}),'View pending result')
  assert.equal(action({...finish,confirmed:['b','a']}),'View confirmed result')
  for(const patch of [{confirmed:['a','b']},{visits:[],confirmed:['b']},
    {...finish,confirmed:['a','a']},{...finish,confirmed:['a','other']}]){
    assert.equal(action(patch),'Check result confirmations')
  }
})
test('weekly review grace period follows the accepted booking and ignores unaccepted changes',()=>{
  const match={...game,weeklyId:'w',visits:[],move:{options:[at(2)]}}
  assert.equal(reviewAfter(match),now+75*60000)
  assert.equal(reviewAfter({...match,at:at(2),prior:[at(1)]}),now+135*60000)
  for(const patch of [{weeklyId:null},{status:'invited'},{status:'cancelled'},{visits:[0]},{confirmed:['a']}])
    assert.equal(reviewAfter({...match,...patch}),null)
})
test('weekly cards show only distinct future options in the assigned Irish week',()=>{
  const match={...game,weeklyId:'one',weekOf:'2027-06-07',visits:[],confirmed:[]}
  const options=[at(3),at(1),at(3),at(0),at(168)]
  const expected=[at(1).toMillis(),at(3).toMillis()]
  const offer={...match,status:'invited',at:at(-1),alternatives:options}
  const move={...match,move:{by:'a',options}}
  assert.deepEqual(weeklyOffers(offer,'a',now),expected)
  assert.deepEqual(weeklyOffers(move,'b',now),expected)
  assert.deepEqual(weeklyOffers(move,'a',expected[0]),expected.slice(1))
  assert.deepEqual(weeklyOffers(offer,'other',now),[])
  for(const patch of [{status:'cancelled'},{visits:[60]},{weeklyId:null},{move:{by:'other',options}}])
    assert.deepEqual(weeklyOffers({...move,...patch},'a',now),[])
})
test('only the recipient sees a live rearrangement prompt before scoring',()=>{
  const request={...game,move:{by:'a',options:[at(-1),at(2)]}}
  const prompted=(uid,m)=>fixtureSummary([m],uid,now).some(line=>line.includes('rearrangement'))
  assert.ok(prompted('b',request))
  assert.ok(!prompted('a',request))
  assert.ok(!prompted('b',{...request,visits:[0]}))
  assert.ok(!prompted('b',{...request,move:{by:'a',options:[at(-1)]}}))
})
test('player actions open a single booking or the active list when the target is ambiguous',()=>{
  const invite={...game,status:'invited',fixtureId:'welcome'}
  const href=(...matches)=>fixtureActions(matches,'b',now)[0]?.href
  assert.equal(href(invite),'matches.html#fixture=welcome')
  assert.equal(href(invite,{...invite,fixtureId:'other'}),'matches.html#active')
  assert.equal(href({...invite,fixtureId:'wrong#target'}),'matches.html#active')
  assert.equal(href({...invite,fixtureId:'wk_round'}),'matches.html#active')
  assert.equal(href({...invite,fixtureId:'wk_round',weeklyId:'round',weekOf:'2027-06-07'}),'matches.html#fixture=wk_round')
  assert.equal(href({...game,fixtureId:'later',at:at(3)},{...game,fixtureId:'soon'}),'matches.html#fixture=soon')
  assert.equal(fixtureActions([{...game,move:{by:'other',options:[at(2)]}}],'b',now).length,1)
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
test('admin review distinguishes offers, agreed times and unresolved weekly starts',()=>{
  const m={...game,weeklyId:'week',weekOf:'2027-06-07',visits:[],at:at(-1)}
  const end=Date.parse('2027-06-13T23:00Z')
  const review=(patch,time=now)=>bookingReview({...m,...patch},time,t=>String((t-now)/3600000))
  const invite={status:'invited',alternatives:[at(1),at(2)]}
  assert.deepEqual(review(invite),['Waiting for Ben (P2) to choose a time.',
    'Offered by Anne (P1) · -1 · passed','Offered by Anne (P1) · 1','Offered by Anne (P1) · 2'])
  assert.match(review(invite,end)[0],/No time agreed/)
  const lines=review({prior:[at(-4)],move:{by:'b',options:[at(2)]}})
  assert.deepEqual(lines.slice(0,2),['Previously booked · -4','Booked · -1'])
  assert.match(lines[2],/Ben .*has not changed/)
  assert.match(lines.at(-1),/does not establish a no-show/)
  assert.match(review({},end).at(-1),/No automatic forfeit/)
  assert.deepEqual(review({visits:[0]},end-1),['Booked · -1'])
  assert.match(review({visits:[0]},end).at(-1),/One visit remains/)
  assert.deepEqual(review({status:'cancelled'},end),['Fixture time · -1'])
})
test('unaccepted weekly offers stay open for counteroffers until the Irish week ends',()=>{
  const m={...game,status:'invited',weeklyId:'week',weekOf:'2027-10-25'}
  const end=Date.parse('2027-11-01T00:00Z')
  assert.equal(closedOffer(m,end-1),false)
  assert.equal(closedOffer(m,end),true)
  for(const patch of [{weeklyId:null},{status:'accepted'},{status:'cancelled'}])
    assert.equal(closedOffer({...m,...patch},end),false)
})
test('Irish summer midnight archives only weekly bookings with no recorded visit',()=>{
  const match={...game,weeklyId:'w',weekOf:'2027-06-07',visits:[]}
  const end=Date.parse('2027-06-13T23:00Z')
  assert.equal(weeklyAction(match,'a',end-1),'Go to scoring')
  assert.equal(weeklyAction(match,'a',end),'Review missed start')
  assert.deepEqual(fixtureSummary([match],'a',end),[])
  for(const patch of [{visits:[0]},{weeklyId:null}]){
    assert.deepEqual(fixtureSummary([{...match,...patch}],'a',end),['Scoring is open for one match.'])
  }
})
test('undo cannot turn a started weekly match into a missed start at Irish midnight',()=>{
  for(const [weekOf,deadline] of [['2027-03-22','2027-03-28T23:00Z'],['2027-10-25','2027-11-01T00:00Z']]){
    const m={...game,weeklyId:'w',weekOf,visits:[0]}
    const end=Date.parse(deadline)
    assert.equal(protectsOpeningVisit(m,end-1),false)
    assert.equal(protectsOpeningVisit(m,end),true)
    assert.match(bookingReview(m,end,String).join(' '),/opening score/)
    for(const patch of [{visits:[0,60]},{visits:[]},{weeklyId:null},{status:'cancelled'}])
      assert.equal(protectsOpeningVisit({...m,...patch},end),false)
  }
})
test('each score warning opens its own fixture including invalid results already in history',()=>{
  const broken={...game,at:at(-1),visits:[179],left:[322,501],fixtureId:'one'}
  const weekly={...broken,weeklyId:'round',fixtureId:'wk_round',weekOf:'2027-06-07'}
  const unsigned={...game,at:at(-2),fixtureId:'two',left:[0,501],visits:[180,0,180,0,141],confirmed:['a','a']}
  const lines=fixtureActions([broken,weekly,broken,unsigned],'a',now)
  assert.deepEqual(lines.map(l=>l.href),['one','wk_round','two'].map(id=>'matches.html#fixture='+id))
  assert.ok(lines.every(l=>l.text.includes('Ben')))
  assert.match(lines[2].text,/confirmations/)
  assert.equal(fixtureActions([{...weekly,fixtureId:'wrong'}],'a',now)[0].href,'matches.html#active')
  assert.deepEqual(fixtureActions([broken,weekly,unsigned],'other',now),[])
})
test('the player summary flags invalid sign-offs without prompting play or hiding other games',()=>{
  const won={...game,at:at(-1),left:[0,501],visits:[180,0,180,0,141],confirmed:['b','a']}
  const summary=(...docs)=>fixtureSummary(docs,'a',now)
  assert.deepEqual(summary(won),[])
  for(const invalid of [{...won,confirmed:['b','b']},{...won,confirmed:['other']},
    {...game,at:at(-1),visits:[],confirmed:['a']}]){
    const lines=summary(invalid,invalid,won)
    assert.equal(lines.length,1)
    assert.match(lines[0],/Check result confirmations/)
    assert.match(summary(invalid,{...won,confirmed:['b']})[1],/needs your confirmation/)
  }
  assert.match(summary({...won,visits:[501]})[0],/Check the recorded visits/)
})
test('closed weekly offers do not prompt a reply even with a stray future alternative',()=>{
  const offer={...game,status:'invited',weeklyId:'week',weekOf:'2027-05-31',alternatives:[at(2)]}
  assert.deepEqual(fixtureSummary([offer],'b',now),[])
})
test('completed, cancelled and expired fixtures need no response',()=>{
  const active={...game,at:at(-1)}
  assert.deepEqual(fixtureSummary([{...active,visits:[179],left:[322,501]}],'a',now),
    ['Scoring paused. Check the recorded visits in My fixtures.'])
  const result={...active,left:[0,80],confirmed:['a']}
  assert.deepEqual(fixtureSummary([result,{...active,status:'cancelled'},{...active,status:'invited'},
    {...result,confirmed:['a','b']}],'a',now),[])
  assert.deepEqual(fixtureSummary([active,result],'b',now),['Scoring is open for one match.','One result needs your confirmation.'])
})
