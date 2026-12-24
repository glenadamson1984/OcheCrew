import test from 'node:test'
import assert from 'node:assert/strict'
import {compareRival,openingPairs,opponentPreview,finalistRoute,eventPayouts,rankings,eventDraw,rivalForm} from '../virtual-rankings.mjs'
import {settle,fixture,prizes} from '../virtual-game.mjs'

test('all draws pay the correct prize pool and honour actual head-to-head wins and losses',()=>{
  for(let season=1;season<=12;season++)for(let event=0;event<4;event++)for(let place=0;place<4;place++){
    const awards=eventPayouts(season,event,place)
    assert.deepEqual(Object.values(awards).sort((a,b)=>a-b),[100,100,100,100,250,250,500,1000])
    assert.equal(awards.You,prizes[place])
    for(let i=0;i<place;i++)assert.equal(awards[fixture(event,i,50).name],prizes[i])
    if(place<3)assert.ok(awards[fixture(event,place,50).name]>awards.You)
  }
})

test('unranked until a completed event and shared ranks for equal cash',()=>{
  assert.equal(rankings({season:1,results:[],round:2}).player.rank,null)
  const r=rankings({season:1,results:[0]})
  assert.deepEqual(r.rows.map(p=>p.rank),[1,2,3,3,5,5,5,5])
  assert.equal(r.player.change,null)
})

test('fifth event drops first earnings and movement compares with prior table across seasons',()=>{
  const results=[3,0,1,2]
  const before=rankings({season:1,results})
  const state={season:2,archives:{1:results},results:[0]}
  const after=rankings(state)
  assert.equal(after.player.total,950)
  assert.deepEqual(after.events.slice(1),before.events.slice(0,3))
  for(const row of after.rows)assert.equal(row.change,before.rows.find(r=>r.name===row.name).rank-row.rank)
  assert.deepEqual(after,rankings(JSON.parse(JSON.stringify(state))))
})

test('legacy missing results are excluded and no awards are written by viewing',()=>{
  const state={season:3,results:[],history:[{season:1,event:2,round:1,won:false,award:250}]}
  const copy=structuredClone(state)
  const r=rankings(state)
  assert.equal(r.partial,true)
  assert.equal(r.player.total,250)
  assert.deepEqual(state,copy)
})

test('each complete bracket preserves the player route, scores and ranking prizes',()=>{
  for(let season=1;season<=12;season++)for(let event=0;event<4;event++)for(let place=0;place<=3;place++){
    const history=[]
    for(let round=0;round<=Math.min(place,2);round++){
      const won=round<place
      history.push({season,event,round,won,name:fixture(event,round,50).name,wins:won?[2,0]:[1,2]})
    }
    const state={season,history}
    const stages=eventDraw(state,season,event,place)
    assert.deepEqual(stages.map(t=>t.length),[4,2,1])
    assert.deepEqual(eventDraw(JSON.parse(JSON.stringify(state)),season,event,place),stages)
    const awards=eventPayouts(season,event,place)
    for(const [i,ties] of stages.entries()){
      const field=ties.flatMap(t=>[t.winner,t.loser])
      assert.equal(new Set(field).size,field.length)
      if(i)assert.deepEqual(field,stages[i-1].map(t=>t.winner))
      for(const t of ties){
        assert.equal(awards[t.loser],prizes[i])
        assert.ok(awards[t.winner]>awards[t.loser])
        if(t.simulated)assert.match(t.score,/^2–[01]$/)
        else{
          assert.equal(t.score,history[i].won?'2–0':'2–1')
          assert.equal(t.winner,history[i].won?'You':history[i].name)
          assert.equal(t.loser,history[i].won?history[i].name:'You')
        }
      }
    }
    assert.equal(stages.flat().filter(t=>!t.simulated).length,history.length)
    assert.deepEqual(eventDraw({},season,event,place).flat().filter(t=>!t.simulated).map(t=>t.score),history.map(()=>null))
  }
})

