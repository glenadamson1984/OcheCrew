import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareSeason,reviewReservedSeason} from '../scripts/season-reservations.mjs'
import {reviewCompetition} from './competition.mjs'

const season={phase:'competitive',seasonId:'spring',county:null,firstMonday:'2027-03-22',
  ids:['a','b','c','d','e'],bestOf:3}
const prepare=options=>prepareSeason('demo-ochecrew',{...season,...options})
test('only distinct legs within the reserved format can enter a competitive review even before start verification',()=>{
  for(const bestOf of [3,5,7]){
    const [header,link]=prepare({ids:['a','b'],bestOf}).writes.map(w=>w.update)
    const result=(suffix,fields={})=>({
      name:link.name.replace('/competitiveReservations/','/competitiveResults/')+suffix,
      fields:{seasonId:link.fields.seasonId,...fields}
    })
    const review=(...docs)=>reviewReservedSeason('demo-ochecrew','spring',header,[link],docs)
    const last=result('_'+bestOf+'_r1')
    assert.equal(review(last).games[0].status,'Start unverified')
    assert.throws(()=>review(last,last),/Duplicate competitive result/)
    for(const suffix of ['', '_0','_'+(bestOf+1),'_1_r0','_1_r10000'])
      assert.throws(()=>review(result(suffix)),/leg reference/)
    assert.throws(()=>review(result('_1',{weekOf:link.fields.monday})),/Unexpected result source/)
  }
})
test('reserved standings need a complete schedule, trusted start and both confirmations',()=>{
  const [header,link]=prepare({ids:['a','b'],bestOf:1}).writes.map(w=>w.update)
  const review=(links,results)=>reviewReservedSeason('demo-ochecrew','spring',header,links,results)
  const startedAt={timestampValue:'2027-03-28T22:59:59Z'}
  const scores=nums=>({arrayValue:{values:nums.map(n=>({integerValue:String(n)}))}})
  const players=link.fields.players
  const result={name:link.name.replace('/competitiveReservations/','/competitiveResults/'),
    fields:{seasonId:link.fields.seasonId,players,names:players,status:{stringValue:'accepted'},
      visits:scores([180,0,180,0,141]),left:scores([0,501]),confirmed:players,startedAt}}
  assert.throws(()=>review([],[]))
  assert.throws(()=>review([{...link,name:link.name+'x'}],[]))
  assert.equal(review([link],[result]).games[0].status,'Start unverified')
  link.fields.startedAt={integerValue:String(Date.parse(startedAt.timestampValue))}
  assert.equal(review([link],[result]).games[0].status,'Start unverified')
  link.fields.startedAt=startedAt
  assert.equal(review([link],[result]).rows[0].points,2)
  assert.throws(()=>review([link],[{...result,name:result.name.replace('/competitiveResults/','/fixtures/')}]))
  for(const change of [{weeklyId:{stringValue:'old'}},{seasonId:{stringValue:'winter'}}])
    assert.throws(()=>review([link],[{...result,fields:{...result.fields,...change}}]))
  result.fields.confirmed={arrayValue:{values:players.arrayValue.values.slice(0,1)}}
  assert.equal(review([link],[result]).games[0].status,'Waiting for confirmation')
  link.fields.startedAt={timestampValue:'2027-03-28T23:00:00Z'}
  assert.equal(review([link],[result]).games[0].status,'Outside fixture week')
})
test('one create-only commit reserves each scheduled game with no score or start claim',()=>{
  for(const bestOf of [1,3,5,7]){
    const {writes}=prepare({bestOf})
    assert.equal(writes.length,11)
    assert.ok(writes.every(w=>w.currentDocument.exists===false))
    const links=writes.slice(1).map(({update:{name,fields:f}})=>{
      assert.equal(name.split('/').at(-1),f.resultId.stringValue)
      assert.ok(!('startedAt' in f))
      return {resultId:f.resultId.stringValue,seasonId:f.seasonId.stringValue,
        slot:f.slot.stringValue,players:f.players.arrayValue.values.map(p=>p.stringValue),
        monday:f.monday.stringValue,bestOf:Number(f.bestOf.integerValue)}
    })
    const review=reviewCompetition({...season,bestOf},links,[])
    assert.ok(review.games.every(g=>g.status==='Start unverified'))
    assert.ok(review.rows.every(r=>r.points===0))
  }
})
test('a full introduction-sized roster fits one commit and invalid seasons are rejected',()=>{
  const ids=Array.from({length:30},(_,i)=>String(i))
  assert.equal(prepare({ids}).writes.length,436)
  for(const change of [{phase:'pre-season'},{seasonId:'a/b'},{firstMonday:undefined},
    {firstMonday:'2027-03-23'},{ids:[...ids,'extra']},{event:'county-qualifier'},{event:'friendly'}])
    assert.throws(()=>prepare(change))
})
