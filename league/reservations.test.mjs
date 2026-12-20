import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareSeason} from '../scripts/season-reservations.mjs'
import {reviewCompetition} from './competition.mjs'

const season={phase:'competitive',seasonId:'spring',county:null,firstMonday:'2027-03-22',
  ids:['a','b','c','d','e'],bestOf:3}
const prepare=options=>prepareSeason('demo-ochecrew',{...season,...options})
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
