import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {legScore,averages} from '../average.mjs'
test('dart averages weight legs by actual darts including unfinished legs',()=>{
  const a=legScore(501,0,20),b=legScore(301,61,15)
  assert.equal(averages([a]).three,'75.15')
  assert.deepEqual(averages([a,b]),{points:741,darts:35,one:'21.17',three:'63.51'})
  assert.equal(averages([legScore(501,501,3)]).three,'0.00')
  assert.equal(averages([]),null)
})
test('reject unusable counts and validate all printed examples',()=>{
  for(const args of [[501,1,21],[501,-2,12],[501,0,8],[301,0,5],[301,400,5],[501,0,0],[501,0,20.5],[501,NaN,21]])
    assert.throws(()=>legScore(...args))
  const page=readFileSync(new URL('../darts-average-calculator.html',import.meta.url),'utf8')
  const rows=[...page.matchAll(/<tr><td>(\d+)<\/td><td>([.\d]+)<\/td>/g)]
  assert.equal(rows.length,9)
  for(const [,darts,expected] of rows)assert.equal(averages([legScore(501,0,+darts)]).three,expected)
})
