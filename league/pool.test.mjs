import test from 'node:test'
import assert from 'node:assert/strict'
import {launchGroups,welcomeOpponent} from './pool.mjs'
const roster=n=>Array.from({length:n},(_,i)=>({uid:String(i),county:i%32}))
test('one island until 60, three balanced colours until a county is ready',()=>{
  for(const n of [1,20,21,59])assert.equal(launchGroups(roster(n))[0].players.length,n)
  for(const n of [60,61,100,101]){
    const p=roster(n),groups=launchGroups(p)
    assert.deepEqual(groups.map(g=>g.name),['Red','Blue','Green'])
    assert.deepEqual(groups,launchGroups(p.reverse()))
    assert.equal(new Set(groups.flatMap(g=>g.players)).size,n)
    assert.ok(groups[0].players.length-groups[2].players.length<=1)
  }
})
test('county breakaway needs over 100 and eight locals, never strands a single player',()=>{
  const roster=Array.from({length:101},(_,i)=>({uid:String(i),county:i<95?0:1}))
  assert.equal(launchGroups(roster.slice(0,100)).length,3)
  assert.deepEqual(launchGroups(roster).map(g=>g.players.length),[95,6])
  roster.forEach((p,i)=>p.county=i===100?1:0)
  assert.ok(launchGroups(roster).every(g=>g.players.length>1))
})
test('a welcome review requires the reviewer to have played a confirmed leg',()=>{
  const match={status:'accepted',players:['a','b'],left:[0,361],visits:[180,60,180,80,141],confirmed:['b','a']}
  assert.equal(welcomeOpponent(match,'a'),'b')
  assert.equal(welcomeOpponent(match,'c'),null)
  for(const patch of [{confirmed:['a']},{left:[1,42]},{status:'cancelled'}])
    assert.equal(welcomeOpponent({...match,...patch},'a'),null)
})
