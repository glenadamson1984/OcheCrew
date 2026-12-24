import test from 'node:test'
import assert from 'node:assert/strict'
import {qualifyingTrials,continueProResult,proSession,proStakes,proScout,preparePro,pathway,startPro,settlePro} from '../virtual-school.mjs'
import {balance} from '../virtual-budget.mjs'
import {briefingStatus,reviewTraining,continueTour} from '../virtual-inbox.mjs'
import {startSeason} from '../virtual-trophies.mjs'

const initial={results:[0,0,0,0],target:50,ledger:[],season:1,matchDay:70}
function play(s,won){
  let next=startPro(preparePro(s,pathway(s).id,true))
  while(next.match){
    const m=next.match
    const left=[40,40]
    left[won?m.human:1-m.human]=0
    next=settlePro({...next,match:{...m,board:{left,visits:[]}}})
  }
  assert.equal(settlePro(next),next)
  return continueTour(JSON.parse(JSON.stringify(next)))
}
test('qualification locked until tour ends and blocked while another result is pending',()=>{
  const locked={...initial,results:[1,2,3]}
  assert.equal(startPro(locked),locked)
  const pending={...initial,result:{won:true}}
  assert.equal(startPro(pending),pending)
  assert.equal(pathway(initial).day,77)
})
test('two defeats reset trial without a fee, split results allow a decider',()=>{
  let s=play(play(initial,false),false)
  assert.equal(pathway(s).attempt,2)
  assert.equal(pathway(s).stage,0)
  assert.equal(balance(s),0)
  s=play(play(s,true),false)
  assert.equal(pathway(s).stage,2)
  s=play(s,true)
  assert.equal(pathway(s).stage,3)
  assert.match(s.inbox[0].title,/card secured/)
  assert.equal(s.matchDay,105)
})
test('Masters and world retries, payout once, new season retains pro history',()=>{
  let s=play(play(initial,true),true)
  s=play(s,false)
  assert.equal(pathway(s).stage,3)
  s=play(s,true)
  assert.equal(balance(s),500)
  s=play(play(s,true),false)
  assert.equal(pathway(s).stage,4)
  s=play(play(s,true),true)
  assert.equal(pathway(s).stage,6)
  assert.equal(balance(s),2500)
  assert.equal(s.ledger.length,2)
  assert.equal(startPro(s),s)
  assert.equal(s.inbox.filter(m=>m.source==='Virtual News').length,8)
  assert.deepEqual(s.results,initial.results)
  const next=startSeason(s)
  assert.equal(pathway(next),null)
  assert.equal(next.proHistory.length,8)
  assert.equal(pathway({...next,results:initial.results}).stage,0)
})

test('Tuesday drill or skip leads to the same unpaid Saturday qualifier exactly once',()=>{
  const id=pathway(initial).id
  const tuesday=JSON.parse(JSON.stringify(preparePro(initial,id)))
  assert.equal(tuesday.plan[0].day,73)
  assert.equal(tuesday.inbox.length,1)
  assert.equal(preparePro(tuesday,id),tuesday)
  assert.equal(startPro(tuesday),tuesday)
  assert.equal(preparePro(initial,'stale'),initial)
  assert.equal(reviewTraining(tuesday,73,'log',null),tuesday)
  for(const choice of ['done','skip','log']){
    const ready=reviewTraining(tuesday,73,choice,4)
    assert.equal(reviewTraining(ready,73,choice,4),ready)
    assert.equal(ready.sessions[0].score,choice==='log'?4:null)
    assert.equal(ready.inbox[0].proNext,id)
    assert.equal(briefingStatus(ready,tuesday.inbox[0]),{done:'Self-reported · No score',skip:'Skipped',log:'Recorded 4/10'}[choice])
    assert.match(ready.inbox[0].body,/Tess Nolan/)
    assert.doesNotMatch(ready.inbox[0].body,/undefined/)
    assert.equal(pathway(ready).day,77)
    assert.equal(ready.match,undefined)
    const started=startPro(JSON.parse(JSON.stringify(ready)))
    assert.equal(started.match.pro,id)
    assert.equal(started.match.name,'Tess Nolan')
    assert.equal(balance(started),0)
  }
  const hidden=preparePro({...initial,hideTraining:true},id)
  assert.deepEqual(hidden.plan,[])
  assert.equal(hidden.sessions,undefined)
  const next=play(hidden,true)
  assert.equal(preparePro(next,id),next)
  assert.equal(preparePro({...next,hideTraining:false},pathway(next).id).plan[0].day,80)
  assert.deepEqual(startSeason(tuesday).plan,[])
})

