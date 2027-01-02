import test from 'node:test'
import assert from 'node:assert/strict'
import {pairingCards} from '../availability.mjs'
import {invitationTimeIssue,available,repeatedIrishHour,times,moveTimes,reservedTimes,rankTimes,suggestExtras,quickStart,overlaps,weeklyBooked,weeklySlots,pairingPrompts,sharedWelcomeTimes,welcomeSlots,lastWeeklyOffer} from '../availability.mjs'

const hours='0'.repeat(19)+'1'+'0'.repeat(148)
const slot=value=>({toMillis:()=>value})
const monday=Date.parse('2027-06-07T18:00:00Z')
const earlier=monday-3600000, later=monday+3600000
test('welcome offers use both weekly calendars, Irish time and reservations from either player',()=>{
  const all='1'.repeat(168),week=7*24*3600000
  assert.deepEqual(welcomeSlots(all,hours,[],earlier),[monday,monday+week])
  assert.deepEqual(welcomeSlots(hours,'0'.repeat(168),[],earlier),[])
  const invite={status:'invited',at:slot(monday),alternatives:[slot(monday+week)]}
  assert.deepEqual(welcomeSlots(all,hours,[invite],earlier),[])
  assert.deepEqual(welcomeSlots(all,hours,[{...invite,status:'accepted'}],earlier),[monday+week])
  assert.deepEqual(welcomeSlots(all,all,[],earlier),[monday,monday+5*3600000,monday+29*3600000])
})
const invite={status:'invited',at:slot(earlier),alternatives:[slot(later),slot(monday)]}
test('out-of-week choices never appear or block the next week across Irish clock changes',()=>{
  for(const [weekOf,end] of [['2027-03-22','2027-03-28T23:00Z'],['2027-10-25','2027-11-01T00:00Z']]){
    const midnight=Date.parse(end),last=midnight-3600000,now=last-7200000
    const options=[slot(last),slot(midnight),slot(midnight+3600000)]
    const offer={weeklyId:'weekly',weekOf,status:'invited',at:slot(now),alternatives:options}
    assert.deepEqual(rankTimes(offer,'1'.repeat(168),[],now).map(t=>t.at),[last])
    assert.deepEqual(times(offer,last),[])
    const game={...offer,status:'accepted',move:{by:'a',options}}
    assert.deepEqual(moveTimes(game,now),[last])
    assert.deepEqual(reservedTimes(game,now,'a'),[now,last])
    assert.deepEqual(reservedTimes(game,now,'b'),[now])
    assert.deepEqual(moveTimes({...game,weeklyId:null},now),[last,midnight,midnight+3600000])
  }
})
test('last new weekly slot follows Irish clock changes without closing existing offers early',()=>{
  for(const [weekOf,last] of [['2027-03-22','2027-03-28T21:59Z'],['2027-10-25','2027-10-31T22:59Z']]){
    const cutoff=Date.parse(last)
    assert.equal(lastWeeklyOffer(weekOf),cutoff)
    const pair={id:'round',weekOf,players:['a','b'],names:['Amy','Ben'],at:slot(cutoff+60000)}
    assert.deepEqual(weeklySlots(pair,'1'.repeat(168),[],cutoff),[cutoff+60000])
    assert.deepEqual(weeklySlots(pair,'1'.repeat(168),[],cutoff+1),[])
    const prompt=(now,fixtures=[])=>pairingPrompts([pair],'b',hours,fixtures,now)[0]
    assert.match(prompt(cutoff),/Choose a time.*Send new offers by .*22:59/)
    assert.doesNotMatch(prompt(cutoff-86400001),/Send new offers/)
    const offer={...pair,status:'invited',weeklyId:'round'}
    assert.match(prompt(cutoff+1,[offer]),/Accept before this time/)
    assert.doesNotMatch(prompt(cutoff+1,[offer]),/Send new offers/)
    assert.doesNotMatch(pairingPrompts([pair],'a',hours,[offer],cutoff)[0],/Accept before/)
    assert.match(prompt(cutoff-7200000,[{...offer,alternatives:[slot(cutoff-3540000)]}]),
      /Earliest offer .*22:00.*Last option expires at .*23:00/)
    assert.match(prompt(cutoff+1),/No new start times/)
    assert.match(prompt(cutoff+1,[{...pair,status:'invited',weeklyId:'round'}]),/Reply to invitation/)
  }
})
test('player dashboard shows current and upcoming pairings including pending invitations',()=>{
  const pair={id:'round1',players:['a','b'],names:['One','Two'],weekOf:'2027-06-07',at:slot(monday)}
  const old={...pair,weekOf:'2027-05-31'}
  const fixtures=[{...invite,players:pair.players,weeklyId:pair.id,weekOf:pair.weekOf}]
  assert.equal(pairingPrompts([pair],'a',hours,[{...fixtures[0],weeklyId:undefined}],earlier).length,1)
  assert.match(pairingPrompts([pair],'a',hours,fixtures,earlier)[0],/View sent invitation/)
  assert.match(pairingPrompts([pair],'b',hours,fixtures,earlier)[0],/Reply to invitation/)
  assert.deepEqual(pairingPrompts([pair],'c',hours,[],earlier),[])
  const prompts=pairingPrompts([old,pair],'a',hours,[],earlier)
  assert.equal(prompts.length,1)
  assert.match(prompts[0],/Two · Suggested/)
  assert.match(pairingPrompts([pair],'b',hours,[],later)[0],/One · Choose a time/)
})
test('dashboard links only the matching weekly document, including reversed counteroffers',()=>{
  const pair={id:'round1',players:['a','b'],names:['One','Two'],weekOf:'2027-06-07',at:slot(monday)}
  const booking={...invite,players:['b','a'],fixtureId:'wk_round1',weeklyId:pair.id,weekOf:pair.weekOf}
  const card=patch=>pairingCards([pair],'a',hours,[{...booking,...patch}],earlier)[0]
  assert.equal(card({}).href,'matches.html#fixture=wk_round1')
  assert.equal(card({}).pairHref,null)
  const unbooked=id=>pairingCards([{...pair,id}],'a',hours,[],earlier)[0]
  assert.equal(unbooked(pair.id).pairHref,'matches.html#pair=round1')
  for(const id of ['','a#fixture=other','a&b','x'.repeat(46)])assert.equal(unbooked(id).pairHref,null)
  assert.match(card({}).text,/Reply to invitation/)
  for(const patch of [{fixtureId:'friendly'},{weeklyId:undefined},{players:['a','c']},{weekOf:'2027-05-31'},{status:'cancelled'}])
    assert.equal(card(patch).href,null)
})
test('expired weekly invitations prompt the existing players to resolve them before rebooking',()=>{
  const pair={id:'round1',players:['a','b'],names:['One','Two'],weekOf:'2027-06-07',at:slot(later)}
  const offer={players:['b','a'],weeklyId:pair.id,weekOf:pair.weekOf,status:'invited',at:slot(monday)}
  const prompt=(uid,patch={},now=monday)=>pairingPrompts([pair],uid,'1'.repeat(168),[{...offer,...patch}],now)[0]
  assert.match(prompt('a'),/Invitation expired · Suggest another time/)
  assert.match(prompt('b'),/Withdraw it/)
  assert.match(prompt('a',{alternatives:[slot(later)]}),/Reply to invitation/)
  assert.match(prompt('a',{},lastWeeklyOffer(pair.weekOf)+1),/No new start times/)
  for(const patch of [{status:'cancelled'},{weekOf:'2027-05-31'},{players:['b','c']}])
    assert.match(prompt('a',patch),/Suggested/)
  assert.equal(weeklyBooked(pair,'a',[offer],monday),false)
})
test('returning players see review help from 15 minutes until play or the Irish deadline',()=>{
  const pair={id:'r1',players:['a','b'],names:['One','Two'],weekOf:'2027-06-07'}
  const game={...pair,weeklyId:pair.id,at:slot(monday),status:'accepted',visits:[],confirmed:[],left:[501,501]}
  for(const uid of pair.players){
    for(const move of [undefined,{by:'a',options:[slot(later)]}]){
      const prompt=(now,patch={})=>pairingPrompts([pair],uid,hours,[{...game,move,...patch}],now)
      assert.doesNotMatch(prompt(monday+899999)[0],/admin review/)
      assert.match(prompt(monday+900000)[0],/19:00.*admin review.*No automatic forfeit/)
      assert.doesNotMatch(pairingPrompts([pair],uid,hours,[game],later,'wk_r1')[0],/admin review/)
      assert.doesNotMatch(prompt(later,{visits:[0]})[0],/admin review/)
      assert.deepEqual(prompt(Date.parse('2027-06-13T23:00Z')),[])
    }
  }
})
test('weekly prompts distinguish offers, agreed times and pending changes in Irish time',()=>{
  const pair={id:'r1',players:['a','b'],names:['One','Two'],weekOf:'2027-06-07'}
  const game={...pair,weeklyId:pair.id,at:slot(monday),status:'accepted',visits:[],confirmed:[],left:[501,501]}
  const line=(patch,uid='a')=>pairingPrompts([pair],uid,hours,[{...game,...patch}],earlier)[0]
  const move={by:'a',options:[slot(later+3600000),slot(earlier),slot(later)]}
  assert.match(line({move}),/Still booked for .*19:00.*Earliest proposed change .*20:00.*Waiting for a reply/)
  assert.match(line({move},'b'),/Still booked for .*19:00.*20:00.*Review new times/)
  assert.match(line({status:'invited',at:slot(later),alternatives:[slot(monday)]},'b'),/Earliest offer .*19:00.*Reply to invitation/)
  assert.doesNotMatch(line({move:{by:'a',options:[slot(earlier),slot(monday+7*86400000)]}}),/proposed change/)
})
test('dashboard keeps the published division and uses only the linked weekly booking',()=>{
  const pair={id:'r1',group:'Cork · Blue',players:['a','b'],names:['One','Two'],weekOf:'2027-06-07',at:slot(monday)}
  const game={players:['b','a'],weeklyId:pair.id,weekOf:pair.weekOf,at:slot(monday),status:'accepted',visits:[],confirmed:[],left:[501,501]}
  const line=change=>pairingPrompts([pair],'a',hours,[{...game,weeklyId:null},{...game,...change}],earlier)[0]
  assert.match(line({}),/^Cork · Blue · Week of 2027-06-07 · Two · .*View booking$/)
  assert.match(line({confirmed:['a','b'],left:[0,30]}),/Check recorded visits$/)
  assert.match(line({confirmed:['a','b'],left:[0,501],visits:[180,0,180,0,141]}),/View confirmed result$/)
  for(const patch of [{weeklyId:'different'},{players:['a','c']},{status:'cancelled'},{at:slot(monday+7*86400000)}])
    assert.match(line(patch),/Choose a time together|Suggested/)
})
test('weekly review promotes free shared alternatives and respects changed hours and Irish dates',()=>{
  const all='1'.repeat(168),tomorrow=monday+86400000
  const pair={weekOf:'2027-06-07',at:slot(monday),alternatives:[slot(later),slot(tomorrow)]}
  assert.deepEqual(weeklySlots(pair,all,[],earlier),[monday,later,tomorrow])
  assert.deepEqual(weeklySlots(pair,hours,[],earlier),[monday])
  assert.deepEqual(weeklySlots(pair,all,[{status:'accepted',at:slot(monday+60000)}],earlier),[tomorrow])
  assert.deepEqual(weeklySlots(pair,all,[],monday),[later,tomorrow])
  assert.deepEqual(weeklySlots({...pair,alternatives:undefined},all,[],earlier),[monday])
  assert.deepEqual(weeklySlots({...pair,weekOf:'2027-06-14'},all,[],earlier),[])
})
test('weekly suggestions recognise the Irish week, alternative times and completed games',()=>{
  const pair={id:'round1',players:['a','b'],weekOf:'2027-06-07'}
  const first=Date.parse('2027-06-06T23:00:00Z')
  const match={...pair,weeklyId:pair.id,at:slot(first-3600000),status:'invited',confirmed:[]}
  const booked=changes=>weeklyBooked(pair,'b',[{...match,...changes}],first-7200000)
  assert.equal(booked({}),false)
  assert.equal(booked({weeklyId:'other',at:slot(first)}),false)
  assert.equal(booked({weeklyId:undefined,at:slot(first)}),false)
  assert.equal(booked({alternatives:[slot(first)]}),true)
  assert.equal(booked({status:'cancelled',at:slot(first)}),false)
  assert.equal(booked({players:['a','c'],at:slot(first)}),false)
  assert.equal(booked({status:'accepted',at:slot(first),confirmed:['a','b']}),true)
  assert.equal(booked({at:slot(first+7*86400000)}),false)
})
test('quick rematches release expired offers and finished legs but protect ongoing play',()=>{
  assert.deepEqual(times(invite,monday),[later])
  const live={status:'accepted',at:slot(monday),confirmed:['a']}
  assert.ok(overlaps(times(live,monday+1),quickStart(monday+1)))
  assert.deepEqual(times({...live,confirmed:['a','b']},monday+1),[])
})
test('quick starts leave three minutes to accept and protect the whole playing hour',()=>{
  assert.equal(quickStart(monday),monday+180000)
  const at=quickStart(monday+1000)
  assert.equal(at,monday+240000)
  assert.ok(overlaps([monday],at))
  assert.ok(overlaps([later],at))
  assert.equal(overlaps([at+3600000],at),false)
  const [choice]=rankTimes({status:'invited',at:slot(at)},hours,new Set([later]),monday)
  assert.equal(choice.fits,false)
  assert.equal(choice.busy,true)
})
test('alternative suggestions favour distinct Irish dates and never duplicate the primary time',()=>{
  const midnight=Date.parse('2027-06-07T23:00:00Z')
  const next=midnight+86400000
  assert.deepEqual(suggestExtras(monday,[monday,later,midnight,next]),[midnight,next])
  assert.deepEqual(suggestExtras(monday,[later,later,midnight]),[midnight,later])
  assert.deepEqual(suggestExtras(monday,[monday]),[])
  assert.deepEqual(suggestExtras(monday,[midnight,midnight+3600000,next],[midnight]),[next])
  assert.deepEqual(suggestExtras(monday,[midnight,later],[midnight]),[later])
  assert.deepEqual(suggestExtras(monday,[next],[midnight,later]),[])
})
test('new hourly offers skip both repeated Irish hours while existing bookings keep their instant',()=>{
  const first=Date.parse('2027-10-31T00:00Z'),hour=3600000,now=first-hour
  const all='1'.repeat(168),second=first+hour,after=second+hour
  assert.deepEqual([now,first,second,after].map(repeatedIrishHour),[false,true,true,false])
  assert.equal(welcomeSlots(all,all,[],now)[0],after)
  const pair={weekOf:'2027-10-25',at:slot(first),alternatives:[slot(second),slot(after)]}
  assert.deepEqual(weeklySlots(pair,all,[],now),[after])
  for(const at of [first,second])assert.deepEqual(times({status:'accepted',at:slot(at)},now),[at])
  assert.equal(repeatedIrishHour(Date.parse('2027-03-28T01:00Z')),false)
})
test('Irish saved hours use local time through winter and summer',()=>{
  assert.equal(available(hours,monday),true)
  assert.equal(available(hours,Date.parse('2027-01-04T19:00:00Z')),true)
  assert.equal(available(hours,later),false)
})
test('invites prioritise overlap, then unbooked alternatives and skip elapsed slots',()=>{
  assert.deepEqual(rankTimes(invite,hours,new Set(),0).map(c=>c.at),[monday,earlier,later])
  assert.deepEqual(rankTimes(invite,hours,new Set([monday]),earlier),[
    {at:later,fits:false,busy:false},{at:monday,fits:true,busy:true}
  ])
  assert.deepEqual(rankTimes(invite,hours,new Set(),later),[])
})
test('only the chosen slot stays reserved and legacy invitations still work',()=>{
  assert.deepEqual(times({status:'invited',at:slot(monday)}),[monday])
  assert.deepEqual(times({...invite,status:'accepted',at:slot(later)}),[later])
  assert.deepEqual(times({...invite,status:'cancelled'}),[])
})

