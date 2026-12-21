import test from 'node:test'
import assert from 'node:assert/strict'
import {confirmedStandings} from './standings.mjs'
import {sampleReview} from './review-demo.mjs'
import {standingsThrough} from './competition.mjs'

test('rank changes compare shared ranks only after both tables are complete',()=>{
  for(const mode of ['confirmed','pending','tie','invalid']){
    const review=sampleReview(mode)
    review.games.reverse()
    let prior
    for(let round=1;round<=5;round++){
      const table=standingsThrough(review,round)
      if(!prior||table.pending.length)assert.equal(table.changes,null)
      else for(const row of table.rows){
        const previous=prior.rows.find(r=>r.id===row.id)
        assert.equal(table.changes.get(row.id),previous.rank-row.rank)
      }
      prior=table
    }
  }
})

test('round tables count only verified wins through that round and never award places',()=>{
  for(const mode of ['pending','duplicate','confirmed','invalid','weekly','tie','unknown','late']){
    const review=sampleReview(mode)
    for(let round=1;round<=5;round++){
      const table=standingsThrough(review,round)
      assert.equal(table.total,round*3)
      assert.equal(table.pending.length,table.total-table.counted)
      assert.ok(table.pending.every(game=>game.round<=round&&game.winner===null))
      assert.equal(table.rows.reduce((n,r)=>n+r.points,0),table.counted*2)
      assert.ok(table.rows.every(r=>r.played<=round&&r.won+r.lost===r.played))
      assert.ok(!('cutoff' in table))
      if(round===5)assert.deepEqual(table.rows,review.rows)
    }
    for(const round of [0,1.5,6])assert.throws(()=>standingsThrough(review,round))
  }
})

test('interim tables reject duplicate opponents, missing slots and double bookings but allow byes',()=>{
  const odd={rows:['a','b','c'].map(id=>({id})),rounds:3,games:['ab','ac','bc'].map((pair,i)=>({
    round:i+1,players:[...pair],status:'Counted',winner:pair[0]
  }))}
  assert.equal(standingsThrough(odd,2).counted,2)
  assert.deepEqual([...standingsThrough(odd,1).next],[['a','c'],['b',null],['c','a']])
  assert.deepEqual([...standingsThrough({...odd,games:[...odd.games].reverse()},2).next],
    [['a',null],['b','c'],['c','b']])
  assert.equal(standingsThrough(odd,3).next.size,0)
  assert.throws(()=>standingsThrough({...odd,games:odd.games.slice(1)},1),/Incomplete/)
  for(const [patch,reason] of [[{players:['b','a']},/Repeated/],[{round:1},/twice/],
    [{round:4},/Invalid/],[{players:['b','z']},/Invalid/],[{players:['c','c']},/twice/]]){
    const games=odd.games.map((g,i)=>i===2?{...g,...patch}:g)
    assert.throws(()=>standingsThrough({...odd,games},2),reason)
  }
})
test('round form separates byes and pending results without revealing later results',()=>{
  const review={rows:['a','b','c'].map(id=>({id})),rounds:3,games:[
    {round:3,players:['b','c'],status:'Counted',winner:'b'},
    {round:1,players:['a','b'],status:'Counted',winner:'a'},
    {round:2,players:['a','c'],status:'Counted',winner:'outsider'}
  ]}
  const {form,remaining}=standingsThrough(review,2)
  assert.deepEqual(remaining.get('a'),{unresolved:1,scheduled:0,maximum:4})
  assert.deepEqual(remaining.get('b'),{unresolved:0,scheduled:1,maximum:2})
  assert.deepEqual(remaining.get('c'),{unresolved:1,scheduled:1,maximum:4})
  assert.deepEqual(form.get('a'),['Win','Pending'])
  assert.deepEqual(form.get('b'),['Loss','Bye'])
  assert.deepEqual(form.get('c'),['Bye','Pending'])
  review.games[2].winner='c'
  assert.deepEqual(standingsThrough(review,3).remaining.get('a'),{unresolved:0,scheduled:0,maximum:2})
  assert.deepEqual(standingsThrough(review,3).form.get('c'),['Bye','Win','Loss'])
  assert.deepEqual(form.get('c'),['Bye','Pending'])
})
test('round review isolates unresolved fixtures and clears them on correction',()=>{
  const review=sampleReview('duplicate')
  const [issue]=standingsThrough(review,5).pending
  assert.equal(issue.status,'Check result confirmations')
  assert.deepEqual([...issue.players].sort(),['B','D'])
  if(issue.round>1)assert.deepEqual(standingsThrough(review,issue.round-1).pending,[])
  assert.deepEqual(standingsThrough(sampleReview('confirmed'),5).pending,[])
  const game=review.games[0]
  game.status='Counted'
  game.winner='outsider'
  assert.equal(standingsThrough(review,1).pending[0].status,'Check winner')
})

