import test from 'node:test'
import assert from 'node:assert/strict'
import {countyRound,fixtureReservations,verifyDrawRoster,verifyDrawTimes,reviewedPlayers,previewDeadline} from './round.mjs'
import {lastWeeklyOffer} from '../availability.mjs'
import {bookingGaps} from './round.mjs'

test('private draw explanations distinguish calendar gaps without changing published pair data',()=>{
  const pair={players:['a','b'],startsAt:null,alternatives:[]}
  const hours=i=>'0'.repeat(i)+'1'+'0'.repeat(167-i)
  const reason=(a,b,notBefore=0,reserved=new Map())=>bookingGaps([pair],
    [{uid:'a',hours:hours(a)},{uid:'b',hours:hours(b)}],
    {weekOf:'2027-03-22',notBefore,reserved}).get(pair)
  const at=Date.parse('2027-03-22T18:00Z')
  assert.match(reason(18,19),/do not overlap/)
  assert.match(reason(145,145),/clock change/)
  assert.match(reason(18,18,at+1),/notice/)
  assert.match(reason(18,18,at,new Map([['b',new Set([at+1800000])]])),/pending offers/)
  assert.equal(reason(18,18,at),undefined)
  assert.deepEqual(pair,{players:['a','b'],startsAt:null,alternatives:[]})
})

test('draw preview expires at the earliest lead time or the final Irish offer deadline',()=>{
  const week='2027-03-22'
  const manual={startsAt:null,alternatives:[]}
  assert.equal(previewDeadline(week,[manual]),lastWeeklyOffer(week))
  const early='2027-03-28T12:00:00Z'
  assert.equal(previewDeadline(week,[manual,{startsAt:'2027-03-28T18:00:00Z',alternatives:[early]}]),Date.parse(early)-3600000)
  assert.throws(()=>previewDeadline(week,[{startsAt:'invalid',alternatives:[]}]),/preview again/)
})

test('preview detects new arrivals, withdrawals and alias changes without reintroducing excluded accounts',()=>{
  const profiles=['admin','a','test','new'].map(id=>({id,data:()=>({uid:'wrong'})}))
  const aliases=new Map(profiles.map(d=>[d.id,d.id]))
  const reviewed=new Map([['a','a'],['test','test']])
  const check=ids=>reviewedPlayers(profiles,aliases,new Set(ids),reviewed,new Set(['a','admin']),'admin')
  assert.deepEqual(check(['admin','a','test']),[{uid:'a'}])
  for(const ids of [['a'],['a','test','new'],['test','new']])assert.throws(()=>check(ids),/Reload/)
  aliases.set('a','renamed')
  assert.throws(()=>check(['a','test']),/Reload/)
})

test('publication rechecks every suggested time after transaction delays and Irish clock changes',()=>{
  const start='2027-03-22T19:00:00.000Z',now=Date.parse(start)-3600000
  const check=(alternatives=[],time=now,startsAt=start)=>verifyDrawTimes('2027-03-22',[{startsAt,alternatives}],time)
  check(['2027-03-28T21:00:00Z','2027-03-28T22:00:00Z'])
  check([],now,null)
  assert.throws(()=>check([],now+1),/Preview/)
  for(const bad of [start,'invalid','2027-03-22T19:30:00Z','2027-03-28T23:00:00Z'])
    assert.throws(()=>check([bad]),/Preview/)
  for(const startsAt of ['2027-10-31T00:00:00Z','2027-10-31T01:00:00Z'])
    assert.throws(()=>verifyDrawTimes('2027-10-25',[{startsAt,alternatives:[]}],now),/Preview/)
})

test('publishing rechecks opt-in, name and approval for both opponents and the bye',async()=>{
  const pairs=[{players:['a','b']}],aliases=new Map([['a','Sam'],['b','Sam'],['c','Jo']])
  const verify=(missing,byes=['c'])=>verifyDrawRoster(pairs,byes,aliases,async(kind,id)=>{
    if(kind+id===missing)return undefined
    if(kind==='approvals')return {}
    return {alias:missing==='rename'+id?'Changed':aliases.get(id)}
  })
  await verify()
  for(const id of aliases.keys()){
    for(const key of ['pool','approvals','rename'])await assert.rejects(verify(key+id),/Refresh the roster/)
  }
  await assert.rejects(verify(null,['b']),/twice/)
})

