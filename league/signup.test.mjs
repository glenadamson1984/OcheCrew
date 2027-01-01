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
  const result=bookingLines('new',[game(4,'Later'),game(3,'Next'),{...game(-2,'First'),visits:[180,60,180,60,141],left:[0,381],confirmed:['new','rival']},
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

import {playerHistory} from './signup.mjs'
test('admin history counts only valid confirmed legs and identifies the player on either side',()=>{
  const win={...game(-2,'Lost'),visits:[180,60,180,60,141],left:[0,381],confirmed:['rival','new']}
  const fixtures=[win,{...win,players:['new','rival'],names:['Applicant','Other'],at:game(-1).at},
    game(1,'Offer','invited'),game(0,'Gone','cancelled'),{...win,left:[0,400]},
    {...win,players:['someone','else']}]
  const {summary,entries}=playerHistory('new',fixtures,now)
  assert.match(summary[0],/1 won · 1 lost .*Best checkout 141/)
  assert.equal(entries.length,5)
  assert.match(entries[0],/Invitation received/)
  assert.match(entries[1],/Cancelled/)
  assert.match(entries[2],/Won · 167.0 points per visit vs Other/)
  assert.match(entries[3],/Lost · 60.0/)
  assert.match(entries[4],/Excluded/)
  assert.deepEqual(playerHistory('new',[],now).summary,['No confirmed legs yet.'])
})
test('form compares the latest five confirmed legs to the preceding five',()=>{
  const games=Array.from({length:10},(_,i)=>({...game(i-11,'Other'),
    players:i>=5?['new','rival']:['rival','new'],confirmed:['rival','new'],
    visits:[180,60,180,60,141],left:[0,381]}))
  const {summary}=playerHistory('new',games.reverse(),now)
  assert.match(summary[1],/Last 5 confirmed legs · 5 wins · 167.0/)
  assert.match(summary[2],/Previous 5 · 0 wins · 60.0/)
})
