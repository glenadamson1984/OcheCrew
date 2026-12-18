import test from 'node:test'
import assert from 'node:assert/strict'
import {weekOffset,seedGroups,cycle,schedule,placementStats,projection} from './season.mjs'

const players=['a','b','c','d'].map(uid=>({uid,county:1,hours:'1'.repeat(168)}))
test('Monday cycle dates handle year and daylight saving changes',()=>{
  assert.equal(weekOffset('2026-12-28',1),'2027-01-04')
  assert.equal(weekOffset('2027-03-29',-1),'2027-03-22')
  assert.throws(()=>weekOffset('2027-03-30',1))
})
test('frozen roster excludes late joiners, keeps withdrawals private and reads current hours',()=>{
  const seeds=seedGroups(players,[])
  assert.deepEqual(seeds,[{name:'Newbie',ids:['a','b','c','d']}])
  const current=[...players.slice(0,3),{...players[0],uid:'e'}]
  current[0]={...current[0],hours:'0'.repeat(168)}
  const {divisions,waiting,limit}=cycle(seeds,current)
  assert.equal(waiting,1)
  assert.equal(limit,3)
  const all=new Set(),byes=[]
  for(let round=1;round<=limit;round++){
    const week=schedule(divisions[0],round)
    byes.push(...week.byes)
    for(const game of week.fixtures){
      all.add(game.players.slice().sort().join(''))
      if(game.players.includes('a'))assert.equal(game.suggestedHour,null)
    }
  }
  assert.deepEqual([...all].sort(),['ab','ac','bc'])
  assert.deepEqual(byes.sort(),['a','b','c'])
  assert.throws(()=>cycle([...seeds,...seeds],players))
})
test('confirmed placement counts each player’s own turns only',()=>{
  const m={players:['a','b'],status:'accepted',left:[0,400],confirmed:['a','b'],visits:[180,0,180,101,141]}
  const s=placementStats([m,{...m,confirmed:['a']},{...m,status:'cancelled'},{...m,visits:undefined}])
  assert.deepEqual(s.get('a'),{legs:1,visits:3,points:501})
  assert.deepEqual(s.get('b'),{legs:1,visits:2,points:101})
})
test('private projections ignore outsiders and share tied ranks without changing the seed',()=>{
  const ids=['a','b','c']
  const fixtures=[{players:['b','c']},{players:['a','c']},{players:['a','b']}]
  const picks=new Map([[0,'b'],[1,'a'],[2,'c'],[3,'a']])
  const rows=projection(ids,fixtures,picks)
  assert.deepEqual(rows.map(r=>[r.rank,r.points]),[[1,2],[1,2],[3,0]])
  assert.equal(rows[2].lost,2)
  picks.set(2,'b')
  assert.equal(projection(ids,fixtures,picks)[0].id,'b')
  assert.deepEqual(ids,['a','b','c'])
})