test('editing a welcome offer keeps all shared hours and excludes the guest’s other bookings',()=>{
  const all='1'.repeat(168)
  const evenings='0'.repeat(19)+'111'+'0'.repeat(146)
  const week=7*24*3600000
  const busy={players:['guest','other'],status:'accepted',at:slot(later)}
  const choices=sharedWelcomeTimes(all,evenings,[busy],earlier,['host','guest'])
  assert.deepEqual(choices,[monday,later+3600000,monday+week,later+week,later+3600000+week])
  assert.deepEqual(suggestExtras(monday+week,choices),[monday,later+3600000])
  assert.deepEqual(welcomeSlots(all,evenings,[busy],earlier,['host','guest']),[monday,monday+week,later+3600000])
})

test('rechecking a confirmed offer catches elapsed times and newly reserved alternatives',()=>{
  const choices=[monday,later]
  const booking={status:'accepted',at:slot(later+60000)}
  assert.equal(invitationTimeIssue(choices,[],'host',earlier),'')
  assert.match(invitationTimeIssue(choices,[],'host',monday),/passed/)
  assert.match(invitationTimeIssue(choices,[booking],'host',earlier),/overlaps/)
  assert.equal(invitationTimeIssue(choices,[{...booking,status:'cancelled'}],'host',earlier),'')
  assert.match(invitationTimeIssue([monday,monday],[],'host',earlier),/different/)
})
