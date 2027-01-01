import test from 'node:test'
import assert from 'node:assert/strict'
import {profileLines,bookingLines} from './signup.mjs'

const now=Date.UTC(2027,0,1)
function game(day,name,status='accepted'){
  return {players:['rival','new'],names:[name,'Applicant'],at:{toMillis:()=>now+day*86400000},status}
}
test('pending and cancelled offers do not establish a first match',()=>{
  const lines=bookingLines('new',[game(-1,'Old','invited'),game(2,'Cancelled','cancelled'),
    game(1,'Pending','invited'),game(0,'Another','cancelled')],now)
  assert.equal(lines.length,2)
  assert.match(lines[0],/No accepted/)
  assert.match(lines[1],/Pending · Not booked/)
})
test('first accepted and next booked matches include other hosts and exclude unrelated games',()=>{
  const result=bookingLines('new',[game(4,'Later'),game(3,'Next'),{...game(-2,'First'),confirmed:['new','rival']},
    {...game(-3,'Other'),players:['a','b']}],now)
  assert.equal(result.length,2)
  assert.match(result[0],/First · Result confirmed/)
  assert.match(result[1],/Next booking .*Next/)
  assert.equal(bookingLines('new',[game(1,'Soon')],now).length,1)
})
test('playing hours stay within their Irish weekday',()=>{
  const hours='0'.repeat(22)+'111'+'0'.repeat(142)+'1'
  assert.deepEqual(profileLines({level:'Pub player',ageBand:'35–44',hours}),
    ['Pub player · Age 35–44','Mon · 22:00–24:00','Tue · 00:00–01:00','Sun · 23:00–24:00'])
})
