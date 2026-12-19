import test from 'node:test'
import assert from 'node:assert/strict'
import {welcomePlan} from './mentors.mjs'

const monday='2027-03-22',a=Date.parse(monday+'T19:00Z'),b=a+3600000
const host={id:'host',remaining:2,slots:[a,b]}
const guests=[{id:'flex',slots:[a,b]},{id:'fixed',slots:[a]}]
test('move a flexible booking to accommodate a newcomer with only one free hour',()=>{
  assert.deepEqual(welcomePlan(monday,[host],guests,a-1),[
    {id:'flex',mentor:'host',at:b},{id:'fixed',mentor:'host',at:a}])
})
test('spread work across hosts, honour caps and never reuse a mentor hour',()=>{
  const both=welcomePlan(monday,[host,{...host,id:'other'}],guests,0)
  assert.equal(new Set(both.map(r=>r.mentor)).size,2)
  for(const change of [{remaining:1},{slots:[a,a]},{busy:[b+60000]}]){
    const plan=welcomePlan(monday,[{...host,...change}],guests,0)
    assert.equal(plan.filter(r=>r.mentor).length,1)
    assert.equal(plan[1].reason,'No remaining mentor place')
  }
})
test('skip past hours, guest conflicts and Irish midnight at the spring clock change',()=>{
  const end=Date.parse('2027-03-28T23:00Z')
  const slots=[a,b,end]
  const plan=welcomePlan(monday,[{...host,slots}],[{id:'guest',slots,busy:[b-1]}],a)
  assert.deepEqual(plan,[{id:'guest',reason:'No shared time'}])
  assert.throws(()=>welcomePlan(monday,[host],[host],0))
  assert.throws(()=>welcomePlan(monday,[{...host,remaining:-1}],guests,0))
})