test('pro calendar targets measured weaknesses and keeps world final checkout practice',()=>{
  let s={...initial,sessions:[{id:0,score:8},{id:1,score:1}]}
  assert.equal(preparePro(s,pathway(s).id).plan[0].id,1)
  for(let i=0;i<4;i++)s=play(s,true)
  const p=pathway(s)
  assert.equal(p.stage,5)
  const tuesday=preparePro(s,p.id)
  assert.deepEqual(tuesday.plan,[{id:0,day:p.day-4}])
  assert.equal(tuesday.inbox[0].drillId,0)
  assert.match(tuesday.inbox[0].body,/80 · T20 → D10.*8\/10.*9\/10/)
  assert.doesNotMatch(preparePro(s,p.id,true).inbox[0].body,/Optional session/)
  const ready=reviewTraining(tuesday,p.day-4,'done')
  assert.match(ready.inbox[0].body,/World Championship · Final against Zara King/)
  assert.equal(pathway(ready).day,p.day)
})

test('pro reviews use confirmed player visits, exclude tour games and survive reload',()=>{
  let s={...initial,history:[{scoring:{points:120,visits:1}}]}
  for(let i=0;i<5;i++){
    const p=pathway(s)
    let active=startPro(preparePro(s,p.id,true))
    for(let leg=0;leg<p.goal;leg++){
      const m=active.match
      const visits=m.human?[60,180,60,180,60,141]:[180,60,180,60,141]
      const left=m.human?[321,0]:[0,381]
      active=JSON.parse(JSON.stringify(settlePro({...active,match:{...m,board:{left,visits}}})))
      if(leg+1<p.goal)assert.equal(active.proHistory.length,i)
    }
    assert.equal(active.inbox[0].source,'Virtual News')
    const review=active.inbox[1]
    assert.equal(review.source,'Mick · Manager')
    assert.equal(review.day,p.day)
    assert.equal(review.body,active.result.form.body)
    assert.match(review.body,/167.0 points per visit/)
    if(i===0)assert.doesNotMatch(review.body,/earlier measured/)
    else assert.match(review.body,/Level with your 167.0/)
    assert.equal(active.proHistory.at(-1).scoring.visits,p.goal*3)
    assert.equal(settlePro(active),active)
    s=continueTour(active)
  }
  assert.equal(pathway(s).stage,6)
  assert.equal(balance(s),2500)
  assert.equal(s.inbox.filter(m=>m.title.endsWith('review')).length,5)
})

test('a loss records zero visits and offers a drill without inventing missed doubles',()=>{
  const m=startPro(preparePro(initial,pathway(initial).id,true))
  const next=settlePro({...m,match:{...m.match,board:{left:[501,0],visits:[0,180,0,180,0,141]}}})
  assert.equal(next.result.form.drillId,2)
  assert.match(next.result.form.body,/0.0 points per visit across 3 visits/)
  assert.doesNotMatch(next.result.form.body,/missed/)
  assert.equal(next.proHistory[0].scoring.high,0)
})

test('qualifying practice follows the latest pro review across reloads and respects skip',()=>{
  const state={...initial,sessions:[{id:1,score:1}],proHistory:[
    {season:1,won:true,scoring:{points:500,visits:10,high:100}},
    {season:1,won:false,scoring:{points:400,visits:10,high:80}}
  ]}
  const id=pathway(state).id
  const ready=preparePro(JSON.parse(JSON.stringify(state)),id)
  assert.equal(ready.plan[0].id,2)
  assert.match(ready.inbox[0].body,/Scoring rhythm/)
  assert.equal(preparePro(ready,id),ready)
  assert.deepEqual(preparePro(state,id,true).plan,[])
  assert.equal(preparePro({...state,season:2},pathway({...state,season:2}).id).plan[0].id,1)
})