test('archived draws keep player scoring separate across seasons and omit missing stats',()=>{
  const game={season:1,event:0,round:0,name:'Rory Flint',won:true,wins:[2,1],scoring:{points:1002,visits:16}}
  const state={season:6,history:[game],result:{...game,season:6,scoring:{points:1002,visits:6}}}
  const player=(s,season)=>eventDraw(s,season,0,1)[0].find(t=>!t.simulated)
  assert.equal(player(state,1).average,'62.6')
  assert.equal(player(state,6).average,'167.0')
  assert.equal(player(state,2).average,null)
  assert.equal(player({...state,history:[{...game,name:'Another rival'}]},1).average,null)
  assert.equal(player({...state,history:[{...game,scoring:{points:0,visits:0}}]},1).average,null)
  assert.equal(player(JSON.parse(JSON.stringify(state)),1).score,'2–1')
})

test('ranking reports explain ties, rival gaps and expiring prizes without changing earnings',()=>{
  const table=results=>rankings({season:1,results}).update
  assert.equal(table([]),'')
  assert.match(table([3]),/enter at #1 with €1,000.*lead .* by €500/)
  assert.match(table([0]),/joint #5.*Level with .*trail .* by €150/)
  assert.doesNotMatch(table([3,0,1]),/drop out/)
  assert.match(table([3,0,1,2]),/Next to drop out .*€1,000 from Galway/)
  const next=rankings({season:2,archives:{1:[3,0,1,2]},results:[0]})
  assert.match(next.update,/down from #2 to joint #4 with €950/)
  assert.match(next.update,/€100 from Galway Harbour Cup \(season 2\) replaced €1,000 from Galway Harbour Cup \(season 1\)/)
  assert.match(next.update,/Next to drop out .*€100 from Cork City Open/)
  assert.match(rankings({season:3,results:[1]}).update,/Recorded events only/)
})

test('scouting uses completed draws and the same four events as the rankings',()=>{
  assert.equal(rivalForm({season:1,results:[]},'Finn Lake'),null)
  const state={season:2,results:[1],archives:{1:[3,2,0,1]}}
  const snapshot=JSON.stringify(state)
  const {rows}=rankings(state)
  for(const row of rows){
    const form=rivalForm(state,row.name)
    if(row.name==='You'){
      assert.equal(form,null)
      continue
    }
    assert.deepEqual(form.finishes.map(f=>[f.season,f.event]),[[2,0],[1,3],[1,2],[1,1]])
    assert.equal(form.total,row.total)
    assert.equal(form.finishes.reduce((n,f)=>n+f.award,0),row.total)
    assert.ok(form.note.includes('#'+row.rank+' in your virtual rankings'))
    assert.deepEqual(rivalForm(JSON.parse(snapshot),row.name),form)
  }
  assert.equal(JSON.stringify(state),snapshot)
})

test('scouting distinguishes simulated finishes and missing or recorded player scores',()=>{
  const state={season:1,results:[1]}
  assert.match(rivalForm(state,'Finn Lake').note,/lost to Nina Bell 2–1 \(simulated\)/)
  assert.match(rivalForm(state,'Rory Flint').note,/lost to you\.$/)
  state.history=[{season:1,event:0,round:0,name:'Rory Flint',won:true,wins:[2,1]}]
  assert.match(rivalForm(state,'Rory Flint').note,/lost to you 2–1\.$/)
})

import {continueTour,reviewTraining,fixtureMail,inboxMatches,readMessage} from '../virtual-inbox.mjs'

test('both final outcomes preserve the simulated road to the final and ranking payouts',()=>{
  for(let season=1;season<=5;season++)for(let event=0;event<4;event++){
    const results=Array(event).fill(0)
    const semi={season,results,round:2,matchDay:7,target:50,
      result:{event,round:1,won:true,name:fixture(event,1,50).name,wins:[2,1],award:0}}
    const next=JSON.parse(JSON.stringify(continueTour(semi)))
    const route=finalistRoute(next)
    const name=fixture(event,2,50).name
    assert.ok(route.startsWith('Simulated results · '+name+' beat '))
    assert.ok(next.inbox[0].body.includes(route))
    assert.equal(finalistRoute({...next,history:[]}),'')
    assert.equal(rankings(next).events.length,event)
    const earlier=eventDraw(next,season,event,3).slice(0,2)
    for(const ties of earlier){
      const win=ties.find(t=>t.winner===name)
      assert.ok(route.includes(win.loser+' '+win.score))
    }
    for(const place of [2,3]){
      const ready=reviewTraining(next,10,place===2?'skip':'done')
      assert.equal(finalistRoute(ready),route)
      const end={...ready,round:0,results:[...results,place],
        result:{event,round:2,name,won:place===3,wins:place===3?[2,1]:[1,2],award:prizes[place]}}
      const draw=eventDraw(end,season,event,place)
      assert.deepEqual(draw.slice(0,2),earlier)
      assert.equal(draw[2][0].winner,place===3?'You':name)
      const awards=rankings(end).events[0].awards
      for(const [i,ties] of draw.entries())for(const t of ties)assert.equal(awards[t.loser],prizes[i])
      assert.equal(awards[draw[2][0].winner],prizes[3])
      assert.deepEqual(rankings({...end,history:[]}).events[0].awards,eventPayouts(season,event,place))
    }
  }
})

test('semi-final preview preserves all four opening ties through elimination or a title run',()=>{
  for(let season=1;season<=12;season++)for(let event=0;event<4;event++){
    const results=Array(event).fill(0)
    const win={event,round:0,won:true,name:fixture(event,0,50).name,wins:[2,0],award:0}
    const next=continueTour({season,results,round:1,matchDay:7,target:50,result:win})
    const preview=opponentPreview(next)
    assert.ok(preview&&next.inbox[0].body.includes(preview))
    assert.equal(opponentPreview({...next,history:[]}),'')
    const ready=JSON.parse(JSON.stringify(reviewTraining(next,10,'skip')))
    assert.equal(opponentPreview(ready),preview)
    assert.equal(rankings(ready).events.length,event)
    const [opening]=eventDraw(ready,season,event,3)
    for(const t of opening.slice(1))assert.ok(preview.includes(t.winner+' '+t.score+' '+t.loser))
    assert.ok(preview.includes(opening[2].winner+' vs '+opening[3].winner))
    const semi={...win,round:1,name:fixture(event,1,50).name}
    const finalist=continueTour({...ready,round:2,result:semi})
    for(const place of [1,2,3]){
      const end={...(place===1?ready:finalist),round:0,results:[...results,place]}
      const draw=eventDraw(end,season,event,place)
      assert.deepEqual(draw[0],opening)
      assert.equal(draw[1][1].winner,opening[2].winner)
      assert.equal(draw[1][1].loser,opening[3].winner)
      const awards=rankings(end).events[0].awards
      for(const [i,ties] of draw.entries())for(const t of ties)assert.equal(awards[t.loser],prizes[i])
      assert.equal(awards[draw[2][0].winner],prizes[3])
      assert.deepEqual(rankings({...end,history:[]}).events[0].awards,eventPayouts(season,event,place))
    }
  }
})

test('published quarter-finals survive an opening loss, reload and archive without repricing older draws',()=>{
  for(let season=1;season<=12;season++)for(let event=0;event<4;event++){
    const pairs=openingPairs(season,event)
    assert.equal(new Set(pairs.flat()).size,8)
    const match={career:true,name:fixture(event,0,50).name,goal:2,wins:[1,1],human:0,
      board:{left:[200,0],visits:[100,180,100,180,101,141]}}
    const end=settle({season,round:0,results:Array(event).fill(0),target:50,match,matchDay:7})
    const draw=eventDraw(end,season,event,0)
    assert.equal(draw[0][0].score,'2–1')
    for(const [i,tie] of draw[0].entries()){
      assert.deepEqual([tie.winner,tie.loser].sort(),[...pairs[i]].sort())
      const semi=draw[1][Math.floor(i/2)]
      assert.ok([semi.winner,semi.loser].includes(tie.winner))
    }
    const saved=JSON.parse(JSON.stringify(continueTour(end)))
    const archived={...saved,season:season+1,results:[],archives:{[season]:saved.results}}
    for(const state of [end,saved,archived]){
      assert.deepEqual(eventDraw(state,season,event,0),draw)
      const awards=rankings(state).events[0].awards
      for(const [i,ties] of draw.entries())for(const t of ties)assert.equal(awards[t.loser],prizes[i])
      assert.equal(awards[draw[2][0].winner],prizes[3])
    }
    delete end.result.fixedDraw
    assert.deepEqual(rankings(end).events[0].awards,eventPayouts(season,event,0))
  }
})

test('later draws keep the route as published and only link the current fixture',()=>{
  for(let event=0;event<4;event++){
    const results=Array(event).fill(0)
    const [opening,semi,final]=[0,1,2].map(i=>fixture(event,i,50).name)
    const result={event,round:0,won:true,name:opening,wins:[2,0],award:0}
    const next=continueTour({season:2,results,round:1,matchDay:7,target:50,result,
      history:[{season:1,event,round:0,won:true,name:opening,wins:[2,1]}]})
    const preview='Quarter-final · You 2–0 '+opening+'\nSemi-final · You vs '+semi
    assert.equal(next.inbox[0].drawProgress,preview)
    const ready=reviewTraining(next,10,event%2?'done':'skip')
    const finalist=JSON.parse(JSON.stringify(continueTour({...ready,round:2,
      result:{...result,round:1,name:semi,wins:[2,1]}})))
    const draws=inboxMatches(finalist.inbox,'draws',opening).map(i=>finalist.inbox[i])
    assert.equal(draws.length,2)
    assert.equal(draws[1].drawProgress,preview)
    assert.equal(draws[0].drawProgress,'Quarter-final · You 2–0 '+opening+
      '\nSemi-final · You 2–1 '+semi+'\nFinal · You vs '+final)
    assert.deepEqual(draws.filter(fixtureMail(finalist)),[draws[0]])
    const read=readMessage(finalist,finalist.inbox.indexOf(draws[1]))
    assert.deepEqual({...read,inbox:finalist.inbox},finalist)
    assert.equal(continueTour(read),read)
  }
})

test('missing earlier history never invents a quarter-final win in the final briefing',()=>{
  const next=continueTour({season:1,results:[],round:2,matchDay:14,target:50,
    result:{event:0,round:1,won:true,name:'Nina Bell',wins:[2,1],award:0}})
  assert.equal(next.inbox[0].drawProgress,'Semi-final · You 2–1 Nina Bell\nFinal · You vs Finn Lake')
})

test('rival comparisons reconcile every prize and identify the next expiring pair across seasons',()=>{
  const state={season:2,results:[0],archives:{1:[3,0,1,2]}}
  const table=rankings(state)
  const before=structuredClone(table)
  for(const row of table.rows.filter(r=>r.name!=='You')){
    const comparison=compareRival(table,row.name)
    assert.equal(comparison.gap,table.player.total-row.total)
    assert.equal(comparison.prizes.reduce((sum,p)=>sum+p.you-p.rival,0),comparison.gap)
    assert.deepEqual(comparison.prizes.map(p=>[p.season,p.event,p.expires]),
      [[2,0,false],[1,3,false],[1,2,false],[1,1,true]])
    const next=compareRival(rankings({...state,results:[0,3]}),row.name)
    assert.deepEqual(next.prizes.slice(1),comparison.prizes.slice(0,3).map((p,i)=>({...p,expires:i===2})))
  }
  assert.deepEqual(table,before)
})

test('rival comparisons handle ties, first events, unranked saves and unknown players',()=>{
  assert.equal(compareRival(rankings({season:1,results:[]}),'Rory Flint'),null)
  const first=rankings({season:1,results:[0]})
  const tied=first.rows.find(r=>r.name!=='You'&&r.rank===first.player.rank)
  assert.equal(compareRival(first,tied.name).gap,0)
  assert.equal(compareRival(first,tied.name).prizes[0].expires,false)
  assert.equal(compareRival(first,'You'),null)
  assert.equal(compareRival(first,'Unknown'),null)
})