test('county preview requires the deciding leg and awards one win per completed series',()=>{
  for(const [mode,status] of [['decider','Series incomplete'],['deciderPending','Leg 3 · Waiting for confirmation']]){
    const review=sampleReview(mode)
    assert.equal(review.status,status)
    assert.equal(review.accepted,14)
    assert.equal(review.cutoff,null)
    assert.equal(standingsThrough(review,5).pending.length,1)
  }
  const complete=sampleReview('deciderWon')
  assert.equal(complete.accepted,15)
  assert.deepEqual(complete.rows,sampleReview('confirmed').rows)
  assert.deepEqual(complete.cutoff.top.map(row=>row.id),['A','B'])
})
test('private result examples withhold cutoff until every fixture counts',()=>{
  assert.equal(sampleReview('late').status,'Outside fixture week')
  assert.equal(sampleReview('unknown').status,'Start unverified')
  assert.equal(sampleReview('weekly').status,'Weekly fixture excluded')
  assert.equal(sampleReview('duplicate').status,'Check result confirmations')
  for(const mode of ['pending','duplicate','invalid','unlinked','late','unknown','weekly']){
    assert.equal(sampleReview(mode).accepted,14)
    assert.equal(sampleReview(mode).cutoff,null)
  }
  assert.deepEqual(sampleReview('confirmed').cutoff.top.map(r=>r.id),['A','B'])
  assert.deepEqual(sampleReview('tie').cutoff.tied.map(r=>r.id),['B','C','D'])
})