test('qualifying retries carry the same scouting record into the inbox and news',()=>{
  assert.match(proScout(initial,'Tess Nolan'),/Steady scorer.*First recorded meeting/)
  let s=initial
  for(let i=0;i<4;i++)s=play(s,false)
  const note=proScout(s,'Tess Nolan')
  assert.match(note,/0–2.*You 0–1 Tess Nolan.*Tess Nolan has won the last 2/)
  assert.doesNotMatch(note,/deciding leg/)
  assert.ok(preparePro(s,pathway(s).id).inbox[0].body.includes(note))
  const won=play(s,true)
  assert.match(won.inbox[0].body,/You end a run of 2 defeats.*You 1–2 Tess Nolan/)
  assert.match(proScout({...won,season:2},'Tess Nolan'),/1–2/)
})

test('world title reversals, deciding legs and sparse history use recorded evidence',()=>{
  let s=initial
  for(const won of [true,true,true,true,false,true,true])s=play(s,won)
  assert.match(s.inbox[0].body,/reverse the result of your last world final.*You 1–1 Zara King/)
  const sparse={proHistory:[{name:'Zara King',won:false},{name:'Zara King',won:true,wins:[3,2]}]}
  assert.match(proScout(sparse,'Zara King'),/1–1.*3–2.*deciding leg · 1/)
  assert.doesNotMatch(proScout({proHistory:[{name:'Zara King',won:false}]},'Zara King'),/undefined|Last meeting/)
})

test('both briefing outcomes agree with actual opponents from qualification to world title',()=>{
  assert.equal(proStakes(null),null)
  for(const results of [[],[true],[false],[false,true],[false,false],[true,true],
    [true,true,true],[true,true,true,true]]){
    const state=results.reduce(play,initial)
    const before=JSON.stringify(state)
    const p=pathway(state)
    const stakes=proStakes(p)
    const prepared=preparePro(state,p.id)
    for(const won of [true,false]){
      const line=won?stakes.win:stakes.loss
      const next=pathway(play(state,won))
      assert.ok(prepared.inbox[0].body.includes(line))
      if(next.id)assert.ok(line.includes(next.name),line)
      else{
        assert.match(line,/world title/)
        assert.equal(proStakes(next),null)
      }
      if(next.attempt>p.attempt)assert.match(line,/Retry free in trial 2/)
      if(next.stage===2)assert.match(line,/decider/)
      if(p.stage<3&&next.stage===3)assert.match(line,/earn a season tour card/)
      if(!won&&p.stage===5)assert.match(line,/Semi-final/)
    }
    assert.deepEqual(proStakes(pathway(JSON.parse(JSON.stringify(prepared)))),stakes)
    assert.equal(JSON.stringify(state),before)
  }
})

test('result shortcuts match Career home across retries, qualification and the world title',()=>{
  let state=initial
  for(const won of [false,false,true,true,true,true,false,true,true]){
    const fixture=pathway(state)
    let pending=startPro(preparePro(state,fixture.id,true))
    while(pending.match){
      const match=pending.match
      const left=[40,40]
      left[won?match.human:1-match.human]=0
      pending=settlePro({...pending,match:{...match,board:{left,visits:[]}}})
    }
    const snapshot=structuredClone(pending)
    const p=pathway(pending)
    assert.equal(continueProResult(pending,fixture.id),pending)
    assert.equal(preparePro(pending,p.id),pending)
    if(!p.id){
      assert.equal(p.stage,6)
      assert.equal(proSession(pending,p),null)
      assert.equal(continueProResult(pending,p.id),pending)
      break
    }
    const session=proSession(pending,p)
    assert.equal(session.day,pending.matchDay+3)
    if(p.stage===5)assert.equal(session.id,0)
    for(const skip of [true,false]){
      const next=continueProResult(pending,p.id,skip)
      assert.deepEqual(next,preparePro(continueTour(pending),p.id,skip))
      assert.deepEqual(next.plan,skip?[]:[session])
      assert.equal(next.inbox.length,pending.inbox.length+1)
      assert.equal(next.inbox[0].day,skip?p.day:session.day)
      assert.deepEqual(next.ledger,pending.ledger)
      assert.deepEqual(next.proHistory,pending.proHistory)
      assert.equal(next.match,null)
      const loaded=JSON.parse(JSON.stringify(next))
      assert.equal(continueProResult(loaded,p.id,skip),loaded)
      assert.equal(preparePro(loaded,p.id,skip),loaded)
    }
    assert.deepEqual(continueProResult({...pending,hideTraining:true},p.id).plan,[])
    assert.deepEqual(pending,snapshot)
    state=continueTour(pending)
    assert.equal(continueProResult(state,p.id),state)
  }
})

