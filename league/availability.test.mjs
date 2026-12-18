import test from 'node:test'
import assert from 'node:assert/strict'
import {available,times,rankTimes} from '../availability.mjs'

const hours='0'.repeat(19)+'1'+'0'.repeat(148)
const slot=value=>({toMillis:()=>value})
const monday=Date.parse('2027-06-07T18:00:00Z')
const earlier=monday-3600000, later=monday+3600000
const invite={status:'invited',at:slot(earlier),alternatives:[slot(later),slot(monday)]}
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
