import test from 'node:test'
import assert from 'node:assert/strict'
import {launchGroups,welcomeOpponent,divisionMoves,nextDivisions} from './pool.mjs'
const levels=['League player','Pub player','New player']
const roster=n=>Array.from({length:n},(_,i)=>({uid:String(i),county:i%32,level:levels[i%3]}))
test('experience determines divisions even before 60 approved players',()=>{
  for(const n of [6,20,59,60,61,100,101]){
    const p=roster(n),groups=launchGroups(p)
    assert.deepEqual(groups.map(g=>g.name),['Red','Blue','Green'])
    assert.deepEqual(groups,launchGroups(p.reverse()))
    assert.equal(new Set(groups.flatMap(g=>g.players)).size,n)
    groups.forEach((g,i)=>assert.ok(g.players.every(p=>p.level===levels[i])))
  }
  assert.throws(()=>launchGroups([{uid:'x',level:'unknown'}]))
})
test('small or uneven pools never leave someone without an opponent',()=>{
  for(let red=0;red<=4;red++)for(let blue=0;blue<=4;blue++)for(let green=0;green<=4;green++){
    const players=[red,blue,green].flatMap((n,i)=>roster(n).map(p=>({...p,uid:i+'-'+p.uid,level:levels[i]})))
    if(players.length<2)continue
    const groups=launchGroups(players)
    assert.ok(groups.every(g=>g.players.length>=2))
    assert.equal(new Set(groups.flatMap(g=>g.players)).size,players.length)
  }
  assert.deepEqual(launchGroups(roster(5)).map(g=>g.name),['Red','Mixed placement'])
})
test('county breakaway needs all three divisions and leaves no isolated player',()=>{
  const players=roster(101).map((p,i)=>({...p,county:i<95?0:1}))
  assert.equal(launchGroups(players.slice(0,100)).length,3)
  assert.deepEqual(launchGroups(players).map(g=>g.county),[0,0,0,undefined,undefined,undefined])
  players[95].county=0
  assert.ok(launchGroups(players).every(g=>g.county===undefined))
})
test('only completed adjacent tables exchange one player each way and ties wait',()=>{
  const names=['Red','Blue','Green','Mixed placement','Cork · Red']
  const table=name=>[2,0].map((points,i)=>({id:name+i,points,played:1}))
  const tables=new Map(names.map(n=>[n,table(n)]))
  assert.deepEqual(divisionMoves(names,tables),[
    {upper:'Red',lower:'Blue',up:'Blue0',down:'Red1'},
    {upper:'Blue',lower:'Green',up:'Green0',down:'Blue1'}])
  assert.deepEqual(nextDivisions(names.slice(0,3),tables),[
    {name:'Red',ids:['Red0','Blue0']},{name:'Blue',ids:['Red1','Green0']},
    {name:'Green',ids:['Blue1','Green1']}])
  tables.get('Red')[1].points=2
  assert.equal(nextDivisions(names,tables),null)
  tables.get('Red')[1].points=0
  tables.get('Green')[1].played=0
  assert.equal(nextDivisions(names,tables),null)
  tables.get('Red')[1].points=2
  const pending=divisionMoves(names,tables)
  assert.match(pending[0].status,/Tied/)
  assert.match(pending[1].status,/Awaiting/)
  assert.deepEqual(divisionMoves(['Red','Green'],tables),[])
})
test('a welcome review requires the reviewer to have played a confirmed leg',()=>{
  const match={status:'accepted',players:['a','b'],left:[0,361],visits:[180,60,180,80,141],confirmed:['b','a']}
  assert.equal(welcomeOpponent(match,'a'),'b')
  assert.equal(welcomeOpponent(match,'c'),null)
  for(const patch of [{confirmed:['a']},{left:[1,42]},{status:'cancelled'}])
    assert.equal(welcomeOpponent({...match,...patch},'a'),null)
})