const id='abcdefghijklmnopqrst'
const series='bo3_'+id
const season={phase:'competitive',ids:['a','b'],fixtures:[{players:['a','b'],bestOf:1,resultId:id}]}
function leg(id,players=['a','b'],winner='a',change={}){
  const first=winner===players[0]
  return {id,data:()=>({players,names:['Same','Same'],confirmed:players,status:'accepted',
    left:first?[0,501]:[501,0],visits:first?[180,0,180,0,141]:[0,180,0,180,0,141],...change})}
}
test('never infer a competition result from pre-season, names, unconfirmed or invalid legs',()=>{
  assert.throws(()=>confirmedStandings({...season,phase:'pre-season'},[leg(id)]))
  for(const record of [leg('other'),leg(id,['a','c']),leg(id,undefined,'a',{confirmed:['a']}),
    leg(id,undefined,'a',{visits:[501]}),leg(id,undefined,'a',{status:'cancelled'})]){
    const result=confirmedStandings(season,[record])
    assert.equal(result.outstanding,1)
    assert.equal(result.rows[0].points,0)
  }
  assert.equal(confirmedStandings(season,[leg(id)]).rows[0].points,2)
})
test('each scheduled fixture has a review reason without exposing result IDs',()=>{
  for(const [record,reason] of [
    [leg(id),'Counted'],[leg(id+'_1'),'Result missing'],[leg(id,['a','c']),'Players do not match'],
    [leg(id,undefined,'a',{confirmed:['a']}),'Waiting for confirmation'],
    [leg(id,undefined,'a',{visits:[501]}),'Check visit totals'],
    [leg(id,undefined,'a',{left:[322,501],visits:[179],confirmed:[]}),'Check visit totals'],
    [leg(id,undefined,'a',{status:'cancelled'}),'Cancelled'],
    [leg(id,undefined,'a',{confirmed:['a','c']}),'Check result confirmations'],
    [leg(id,undefined,'a',{left:[501,501],visits:[]}), 'Check result confirmations'],
    [leg(id,undefined,'a',{left:[501,501],visits:[],confirmed:[]}), 'Not finished']
  ])assert.deepEqual(confirmedStandings(season,[record]).review,[reason])
  const unlinked={...season,fixtures:[{...season.fixtures[0],resultId:null}]}
  assert.deepEqual(confirmedStandings(unlinked,[leg(id)]).review,['No result linked'])
})
test('a weekly leg invalidates the entire competition result in any document order',()=>{
  const draft={...season,fixtures:[{players:['a','b'],bestOf:3,resultId:series}]}
  const first=leg(series+'_1',undefined,'a',{weekOf:'2026-12-14'})
  const second=leg(series+'_2',['b','a'],'a')
  for(const records of [[first,second],[second,first]]){
    const result=confirmedStandings(draft,records)
    assert.deepEqual(result.review,['Weekly fixture excluded'])
    assert.equal(result.complete,false)
    assert.ok(result.rows.every(row=>row.points===0))
  }
})
test('a confirmed series scores once for the winner and only after the clincher',()=>{
  const draft={...season,fixtures:[{players:['a','b'],bestOf:3,resultId:series}]}
  const records=[leg(series+'_1'),leg(series+'_2',['b','a'],'b')]
  assert.equal(confirmedStandings(draft,records).complete,false)
  assert.deepEqual(confirmedStandings(draft,records).review,['Series incomplete'])
  records.push(leg(series+'_3',['a','b'],'b'))
  const result=confirmedStandings(draft,records.reverse())
  assert.equal(result.complete,true)
  assert.deepEqual(result.review,['Counted'])
  assert.deepEqual(result.rows.map(r=>[r.id,r.played,r.points]),[['b',1,2],['a',1,0]])
})
test('series review identifies the blocking leg regardless of document order',()=>{
  const draft={...season,fixtures:[{players:['a','b'],bestOf:3,resultId:series}]}
  const first=leg(series+'_1')
  const second=change=>leg(series+'_2',['b','a'],'a',change)
  for(const [change,reason] of [
    [{confirmed:['b']},'Waiting for confirmation'],
    [{visits:[501]},'Check visit totals'],
    [{status:'cancelled'},'Cancelled'],
    [{confirmed:['b','b']},'Check result confirmations'],
    [{left:[501,501],visits:[],confirmed:[]},'Not finished']
  ]){
    for(const records of [[first,second(change)],[second(change),first]]){
      const result=confirmedStandings(draft,records)
      assert.deepEqual(result.review,['Leg 2 · '+reason])
      assert.equal(result.outstanding,1)
      assert.ok(result.rows.every(row=>row.points===0))
    }
  }
  const retry=leg(series+'_2_r1',['b','a'])
  const resolved=confirmedStandings(draft,[retry,second({status:'cancelled'}),first])
  assert.deepEqual(resolved.review,['Counted'])
  assert.equal(resolved.rows[0].points,2)
})
test('reject duplicate records, pairing, result links and mismatched formats',()=>{
  const game=season.fixtures[0]
  assert.throws(()=>confirmedStandings(season,[leg(id),leg(id)]))
  for(const extra of [{...game,players:['b','a'],resultId:null},{...game,players:['a','c']},
    {players:['b','c'],bestOf:5,resultId:series}]){
    assert.throws(()=>confirmedStandings({...season,ids:['a','b','c'],fixtures:[game,extra]},[]))
  }
})
test('county cutoff needs every unique pairing and handles a shared final place',()=>{
  const ids=['a','b','c','d','e','f'],fixtures=[],records=[]
  for(const [i,a] of ids.entries())for(const b of ids.slice(i+1)){
    const resultId=String(fixtures.length).padStart(20,'0')
    fixtures.push({players:[a,b],resultId,bestOf:1})
    records.push(leg(resultId,[a,b],a==='b'&&b==='d'?b:a))
  }
  const draft={...season,ids,fixtures,county:0,event:'county-qualifier'}
  assert.equal(confirmedStandings({...draft,event:undefined},records).cutoff,null)
  assert.equal(confirmedStandings({...draft,event:'weekly'},records).cutoff,null)
  assert.equal(confirmedStandings(draft,records.slice(1)).cutoff,null)
  assert.equal(confirmedStandings({...draft,fixtures:fixtures.slice(1)},records).cutoff,null)
  assert.equal(confirmedStandings({...draft,county:null},records).cutoff,null)
  const result=confirmedStandings(draft,records)
  assert.equal(result.complete,true)
  assert.deepEqual(result.cutoff.tied.map(r=>r.id),['b','c','d'])
  assert.equal(result.rows.reduce((n,r)=>n+r.points,0),30)
})