test('qualifying history separates failed trials, deciding legs and new seasons without changing saves',()=>{
  const retry=play(play(initial,false),false)
  const active=play(play(retry,true),false)
  const snapshot=JSON.stringify(active)
  const rows=qualifyingTrials(active.proHistory,1,1)
  assert.deepEqual(rows.map(t=>[t.status,t.wins,t.losses]),[['Trial lost',0,2],['In progress',1,1]])
  assert.equal(JSON.stringify(active),snapshot)
  assert.equal(qualifyingTrials(startSeason(active).proHistory,1,2)[1].status,'Unfinished')
  const earned=play(play(JSON.parse(snapshot),true),true)
  const archived=startSeason(earned)
  const next=play({...archived,results:initial.results},false)
  const history=JSON.parse(JSON.stringify(next.proHistory))
  const trials=qualifyingTrials(history,1,2)
  assert.deepEqual(trials.map(t=>t.status),['Trial lost','Tour card earned'])
  assert.deepEqual(trials[1].matches.map(g=>g.name),['Tess Nolan','Conor Reed','Ava Doyle'])
  assert.deepEqual(trials[1].matches.map(g=>g.day),[91,98,105])
  assert.deepEqual(qualifyingTrials(history,2,2).map(t=>[t.status,t.losses]),[['In progress',1]])
  assert.deepEqual(qualifyingTrials([...history,...history],1,2),trials)
})

test('incomplete qualifying records never imply a card or a failed trial',()=>{
  const games=[{season:1,stage:1,won:true},{season:1,stage:2,won:true},
    {season:1,stage:0,won:false},{season:1,stage:1},{season:1,stage:2,won:false}]
  assert.deepEqual(qualifyingTrials(games,1,1).map(t=>t.status),['Incomplete record','Incomplete record'])
  assert.deepEqual(qualifyingTrials(games,2,2),[])
})

test('trial reports weight visits, compare completed retries only and keep missing scores out',()=>{
  const game=(stage,won,points,visits)=>({stage,season:1,won,scoring:{points,visits}})
  const first=[game(0,false,0,2),game(1,false,300,3)]
  const retry=[game(0,true,501,6),game(1,false,99,4),game(2,true,501,5)]
  const reports=games=>qualifyingTrials(JSON.parse(JSON.stringify(games)),1,1).map(t=>t.scoringNote)
  const [failed,card]=reports([...first,...retry])
  assert.equal(failed,'Trial average · 60.0 points per visit across 5 visits.')
  assert.equal(card,'Trial average · 73.4 points per visit across 15 visits. Above your previous trial average of 60.0.')
  assert.doesNotMatch(reports([...first,retry[0]])[1],/previous/)
  assert.match(reports([...first,...first])[1],/Level with/)
  assert.match(reports([...first,game(0,false,0,4),game(1,false,0,3)])[1],/Below/)
  for(const scoring of [undefined,{points:0,visits:0},{points:181,visits:1}]){
    const incomplete=[first[0],{...first[1],scoring}]
    const [missing,current]=reports([...incomplete,...retry])
    assert.equal(missing,undefined)
    assert.doesNotMatch(current,/previous/)
    assert.equal(reports([...first,...incomplete])[1],undefined)
  }
})

test('Mick saves the same qualifying comparison once in the result and Inbox',()=>{
  let state=initial
  for(const won of [false,false,true,true]){
    const active=startPro(preparePro(state,pathway(state).id,true))
    const board=won?{left:[0,381],visits:[180,60,180,60,141]}:
      {left:[381,0],visits:[60,180,60,180,0,141]}
    const result=settlePro({...active,match:{...active.match,board}})
    const note=qualifyingTrials(result.proHistory,1,1).at(-1).scoringNote
    if(result.proHistory.length%2===0){
      assert.ok(note&&result.result.form.body.endsWith(note))
      assert.equal(result.inbox[1].body,result.result.form.body)
    }else assert.doesNotMatch(result.result.form.body,/Trial average/)
    assert.equal(settlePro(result),result)
    state=continueTour(JSON.parse(JSON.stringify(result)))
  }
  assert.match(state.inbox[1].body,/Above your previous trial average of 40.0/)
})
