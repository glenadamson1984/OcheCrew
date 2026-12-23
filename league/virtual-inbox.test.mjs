import test from 'node:test'
import assert from 'node:assert/strict'
import {continueTour,readMessage,rivalry} from '../virtual-inbox.mjs'

const first={season:1,round:1,results:[],target:45,
  result:{event:0,round:0,name:'Rory Flint',wins:[2,1],won:true,award:0}}
test('old save creates one report and a draw, reading never advances the clock',()=>{
  const state=continueTour(first)
  assert.deepEqual(state.inbox.map(m=>m.day),[3,0])
  assert.match(state.inbox[0].body,/decider/)
  assert.match(state.inbox[1].body,/First recorded/)
  const read=readMessage(state,0)
  assert.deepEqual({...read,inbox:state.inbox},state)
  assert.equal(read.inbox[0].read,true)
  assert.equal(readMessage(read,0),read)
  assert.equal(continueTour(read),read)
  assert.equal(continueTour({...read,result:first.result}).history.length,1)
})
test('rematch reflects real history and archives the season finale',()=>{
  const loss=continueTour({...first,results:[0],round:0,result:{...first.result,won:false,wins:[0,2],award:100}})
  const rematch=continueTour({...loss,results:[0,0,0],round:2,result:{...first.result,event:3,round:1}})
  assert.match(rematch.inbox[1].title,/Revenge/)
  assert.match(rivalry(rematch,'Rory Flint'),/1–1/)
  const end=continueTour({...rematch,results:[0,0,0,3],round:0,result:{...first.result,event:3,round:2,award:1000}})
  assert.match(end.inbox[0].title,/lift/)
  assert.equal(end.inbox.length,5)
})
test('quick results do not create career mail or change time',()=>{
  assert.deepEqual(continueTour({result:{won:true},matchDay:7}),{result:null,matchDay:7})
})
