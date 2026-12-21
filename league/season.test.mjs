import test from 'node:test'
import {recentPairings} from './season.mjs'

test('preview finds the latest shared draw and bye by identity within four preceding weeks',()=>{
  const one={players:['a','b']},two={players:['c','d']}
  const old=(weekOf,players,mode='intro')=>({mode,weekOf,games:[{players}],byes:['e','f']})
  const records=[old('2026-12-07',['a','b']),old('2026-12-28',['b','a']),
    old('2026-12-14',['a','b']),old('2026-11-30',['c','d']),old('2027-01-04',['c','d']),
    old('2026-12-21',['c','d'],'divisions'),null]
  const {repeats,rests}=recentPairings('2027-01-04',[one,two],['e'],records)
  assert.deepEqual([...repeats],[[one,'2026-12-28']])
  assert.deepEqual(rests,[{id:'e',last:'2026-12-28'}])
  assert.deepEqual(one,{players:['a','b']})
})
import assert from 'node:assert/strict'
import {weekOffset,seedGroups,cycle,schedule,placementStats,projection,countyCutoff,reviewOpening,introductionDraw} from './season.mjs'

test('round one flags a new roster after divisions without warning on introduction draws',()=>{
  const restart=previous=>reviewOpening('2027-01-04',1,null,previous).restart
  assert.match(restart({mode:'divisions',round:2}),/new division cycle.*round 3/)
  assert.doesNotMatch(restart({mode:'divisions',round:999}),/1000/)
  assert.equal(restart({mode:'intro',round:1}),undefined)
  assert.equal(restart(null),undefined)
})

test('division preview retains the roster but blocks skipped rounds and mixed cycles across New Year',()=>{
  const start='2026-12-28'
  const saved={start,weekOf:start,round:1,mode:'divisions',seeds:[{name:'Red',ids:['a','b','c']}]}
  const second={start,weekOf:'2027-01-04',round:2,mode:'divisions'}
  for(const previous of [second,{...second,mode:undefined}]){
    assert.deepEqual(reviewOpening(start,3,saved,previous),{fixed:true,warning:''})
  }
  for(const previous of [undefined,null,saved,{...second,mode:'intro'},{...second,round:3},
    {...second,start:'2026-12-21'},{...second,weekOf:'2027-01-11'}]){
    const review=reviewOpening(start,3,saved,previous)
    assert.equal(review.fixed,true)
    assert.match(review.warning,/Preview only.*round 2.*2027-01-04/)
  }
})

test('later rounds cannot publish from a replacement pool when opening seeds are absent',()=>{
  const start='2026-12-28'
  const saved={start,weekOf:start,round:1,seeds:[{name:'Newbie',ids:['a','b','c']}]}
  assert.deepEqual(reviewOpening(start,1,null),{fixed:false,warning:''})
  assert.deepEqual(reviewOpening(start,2,saved),{fixed:true,warning:''})
  for(const input of [null,{...saved,seeds:[]},{...saved,seeds:[{}]},{...saved,seeds:undefined}]){
    const review=reviewOpening(start,2,input)
    assert.equal(review.fixed,false)
    assert.match(review.warning,/Preview only.*2026-12-28/)
  }
  for(const change of [{round:2},{weekOf:'2027-01-04'},{start:'2026-12-21'}])
    assert.throws(()=>reviewOpening(start,2,{...saved,...change}))
})

test('county preview never breaks a second-place tie by name or seed order',()=>{
  const rows=[10,8,8,6,4,4,2].map((points,id)=>({points,id,played:6}))
  assert.deepEqual(countyCutoff(rows),{top:rows.slice(0,1),tied:rows.slice(1,3)})
  rows[1].points=10
  rows[2].points=6
  assert.deepEqual(countyCutoff(rows),{top:rows.slice(0,2),tied:[]})
  assert.equal(countyCutoff(rows.slice(0,4)),null)
  rows[6].played=0
  assert.equal(countyCutoff(rows),null)
  const level=rows.map(r=>({...r,played:6,points:6}))
  assert.deepEqual(countyCutoff(level),{top:[],tied:level})
})

test('county qualification rejects impossible, duplicate and unsorted final standings',()=>{
  const table=points=>points.map((points,id)=>({id,points,played:3}))
  for(const points of [[6,6,0,0],[6,4,4,0],[6,3,3,0],[0,2,4,6]])
    assert.equal(countyCutoff(table(points)),null)
  for(const patch of [{id:1},{won:0},{lost:1},{points:NaN}]){
    const rows=table([6,4,2,0])
    Object.assign(rows[0],patch)
    assert.equal(countyCutoff(rows),null)
  }
})

