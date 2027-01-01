import test from 'node:test'
import assert from 'node:assert/strict'
import {rearrange,bookingKey,counterTimes,checkBookingUpdate} from '../rearrange.mjs'
import {weekBounds,reservedTimes,times} from '../availability.mjs'
import {fixtureReservations} from './round.mjs'
test('weekly alternatives respect both Irish clock changes and the exclusive end',()=>{
  for(const [weekOf,hours] of [['2027-03-22',167],['2027-10-25',169]]){
    const [start,end]=weekBounds(weekOf)
    assert.equal(end-start,hours*3600000)
    const match={...m,weekOf,weeklyId:'weekly',at:stamp(start+hour)}
    const propose=at=>rearrange(match,'a','propose',[at],[],start-2*hour,stamp)
    assert.throws(()=>propose(start-1))
    assert.ok(propose(start))
    assert.ok(propose(end-1))
    assert.throws(()=>propose(end))
  }
})
const stamp=t=>({toMillis:()=>t}),hour=3600000
const m={status:'accepted',players:['a','b'],at:stamp(hour),visits:[],confirmed:[]}
test('counteroffers replace only the original invitation and stay in its Irish week',()=>{
  const weekOf='2027-03-22',[start,end]=weekBounds(weekOf)
  const invite={...m,status:'invited',weeklyId:'p',weekOf,at:stamp(start+hour/2),alternatives:[stamp(start+2*hour)]}
  const send=(values,others=[],uid='b')=>counterTimes(invite,uid,values,others,start-1000,stamp)
  const result=send([start,start+hour,end-hour])
  assert.equal(result.at.toMillis(),start)
  assert.deepEqual(result.alternatives.map(t=>t.toMillis()),[start+hour,end-hour])
  for(const values of [[],[start,start],[end],[start-1],[start+2*hour],[start+hour/2],[start,start+hour,start+3*hour,end-hour]])
    assert.throws(()=>send(values))
  assert.throws(()=>send([start],[],'a'))
  assert.throws(()=>send([start],[{...m,at:stamp(start+hour/2)}]))
})
const change=(match,user,action,values=[],others=[])=>rearrange(match,user,action,values,others,0,stamp)
const proposed={...m,...change(m,'a','propose',[2*hour,3*hour])}
test('a stale booking cannot cross fixture types, weeks or revised time histories',()=>{
  const weekly={...m,weeklyId:'one',weekOf:'2027-03-22',prior:[stamp(100)]}
  for(const patch of [{weeklyId:null},{weeklyId:'two'},{weekOf:'2027-03-29'},{prior:[stamp(101)]}])
    assert.notEqual(bookingKey(weekly),bookingKey({...weekly,...patch}))
  assert.equal(bookingKey(weekly),bookingKey({...weekly,prior:[stamp(100)]}))
})
test('a competing incoming friendly cannot deadlock weekly acceptance, but booked or sent offers still block it',()=>{
  const weekOf='2027-03-22',[start]=weekBounds(weekOf)
  const at=stamp(start+hour)
  const weekly={id:'wk_one',data:()=>({...m,status:'invited',weeklyId:'one',weekOf,at})}
  const accept=(status,players)=>checkBookingUpdate(weekly,{status:'accepted',at},'b',
    [weekly,{id:'friend',data:()=>({...m,status,players,at:stamp(start+hour+1000)})}],start)
  assert.doesNotThrow(()=>accept('invited',['c','b']))
  assert.throws(()=>accept('accepted',['c','b']),/free/)
  assert.throws(()=>accept('invited',['b','c']),/free/)
})
test('a competing invitation can coexist with accepting a move until either booking is agreed',()=>{
  const incoming={...m,players:['c','b'],status:'invited',at:stamp(2*hour)}
  const current={id:'one',data:()=>proposed}
  const accept=other=>change(proposed,'b','accept',[2*hour],[other])
  const patch=accept(incoming)
  const retry=other=>checkBookingUpdate(current,patch,'b',[current,{id:'other',data:()=>other}],0)
  assert.doesNotThrow(()=>retry(incoming))
  for(const conflict of [{...incoming,status:'accepted'},{...incoming,players:['b','c']}]){
    assert.throws(()=>accept(conflict),/free/)
    assert.throws(()=>retry(conflict),/free/)
  }
  assert.throws(()=>change(m,'b','propose',[2*hour],[incoming]),/free/)
})
test('transaction retries recheck times and other reservations without blocking scoring or dismissal',()=>{
  const current={id:'one',data:()=>proposed}
  const clash={id:'two',data:()=>({...m,at:stamp(2*hour+1000)})}
  const check=(patch,now,others=[])=>checkBookingUpdate(current,patch,'b',[current,...others],now)
  const accept={at:stamp(2*hour)}
  check(accept,2*hour-1)
  assert.throws(()=>check(accept,2*hour),/future/)
  assert.throws(()=>check(accept,0,[clash]),/free/)
  assert.throws(()=>check({move:{options:[stamp(2*hour),stamp(3*hour)]}},2*hour),/future/)
  check({move:null},4*hour,[clash])
  check({visits:[60]},4*hour,[clash])
})
test('only the proposer reserves alternatives and the original time remains booked for both',()=>{
  assert.deepEqual(times(proposed),[hour])
  assert.deepEqual(reservedTimes(proposed,0,'a'),[hour,2*hour,3*hour])
  assert.deepEqual(reservedTimes(proposed,0,'b'),[hour])
  assert.deepEqual(reservedTimes(proposed,2*hour,'a'),[hour,3*hour])
  const reserved=fixtureReservations([proposed])
  assert.deepEqual([...reserved.get('a')],[hour,2*hour,3*hour])
  assert.deepEqual([...reserved.get('b')],[hour])
  assert.throws(()=>change(m,'a','propose',[2*hour],[proposed]))
  assert.doesNotThrow(()=>change(m,'b','propose',[2*hour],[proposed]))
  for(const patch of [{move:null},{visits:[0]}])
    assert.deepEqual(reservedTimes({...proposed,...patch},0,'a'),[hour])
  assert.deepEqual(reservedTimes({...proposed,status:'cancelled'},0,'a'),[])
})
test('a request holds the original booking until the opponent accepts one option',()=>{
  assert.notEqual(bookingKey(m),bookingKey(proposed))
  assert.equal(proposed.at,m.at)
  assert.deepEqual(change(proposed,'b','dismiss'),{move:null})
  assert.deepEqual(change(proposed,'a','dismiss'),{move:null})
  const counter={...proposed,...change(proposed,'b','propose',[4*hour])}
  assert.throws(()=>change(counter,'b','accept',[2*hour]))
  const accepted={...counter,...change(counter,'a','accept',[4*hour])}
  assert.equal(accepted.at.toMillis(),4*hour)
  assert.deepEqual(accepted.prior,[m.at])
  assert.equal(accepted.move,null)
  assert.deepEqual(accepted.players,m.players)
})
test('reject stale, self-approved, clashing, unauthorised and invalid changes',()=>{
  for(const patch of [{visits:[0]},{confirmed:['a']},{status:'cancelled'},{status:'invited'}])
    assert.throws(()=>change({...proposed,...patch},'b','accept',[2*hour]))
  for(const user of ['a','other'])assert.throws(()=>change(proposed,user,'accept',[2*hour]))
  for(const values of [[],[0],[hour],[2,2],[1,2,3,4],[Infinity]])
    assert.throws(()=>change(m,'a','propose',values))
  assert.throws(()=>change(proposed,'b','accept',[4*hour]))
  assert.throws(()=>change(proposed,'b','accept',[2*hour],[{...m,at:stamp(2*hour+1)}]))
})

test('a proposal cannot echo incoming times or resend the same active options',()=>{
  assert.throws(()=>change(proposed,'b','propose',[4*hour,2*hour]),/Use Accept/)
  assert.throws(()=>change(proposed,'a','propose',[3*hour,2*hour]),/already proposed/)
  assert.throws(()=>rearrange(proposed,'a','propose',[3*hour],[],2*hour,stamp),/already proposed/)
  const edit=change(proposed,'a','propose',[2*hour,4*hour])
  assert.deepEqual(edit.move.options.map(t=>t.toMillis()),[2*hour,4*hour])
  assert.equal(change(proposed,'b','accept',[2*hour]).at.toMillis(),2*hour)
})
