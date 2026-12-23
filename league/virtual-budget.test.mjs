import test from 'node:test'
import assert from 'node:assert/strict'
import {withBudget,balance,entryCost,enter,pauseFixture,pubMatch,settleBudget} from '../virtual-budget.mjs'
import {continueTour} from '../virtual-inbox.mjs'
import {rankings} from '../virtual-rankings.mjs'

const initial={season:1,results:[],round:0,match:null,result:null,titles:0}
const reload=s=>withBudget(JSON.parse(JSON.stringify(s)))
const finish=(s,won)=>settleBudget({...s,match:{...s.match,board:{left:won?[0,20]:[20,0],visits:[]}}})

test('entry is explicit, cannot overdraw, survives reload and abandoned replay',()=>{
  const s=withBudget(initial)
  assert.equal(enter(s,false),null)
  assert.equal(enter({...s,plan:[{}]},true),null)
  const paid=reload(enter(s,true))
  assert.equal(balance(paid),50)
  assert.equal(entryCost(paid),0)
  assert.equal(enter(paid,true),paid)
  assert.equal(enter({...paid,results:[0]},true),null)
  assert.equal(entryCost({...paid,season:2}),100)
})
test('title award once, fees never reduce gross ranking money',()=>{
  const active={...enter(withBudget(initial),true),round:2,match:{career:true,human:0,name:'Finn Lake',goal:2,wins:[1,1]}}
  const completed=reload(finish(active,true))
  assert.equal(balance(completed),1050)
  assert.equal(completed.titles,1)
  assert.equal(rankings(completed).player.total,1000)
  assert.equal(settleBudget(completed),completed)
  const retry=finish({...active,ledger:completed.ledger,titles:1},true)
  assert.equal(balance(retry),1050)
  assert.equal(retry.titles,1)
})
test('zero balance recovery, no charge on loss, one message on reaching affordability',()=>{
  let s={...withBudget(initial),ledger:[],matchDay:7}
  assert.equal(enter(s,true),null)
  s=continueTour(finish(pubMatch(s),false))
  assert.equal(balance(s),0)
  for(let i=0;i<2;i++)s=reload(continueTour(finish(pubMatch(s),true)))
  assert.equal(s.inbox.length,1)
  assert.equal(s.matchDay,7)
  assert.equal(rankings(s).player.rank,null)
  assert.equal(balance(s),100)
  assert.equal(balance(enter(s,true)),0)
})
test('older saves retain winnings and current entry without a retrospective charge',()=>{
  const old={...initial,results:[2],round:1}
  const migrated=reload(reload(old))
  assert.equal(balance(migrated),650)
  assert.equal(entryCost(migrated),0)
  assert.equal(entryCost(withBudget({...initial,match:{career:true}})),0)
  assert.equal(entryCost(withBudget({...initial,match:{career:false}})),100)
})

test('parked pub leg survives tour entry and reload without a second pub draw',()=>{
  const started=pubMatch(withBudget(initial))
  const parked=reload(pauseFixture(started))
  assert.equal(parked.match,null)
  assert.equal(pauseFixture(parked),parked)
  const paid=enter(parked,true)
  const tour={...paid,match:{career:true,name:'Rory Flint',wins:[0,1],human:0,goal:2}}
  const paused=reload(pauseFixture(tour))
  assert.equal(paused.paused,true)
  assert.deepEqual(paused.match,tour.match)
  assert.equal(pubMatch(paused),paused)
  const returned=pubMatch(reload(continueTour(finish(tour,false))))
  assert.deepEqual(returned.match,started.match)
  assert.equal(returned.pubCount,1)
  assert.equal(returned.parkedPub,null)
})
