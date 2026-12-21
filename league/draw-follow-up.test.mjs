import test from 'node:test'
import assert from 'node:assert/strict'
import {currentIrishWeek,drawFollowUp} from './activity.mjs'

test('admin follow-up distinguishes uninvited pairs, cancelled bookings and byes across Irish midnight',()=>{
  const now=Date.parse('2027-03-28T23:00Z'),weekOf='2027-03-29'
  assert.equal(currentIrishWeek(now-1),'2027-03-22')
  assert.equal(currentIrishWeek(now),weekOf)
  const draw={mode:'intro',weekOf,count:2,games:[{players:['a','b']},{players:['c','d']}],byes:['e']}
  const record=(index,status,players)=>{
    const weeklyId='island_'+weekOf+'_'+index
    return {id:'wk_'+weeklyId,data:()=>({status,weekOf,weeklyId,players})}
  }
  const invitation=record(0,'invited',['b','a'])
  const check=(records,ids='abcde',change={})=>drawFollowUp({...draw,...change},records,new Set(ids),now)
  assert.deepEqual(check([invitation,record(1,'cancelled',['c','d'])]),{
    week:weekOf,waiting:[{players:['c','d'],cancelled:true}],byes:['e']})
  assert.deepEqual(check([{...invitation,id:'friendly'}],'abc').waiting,[{players:['a','b'],cancelled:false}])
  assert.deepEqual(check([invitation],'abc'),{week:weekOf,waiting:[],byes:[]})
  assert.equal(check([record(0,'accepted',['a','c'])]),null)
  for(const patch of [{mode:'divisions'},{count:1},{weekOf:'2027-03-22'},{byes:['a']}])
    assert.equal(check([],'abcde',patch),null)
})
