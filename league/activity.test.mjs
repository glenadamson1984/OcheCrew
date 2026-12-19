import test from 'node:test'
import assert from 'node:assert/strict'
import {weeklyActivity} from './activity.mjs'

const included=new Set(['a','b','c'])
const now=Date.parse('2027-03-28T22:59:59Z')
function leg(id,players=['a','b'],weekOf='2027-03-22',change={}){
  return {id:'wk_'+id,data:()=>({players,weekOf,weeklyId:id,status:'accepted',
    at:{toMillis:()=>Date.parse(weekOf+'T19:00Z')},confirmed:players,
    visits:[180,0,180,0,141],left:[0,501],...change})}
}
test('weekly participation counts distinct players, repeat weeks and Irish summer midnight',()=>{
  const docs=[leg('a'),leg('a'),leg('b',['a','c']),leg('c',['b','a'],'2027-03-15')]
  assert.deepEqual(weeklyActivity(docs,included,now),{first:3,returning:2,current:3,matches:2,waiting:[]})
  assert.deepEqual(weeklyActivity(docs,included,now+1000),{first:3,returning:2,current:0,matches:0,waiting:[]})
  assert.deepEqual(weeklyActivity(docs,new Set(['b','c']),now),{first:0,returning:0,current:0,matches:0,waiting:['b','c']})
})
test('friendlies, excluded opponents and unverified or wrongly dated results cannot inflate activity',()=>{
  const docs=[{...leg('x'),id:'friendly'},leg('outside',['a','test']),leg('future',undefined,'2027-03-29'),
    leg('badWeek',undefined,'2027-03-23'),leg('wrong',undefined,undefined,{at:{toMillis:()=>0}}),
    ...[{confirmed:['a']},{visits:[501]},{status:'cancelled'},{weeklyId:null}].map((change,i)=>leg('bad'+i,undefined,undefined,change))]
  assert.deepEqual(weeklyActivity(docs,included,now),{first:0,returning:0,current:0,matches:0,waiting:['a','b','c']})
})