test('draw retries recheck shared hours for all options without reading bye or unscheduled calendars',async()=>{
  const aliases=new Map(['a','b','c','d','e'].map(id=>[id,id]))
  const pairs=[{players:['a','b'],startsAt:'2027-03-22T19:00Z',alternatives:['2027-03-28T22:00Z']},
    {players:['c','d'],startsAt:null,alternatives:[]}]
  const verify=(changed,hours)=>verifyDrawRoster(pairs,['e'],aliases,async(kind,id)=>{
    if(kind!=='players')return {alias:id}
    assert.ok(['a','b'].includes(id))
    return id===changed?hours&&{hours}:{hours:'1'.repeat(168)}
  })
  await verify()
  for(const id of ['a','b']){
    await verify(id,player(id,[19,167]).hours)
    for(const hours of [undefined,player(id,[19]).hours,player(id,[167]).hours])
      await assert.rejects(verify(id,hours),/no longer suits/)
  }
})

test('dated fixtures use Irish time, skip expired slots and respect clock changes', () => {
  const schedule = (weekOf, slots, notBefore) =>
    countyRound(5, [player('a', slots), player('b', slots)], 1, {weekOf, notBefore}).fixtures[0]
  assert.equal(schedule('2026-12-14', [19]).startsAt, '2026-12-14T19:00:00.000Z')
  assert.equal(schedule('2026-06-01', [0]).startsAt, '2026-05-31T23:00:00.000Z')
  assert.equal(schedule('2026-06-01', [167]).startsAt, '2026-06-07T22:00:00.000Z')
  const cutoff = Date.parse('2026-06-01T18:00:00Z')
  assert.equal(schedule('2026-06-01', [18, 19], cutoff).suggestedHour, 19)
  assert.equal(schedule('2026-06-01', [18], cutoff).startsAt, null)
  assert.equal(schedule('2026-03-23', [145, 146]).startsAt, '2026-03-29T01:00:00.000Z')
  assert.equal(schedule('2026-10-19', [145, 146]).startsAt, '2026-10-25T02:00:00.000Z')
  assert.equal(schedule('2026-10-19', [145]).startsAt, null)
  assert.throws(() => schedule('2026-06-02', [0]))
  assert.throws(() => schedule('2026-02-30', [0]))
})

const player = (uid, slots = [], county = 5) => ({
  uid, county, hours: Array.from({length: 168}, (_, i) => slots.includes(i) ? '1' : '0').join('')
})

test('weekly allocator avoids off-hour fixtures and releases unused alternatives',()=>{
  const weekOf='2026-12-14'
  const stamp=minutes=>({toMillis:()=>Date.parse(weekOf)+minutes*60000})
  const match={players:['a','c'],at:stamp(18*60+32),alternatives:[stamp(20*60)],confirmed:[],status:'invited'}
  const players=['a','b'].map(id=>player(id,[18,19,20,21]))
  const suggest=fixtures=>countyRound(5,players,1,{weekOf,reserved:fixtureReservations(fixtures)}).fixtures[0].suggestedHour
  assert.equal(suggest([match]),21)
  assert.equal(suggest([{...match,status:'accepted'}]),20)
  assert.equal(suggest([{...match,status:'cancelled'}]),18)
  assert.equal(suggest([{...match,status:'accepted',confirmed:['a','c']}]),18)
  assert.equal(suggest([{...match,players:['c','b'],at:stamp(17*60+59)}]),19)
  assert.equal(suggest([{...match,players:['d','c']}]),18)
})

test('weekly offers respect both calendars and favour different days',()=>{
  const weekOf='2026-12-14'
  const iso=h=>new Date(Date.parse(weekOf)+h*3600000).toISOString()
  const reserved=new Map([['a',new Set([Date.parse(iso(18))])],['b',new Set([Date.parse(iso(19))])]])
  const schedule=slots=>countyRound(5,[player('a',slots),player('b',[18,19,20,21,44,68,92])],1,{weekOf,reserved}).fixtures[0]
  const options=schedule([17,18,19,20,21,44,68,92])
  assert.equal(options.startsAt,iso(20))
  assert.deepEqual(options.alternatives,[iso(44),iso(68)])
  assert.deepEqual(schedule([20,21,44]).alternatives,[iso(44),iso(21)])
  assert.deepEqual(schedule([18,19]),{players:['a','b'],suggestedHour:null,startsAt:null,alternatives:[]})
  assert.throws(()=>countyRound(5,[player('a')],1,{reserved}))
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
