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
    return {id:'wk_'+weeklyId,data:()=>({status,weekOf,weeklyId,players,at:{toMillis:()=>now+3600000}})}
  }
  const invitation=record(0,'invited',['b','a'])
  const offers=[{players:['a','b'],reply:'a',ref:invitation.id,earliest:now+3600000}]
  const check=(records,ids='abcde',change={})=>drawFollowUp({...draw,...change},records,new Set(ids),now)
  assert.deepEqual(check([invitation,record(1,'cancelled',['c','d'])]),{
    week:weekOf,waiting:[{players:['c','d'],cancelled:true}],offers,byes:['e']})
  assert.deepEqual(check([{...invitation,id:'friendly'}],'abc').waiting,[{players:['a','b'],cancelled:false}])
  assert.deepEqual(check([invitation],'abc'),{week:weekOf,waiting:[],offers,byes:[]})
  const later=record(1,'invited',['c','d'])
  const alternate={...later,data:()=>({...later.data(),alternatives:[{toMillis:()=>now+7200000}]})}
  const after=drawFollowUp(draw,[invitation,alternate],new Set('abcde'),now+3600000)
  assert.deepEqual(after.offers,[{...offers[0],earliest:null},
    {players:['c','d'],reply:'d',ref:later.id,earliest:now+7200000}])
  assert.equal(check([{...invitation,data:()=>({...invitation.data(),at:null})}]),null)
  assert.equal(check([record(0,'accepted',['a','c'])]),null)
  for(const patch of [{mode:'divisions'},{count:1},{weekOf:'2027-03-22'},{byes:['a']}])
    assert.equal(check([],'abcde',patch),null)
})
