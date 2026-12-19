import test from 'node:test'
import assert from 'node:assert/strict'
import {seriesTable,pendingLegs,callStep,resultRecords,seriesRecord} from '../series.mjs'
import {recordLine} from '../score.mjs'
const key='bo3_abcdefghijklmnopqrst_'
function leg(n,winner,confirmed=['a','b']){
  const players=n%2===0?['b','a']:['a','b']
  return {id:key+n,data:()=>({players,names:players.map(id=>id.toUpperCase()),status:'accepted',confirmed,
    left:players.map(p=>p===winner?0:361),visits:players[0]===winner?[180,60,180,80,141]:[60,180,80,180,0,141]})}
}
test('placement and welcome review ignore orphan, superseded and post-clincher legs',()=>{
  const a=leg(1,'a'),b=leg(2,'a'),extra=leg(3,'b')
  const retry={...a,id:a.id+'_r1'}
  const single={...a,id:'standalone'}
  assert.deepEqual(resultRecords([extra,b,a,retry,single]),[b,a,single])
  assert.deepEqual(resultRecords([b,extra]),[])
  assert.deepEqual(resultRecords([leg(1,'a',['a']),b]),[])
  const cancelled={...a,data:()=>({...a.data(),status:'cancelled'})}
  assert.deepEqual(resultRecords([cancelled,retry,b,extra]),[retry,b])
  assert.deepEqual(resultRecords([{...a,id:key+'8'}]),[])
})
test('a completed best-of counts once, separate from single legs and partial series',()=>{
  const a=leg(1,'a'),b=leg(2,'a'),extra=leg(3,'b')
  const single={...a,id:'single'}
  assert.equal(seriesRecord([single,a,leg(2,'a',['a'])],'a'),'')
  const records=[extra,b,single,a]
  assert.equal(seriesRecord(records,'a'),'Completed best-of matches · 1 won · 0 lost')
  assert.equal(seriesRecord(records,'b'),'Completed best-of matches · 0 won · 1 lost')
  assert.equal(seriesRecord(records,'other'),'')
})
test('dashboard points only the next starter to an unfinished series',()=>{
  const a=leg(1,'a'),b=leg(2,'b'),c=leg(3,'a')
  assert.match(pendingLegs([a],'a')[0],/^Waiting for B to invite you for leg 2/)
  assert.match(pendingLegs([a],'b')[0],/^Invite A for leg 2/)
  assert.match(pendingLegs([b,a],'a')[0],/^Invite B for leg 3/)
  assert.deepEqual(pendingLegs([a,b,c],'a'),[])
  assert.deepEqual(pendingLegs([a,leg(2,'b',[])],'a'),[])
  assert.deepEqual(pendingLegs([a],'outsider'),[])
})
test('first to two, alternating throwers, restores a decider out of order',()=>{
  const a=leg(1,'a'),b=leg(2,'b'),c=leg(3,'a')
  assert.equal(seriesTable([a]).get(a.id).next,b.id)
  assert.equal(seriesTable([a,b]).get(b.id).next,c.id)
  const final=seriesTable([b,c,a]).get(c.id)
  assert.equal(final.champion,'A')
  assert.equal(final.score,'2–1')
  assert.equal(final.next,null)
  const straight=seriesTable([a,leg(2,'a'),c])
  assert.equal(straight.get(b.id).champion,'A')
  assert.equal(straight.has(c.id),false)
})
test('unconfirmed and unrelated results cannot advance the series',()=>{
  const a=leg(1,'a',['a']),b=leg(2,'b')
  assert.equal(seriesTable([a,b]).get(a.id).next,null)
  assert.equal(seriesTable([a,b]).has(b.id),false)
  assert.equal(seriesTable([b]).size,0)
  assert.equal(seriesTable([{...a,id:'ordinary'}]).size,0)
  const wrong={...b,data:()=>({...b.data(),players:['c','a']})}
  assert.equal(seriesTable([leg(1,'a'),wrong]).has(b.id),false)
})
for(const limit of [5,7])test('best of '+limit+' stops at the clincher and allows a full decider',()=>{
  const make=(i,winner)=>({...leg(i,winner),id:key.replace('bo3','bo'+limit)+i})
  const legs=Array.from({length:limit},(_,i)=>make(i+1,i%2?'b':'a'))
  const target=(limit+1)/2
  const before=seriesTable(legs.slice(0,-1)).get(legs.at(-2).id)
  assert.equal(before.next,legs.at(-1).id)
  assert.equal(before.champion,null)
  const final=seriesTable([...legs].reverse()).get(legs.at(-1).id)
  assert.equal(final.bestOf,limit)
  assert.equal(final.score,target+'–'+(target-1))
  assert.equal(final.champion,'A')
  assert.equal(final.next,null)
  const sweep=seriesTable(legs.map((_,i)=>make(i+1,'b')))
  assert.equal(sweep.size,target)
  assert.equal(sweep.get(legs[target-1].id).champion,'B')
})
test('retry chains preserve the score, order and confirmed results',()=>{
  const a=leg(1,'a'),b=leg(2,'b')
  const attempt=(suffix,status,players=['b','a'])=>({id:b.id+suffix,data:()=>({...b.data(),players,status,confirmed:[],left:[501,501]})})
  const expired=attempt('','cancelled'),retry=attempt('_r1','invited')
  const pending=seriesTable([retry,a,expired]).get(retry.id)
  assert.equal(pending.score,'1–0')
  assert.equal(pending.retry,b.id+'_r2')
  const played={...b,id:b.id+'_r2'}
  const restored=seriesTable([played,attempt('_r1','cancelled'),expired,a])
  assert.equal(restored.get(played.id).next,key+'3')
  assert.equal(restored.get(played.id).score,'1–1')
  assert.equal(seriesTable([a,b,retry]).has(retry.id),false)
  assert.equal(seriesTable([a,expired,played]).has(played.id),false)
  assert.equal(seriesTable([a,expired,attempt('_r1','invited',['a','b'])]).has(retry.id),false)
})
test('camera continuity requires a valid next leg, never another pair or a finished match',()=>{
  const timed=(record,patch={})=>({...record,data:()=>({...record.data(),at:{toMillis:()=>1000},...patch})})
  const a=timed(leg(1,'a')),b=timed(leg(2,'a',[]),{left:[501,501]})
  const next=(list,now=2000,current=a.id)=>callStep(current,list,seriesTable(list),now)
  assert.deepEqual(next([a]),{id:a.id,waiting:true})
  assert.deepEqual(next([a,b]),{id:b.id,waiting:false})
  assert.deepEqual(next([a,timed(b,{status:'invited',at:{toMillis:()=>3000}})]),{id:a.id,waiting:true})
  assert.equal(next([a,timed(b,{status:'invited'})]),null)
  assert.equal(next([a,timed(b,{status:'cancelled'})]),null)
  assert.equal(next([a,timed(b,{players:['c','a']})]),null)
  assert.equal(next([a,b],14401000),null)
  assert.equal(next([a,timed(leg(2,'a'))],2000,b.id),null)
  assert.equal(next([]),null)
})
test('personal stats count own completed visits only',()=>{
  const matches=[leg(1,'a').data(),leg(1,'a',[]).data()]
  assert.match(recordLine(matches,'a'),/100% won · Points per visit 167.0 · Highest visit 180 · 180s 2 · Best checkout 141/)
  assert.match(recordLine(matches,'b'),/0% won · Points per visit 70.0/)
})
