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
