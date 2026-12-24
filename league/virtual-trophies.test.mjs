import test from 'node:test'
import assert from 'node:assert/strict'
import {cabinet,newlyEarned,startSeason} from '../virtual-trophies.mjs'
import {continueTour} from '../virtual-inbox.mjs'
const fresh={season:1,round:0,results:[],titles:0}
test('first decider earns two badges once and quick matches earn none',()=>{
  const result={event:0,round:0,won:true,wins:[2,1],award:0,name:'Rory Flint'}
  const win={...fresh,round:1,result}
  assert.deepEqual(newlyEarned(fresh,win),['Opening shot','Last leg nerve'])
  const saved=JSON.parse(JSON.stringify(continueTour(win)))
  assert.deepEqual(newlyEarned(saved,{...saved,result:{...result,round:1}}),[])
  assert.deepEqual(newlyEarned(fresh,{...fresh,result:{won:true,wins:[2,1]}}),[])
})
test('archives preserve season prizes and a clean sweep across reloads without double counting',()=>{
  const final={...fresh,titles:4,results:[3,3,3,3],history:[{season:1,event:3,round:2,award:1000,won:true,wins:[2,0]}]}
  const next=JSON.parse(JSON.stringify(startSeason(final)))
  assert.equal(startSeason(next),next)
  assert.equal(cabinet(next).earnings,4000)
  assert.equal(cabinet(next).badges.filter(b=>b.earned).length,5)
  assert.equal(cabinet({...next,results:[0,1,2,3]}).earnings,5850)
  assert.equal(cabinet(next).partial,false)
  assert.deepEqual(newlyEarned(final,next),[])
})
test('sparse legacy seasons count only known results and preserve lifetime titles',()=>{
  const g={season:2,event:3,round:1,won:false,award:250,wins:[0,2]}
  const old={...fresh,season:3,titles:2,history:[g,g],results:[2]}
  const room=cabinet(old)
  assert.equal(room.earnings,750)
  assert.equal(room.titles,2)
  assert.equal(room.partial,true)
  assert.equal(room.badges.find(b=>b.name==='Tour regular').earned,false)
  assert.equal(room.seasons[1].results[0],undefined)
})

import {rankings} from '../virtual-rankings.mjs'
import {balance} from '../virtual-budget.mjs'

test('professional honours persist without changing gross ranking money or the wallet',()=>{
  const state={...fresh,results:[0,0,0,0],ledger:[{id:'opening',amount:150}]}
  const games=[0,1,3,4,5].map((stage,i)=>({
    id:'pro-1-'+i,season:1,stage,won:true,award:stage===3?500:stage===5?2000:0
  }))
  const won={...state,proHistory:games}
  assert.deepEqual(newlyEarned(state,won),['Tour card','Masters champion','World champion'])
  const loaded=JSON.parse(JSON.stringify({...won,proHistory:[...games,games.at(-1)]}))
  const room=cabinet(loaded)
  assert.equal(room.proHistory.length,5)
  assert.deepEqual(room.pro,{card:true,masters:1,worlds:1,prizes:2500})
  assert.equal(room.earnings+room.pro.prizes,2900)
  assert.equal(balance(loaded),150)
  assert.deepEqual(rankings(loaded),rankings(state))
  const next=startSeason(loaded)
  assert.deepEqual(newlyEarned(loaded,next),[])
  assert.equal(cabinet(next).seasons[0].pro.prizes,0)
  const twice={...next,proHistory:[...games,...games.map((g,i)=>({...g,id:'pro-2-'+i,season:2}))]}
  assert.deepEqual(newlyEarned(next,twice),['Back on top'])
  assert.deepEqual(newlyEarned(twice,JSON.parse(JSON.stringify(twice))),[])
  assert.equal(cabinet(twice).pro.prizes,5000)
})

test('qualifying wins in different trials do not earn a card',()=>{
  const proHistory=[true,false,false,true].map((won,i)=>({id:String(i),won,season:1,stage:i%3,award:0}))
  assert.equal(cabinet({...fresh,proHistory}).pro.card,false)
  assert.equal(cabinet({...fresh,proHistory:[...proHistory,{season:1,stage:1,won:true}]}).pro.card,true)
})

test('career and season records weight visits, count zero scores and deduplicate confirmed results',()=>{
  const win={season:1,event:0,round:0,won:true,wins:[2,0],scoring:{visits:6,points:1002,high:180}}
  const qualifier={season:1,id:'pro-1-0',stage:0,won:false,scoring:{visits:4,points:0,high:0}}
  const loss={season:2,event:0,round:0,won:false,wins:[1,2],award:100}
  const state={...fresh,season:2,archives:{1:[1,0,0,0]},results:[0],
    history:[win,win,loss],result:loss,proHistory:[qualifier,qualifier]}
  const room=cabinet(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(room.record,{won:1,lost:2,measured:2,visits:10,points:1002,high:180})
  assert.equal(room.seasons[0].record.measured,0)
  assert.equal(room.seasons[0].record.lost,1)
  assert.equal(room.seasons[1].record.points/room.seasons[1].record.visits,100.2)
  assert.equal(room.seasons[1].record.lost,1)
})

test('an Irish Tour result counts once before and after Continue and local games are excluded',()=>{
  const result={event:0,round:0,name:'Rory Flint',won:true,wins:[2,1],award:0}
  const s={...fresh,round:1,result}
  assert.equal(cabinet(s).record.won,1)
  const next=continueTour(s)
  assert.deepEqual(cabinet(next).record,cabinet(s).record)
  assert.equal(cabinet({...next,result:{pub:true,won:true}}).record.won,1)
  assert.equal(cabinet({...fresh,results:[3]}).record.won,0)
})

test('60+ totals weight visits across seasons and omit incomplete breakdowns',()=>{
  const game=(season,event,hits,turns)=>({season,event,round:0,won:false,
    scoring:{visits:10,points:300,high:60,rhythm:{hits,turns}}})
  const loss=game(1,0,1,2)
  const qualifier={...game(1,0,1,8),id:'qualifier-1',stage:0}
  const current=game(2,0,0,5)
  const state={...fresh,season:2,archives:{1:[0]},results:[0],
    history:[loss,loss,current],result:current,proHistory:[qualifier,qualifier]}
  const room=cabinet(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(room.record.rhythm,{hits:2,turns:15,matches:3})
  assert.equal(room.seasons[0].previousRate,20)
  assert.deepEqual(room.seasons[0].record.rhythm,{hits:0,turns:5,matches:1})
  const later=cabinet({...state,season:3,result:null,history:[loss,game(3,0,4,5)]})
  assert.equal(later.seasons[0].previousRate,undefined)
  for(const [hits,turns] of [[0,0],[1,11],[3,2],[-1,2],[1.5,3],[undefined,undefined]]){
    const record=cabinet({...fresh,history:[game(1,0,hits,turns)]}).record
    assert.equal(record.rhythm,undefined)
    assert.equal(record.measured,1)
  }
})