const players=['a','b','c','d'].map(uid=>({uid,county:1,level:'Pub player',hours:'1'.repeat(168)}))
test('Monday cycle dates handle year and daylight saving changes',()=>{
  assert.equal(weekOffset('2026-12-28',1),'2027-01-04')
  assert.equal(weekOffset('2027-03-29',-1),'2027-03-22')
  assert.throws(()=>weekOffset('2027-03-30',1))
})
test('weekly introductions rotate opponents, add arrivals and never seed a division cycle',()=>{
  const history=[]
  const seen=new Set()
  const draw=roster=>{
    const seeds=seedGroups(roster)
    const [group]=cycle(seeds,roster).divisions
    const rotation=introductionDraw(group,history)
    const {fixtures,byes}=schedule(group,rotation)
    history.unshift({mode:'intro',rotation,seeds,games:fixtures,byes})
    return [...fixtures.flatMap(g=>g.players),...byes].sort()
  }
  for(let i=0;i<3;i++){
    assert.deepEqual(draw(players),['a','b','c','d'])
    for(const g of history[0].games)seen.add(g.players.sort().join(''))
  }
  assert.equal(seen.size,6)
  assert.deepEqual(draw([...players,{...players[0],uid:'e'}]),['a','b','c','d','e'])
  assert.throws(()=>reviewOpening('2027-01-04',2,history[0]),/Introduction weeks/)
})
test('new arrivals get a first pairing even if every returning player has already had a bye',()=>{
  const original=players.slice(0,3)
  const seeds=seedGroups(original)
  const [before]=cycle(seeds,original).divisions
  const history=[3,2,1].map(rotation=>{
    const {fixtures:games,byes}=schedule(before,rotation)
    return {mode:'intro',rotation,seeds,games,byes}
  })
  const expanded=[...players,{...players[0],uid:'e'}]
  const [after]=cycle(seedGroups(expanded),expanded).divisions
  const {fixtures,byes}=schedule(after,introductionDraw(after,history))
  assert.equal(byes.length,1)
  assert.ok(!history[0].byes.includes(byes[0]))
  for(const id of ['d','e'])assert.ok(fixtures.some(game=>game.players.includes(id)))
})
test('a shrinking introduction roster avoids consecutive byes and respects shared hours on a fresh draw',()=>{
  const roster=players.slice(0,3).map((p,i)=>({...p,hours:(i===2?'01':'10').padEnd(168,'0')}))
  const [group]=cycle(seedGroups(roster),roster).divisions
  const fresh=schedule(group,introductionDraw(group,[]))
  assert.deepEqual(fresh.byes,['c'])
  const history=[{mode:'intro',byes:['c'],games:[{players:['a','b']},{players:['d','e']}]}]
  const draw=schedule(group,introductionDraw(group,history))
  assert.ok(!draw.byes.includes('c'))
})
test('equally fair introduction draws prefer backup times that are still free for both players',()=>{
  const roster=players.map(({uid,...rest},i)=>({...rest,uid,
    hours:(i<2?'110':'101').padEnd(168,'0')}))
  const [group]=cycle(seedGroups(roster),roster).divisions
  const options={weekOf:'2027-01-04'}
  const draw=()=>schedule(group,introductionDraw(group,[],options),options).fixtures
  assert.deepEqual(draw().map(g=>g.players.join('')).sort(),['ab','cd'])
  assert.ok(draw().every(g=>g.alternatives.length===1))
  options.reserved=new Map([['a',new Set([Date.parse('2027-01-04T01:00Z')])],
    ['c',new Set([Date.parse('2027-01-04T02:00Z')])]])
  assert.ok(draw().every(g=>g.startsAt&&!g.alternatives.length))
  assert.equal(introductionDraw(group,[],options),1)
})
test('a changed introduction roster avoids immediate rematches and prefers the oldest repeat',()=>{
  const [group]=cycle(seedGroups(players),players).divisions
  const history=[1,2,3].map(rotation=>({
    mode:'intro',rotation,byes:[],
    games:schedule(group,rotation).fixtures.map(game=>({players:[...game.players].reverse()}))
  }))
  assert.equal(introductionDraw(group,history),3)
  assert.equal(introductionDraw(group,[history[2],history[0],history[1]]),2)
  assert.equal(introductionDraw(group,[history[0],history[1],history[2],history[0]]),3)
  // The fixed rotation still takes precedence for an unchanged roster.
  assert.equal(introductionDraw(group,[{...history[0],seeds:seedGroups(players)},...history.slice(1)]),2)
})
test('editing experience does not switch players mid-cycle or expose their profile',()=>{
  const roster=players.map((p,i)=>i<2?{...p,level:'New player'}:p)
  const seeds=seedGroups(roster,true)
  assert.deepEqual(seeds,[{name:'Blue',ids:['c','d']},{name:'Green',ids:['a','b']}])
  const changed=cycle(seeds,players)
  assert.deepEqual(changed.divisions.map(g=>g.active),[['c','d'],['a','b']])
})
test('frozen roster excludes late joiners, keeps withdrawals private and reads current hours',()=>{
  const seeds=seedGroups(players,true)
  assert.deepEqual(seeds,[{name:'Blue',ids:['a','b','c','d']}])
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
test('season projections exclude conflicting pair results and malformed picks in either order',()=>{
  const fixtures=[['a','b'],['b','a'],['b','c'],['c','c'],['a'],['a','b','c']].map(players=>({players}))
  const picks=[[0,'a'],[1,'b'],[2,'c'],['2','b'],[3,'c'],[4,'a'],[5,'b']]
  for(const order of [picks,[...picks].reverse()]){
    const rows=projection(['a','b','c'],fixtures,new Map(order))
    assert.deepEqual(rows.map(r=>[r.id,r.played,r.points]),[['c',1,2],['a',0,0],['b',1,0]])
  }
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
