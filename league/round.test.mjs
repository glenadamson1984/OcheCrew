import test from 'node:test'
import assert from 'node:assert/strict'
import {countyRound} from './round.mjs'

const player = (uid, slots = [], county = 5) => ({
  uid, county, hours: Array.from({length: 168}, (_, i) => slots.includes(i) ? '1' : '0').join('')
})

test('every pair plays once and byes rotate evenly for 1 to 32 players', () => {
  for (let n = 1; n <= 32; n++) {
    const roster = Array.from({length: n}, (_, i) => player(String(i)))
    const pairs = new Set(), byes = new Set()
    const rounds = n % 2 ? n : n - 1
    for (let round = 1; round <= rounds; round++) {
      const result = countyRound(5, roster, round)
      assert.deepEqual(result, countyRound(5, [...roster].reverse(), round))
      assert.equal(result.rounds, rounds)
      const seen = []
      if (result.bye !== null) {
        seen.push(result.bye)
        byes.add(result.bye)
      }
      for (const {players} of result.fixtures) {
        seen.push(...players)
        pairs.add([...players].sort().join(':'))
      }
      assert.deepEqual(seen.sort(), roster.map(p => p.uid).sort())
    }
    assert.equal(pairs.size, n * (n - 1) / 2)
    assert.equal(byes.size, n % 2 ? n : 0)
  }
})

test('only the requested county participates and raw availability stays private', () => {
  for (const [a, b, expected] of [
    [[0, 167], [0, 167], 0], [[19, 20], [20], 20], [[167], [167], 167], [[12], [13], null]
  ]) {
    const roster = [player('a', a), player('b', b), player('c', a, 6)]
    assert.deepEqual(countyRound(5, roster, 1).fixtures,
      [{players: ['a', 'b'], suggestedHour: expected}])
  }
})

test('invalid inputs cannot produce fixtures', () => {
  const a = player('a')
  assert.throws(() => countyRound(5, [a, a], 1))
  assert.throws(() => countyRound(5, [{...a, hours: '1'}], 1))
  assert.throws(() => countyRound(5, [a], 2))
  assert.throws(() => countyRound(32, [a], 1))
})
