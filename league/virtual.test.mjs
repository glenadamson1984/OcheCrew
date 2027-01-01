import test from 'node:test'
import assert from 'node:assert/strict'
import {quickForm,replayFrames,replayLine,practiceForm,practiceRival,repeatFormat,cpu,nextLeg,play,settle,fixture,legHistory,confirmQuick} from '../virtual-game.mjs'
import {visit} from '../score.mjs'

test('CPU plays legal visits and finishes near its target over 300 legs',()=>{
  let seed=123
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  for(const average of [22,40,55,75,90,109]){
    let count=0
    for(let leg=0;leg<300;leg++){
      let board={left:[501],visits:[]}
      while(board.left[0]){
        assert.ok(board.visits.length<150)
        const points=cpu(board.left[0],average,random)
        board=visit(board,points,true)
        assert.equal(board.visits.at(-1),points)
        count++
      }
    }
    const pace=501*300/count
    assert.ok(Math.abs(average-pace)<6,average+' vs '+pace)
  }
})
const match=nextLeg({wins:[0,0],goal:2,start:301,average:50})
test('reject impossible totals, respect cancel, undo both turns and stop at checkout',()=>{
  assert.throws(()=>play(match,'179'))
  const a=play(match,'180')
  assert.deepEqual(a.previous,match.board)
  assert.equal(play(a,'121',()=>false),a)
  assert.equal(play(a,'120').board.left[0],121)
  const b=play(a,'121')
  assert.equal(b.board.visits.length,3)
  const next=settle({match:b}).match
  assert.equal(next.human,1)
  assert.equal(next.board.visits.length,1)
  assert.deepEqual(next.wins,[1,0])
})
test('CPU checkout wins the match and quick play leaves the tour alone',()=>{
  const m=play({...match,wins:[0,1],board:{left:[90,40],visits:[]}},'0',undefined,()=>0)
  const state=settle({match:m,round:1,results:[3]})
  assert.equal(state.result.won,false)
  assert.deepEqual(state.results,[3])
  assert.equal(state.round,1)
})
test('finish a tour with a title and losses at every stage',()=>{
  let state={round:0,results:[]}
  for(const place of [3,0,1,2]){
    for(let r=0;r<=Math.min(place,2);r++){
      const win=r<place
      const m={...match,career:true,wins:[1,1],board:{left:win?[0,20]:[20,0]}}
      state=settle({...state,match:m})
      assert.equal(state.round,win&&r<2?r+1:0)
    }
  }
  assert.deepEqual(state.results,[3,0,1,2])
  assert.equal(fixture(3,2,50).average,59)
})

test('leg history preserves alternating throw, zero visits and the saved checkout',()=>{
  const match={human:1,board:{left:[121,0],visits:[100,180,80,0,0,121]}}
  const before=structuredClone(match)
  assert.deepEqual(legHistory(match),[
    {player:true,points:121,left:0},
    {player:false,points:0,left:121},
    {player:true,points:0,left:121},
    {player:false,points:80,left:121},
    {player:true,points:180,left:121},
    {player:false,points:100,left:201}
  ])
  assert.deepEqual(match,before)
})

test('undo removes both visits from history and a fresh leg starts empty',()=>{
  const m=nextLeg({start:501,wins:[0,0],average:50})
  const played=play(m,'100')
  assert.deepEqual(legHistory(played)[1],{player:true,points:100,left:401})
  assert.deepEqual(legHistory({...played,board:played.previous}),[])
})

test('Quick Match retains confirmed legs across reload and changes of throw',()=>{
  const match={name:'CPU',career:false,start:301,goal:2,average:45,wins:[0,0],human:0,
    board:{left:[0,241],visits:[180,60,121]}}
  const first=JSON.parse(JSON.stringify(confirmQuick({match,results:[2]})))
  assert.equal(first.quickHistory,undefined)
  assert.equal(confirmQuick(first),first)
  const second=confirmQuick({...first,match:{...first.match,board:{left:[0,201],visits:[180,100,121]}}})
  const done=confirmQuick({...second,match:{...second.match,board:{left:[0,241],visits:[170,60,131]}}})
  assert.deepEqual(done.results,[2])
  assert.deepEqual(done.quickHistory,[done.result.card])
  assert.deepEqual(done.result.card.wins,[2,1])
  assert.deepEqual(done.result.card.legs.map(l=>[l.won,l.points,l.visits,l.high,l.finish]),
    [[true,301,2,180,121],[false,100,1,100,121],[true,301,2,170,131]])
  assert.equal(confirmQuick(done),done)
})

test('Quick Match keeps ten recent cards and leaves missing legacy legs absent',()=>{
  const match={career:false,start:301,goal:2,average:45,wins:[0,1],human:1,
    board:{left:[0,201],visits:[180,100,121]}}
  const done=confirmQuick({match,quickHistory:Array.from({length:10},(_,i)=>i)})
  assert.equal(done.quickHistory.length,10)
  assert.equal(done.quickHistory.at(-1),8)
  assert.deepEqual(done.result.card.legs.map(l=>l.number),[2])
  const pub={match:{...match,pub:1}}
  assert.equal(confirmQuick(pub),pub)
})

test('501 rehearsal uses the rival profile and only writes a practice scorecard',()=>{
  for(const [name,pace] of [['Unknown',50],['Nina Bell',21],['Nina Bell',111],['Nina Bell',50.1],['Nina Bell',NaN]]){
    assert.equal(practiceRival(name,pace),null)
  }
  for(const [name,pace] of [['Rory Flint',22],['Nina Bell',50],['Zara King',110]]){
    const rival=practiceRival(name,pace)
    let match=nextLeg({...rival,start:501,goal:1,career:false,wins:[0,0]})
    const random=()=>0.25
    match=play(match,'180',undefined,random)
    assert.equal(match.board.visits[1],cpu(501,pace,random,name))
    assert.notEqual(match.board.visits[1],cpu(501,pace,random))
    match=play(JSON.parse(JSON.stringify(match)),'180',undefined,random)
    match=play(match,'141',undefined,random)
    const state=confirmQuick({match,results:[],round:0})
    assert.equal(state.quickHistory[0].rival,name)
    assert.equal(state.quickHistory[0].average,pace)
    assert.equal(state.result.won,true)
    assert.equal(state.round,0)
    assert.deepEqual(state.results,[])
    assert.equal(confirmQuick(state),state)
  }
})

test('practice form separates opponents and targets and weights scoring by visits',()=>{
  const card=(points,visits,rival='Nina Bell',average=50)=>({
    start:501,goal:1,average,rival,legs:[{points,visits,won:points===501}]
  })
  const cards=[card(501,3),card(501,5,'Rory Flint'),card(501,4,'Nina Bell',60),
    {...card(501,6),rival:undefined},card(0,0),card(0,7)]
  const before=JSON.stringify(cards)
  assert.deepEqual(practiceForm(cards,50,'Nina Bell'),{
    count:2,wins:1,best:3,average:'50.1',trend:['0.0','167.0']
  })
  assert.equal(practiceForm(cards,50).best,6)
  assert.equal(practiceForm(cards,60,'Nina Bell').best,4)
  assert.equal(practiceForm(cards,60),null)
  assert.equal(JSON.stringify(cards),before)
})

test('practice form keeps only recent comparable legs and never invents a win',()=>{
  const cards=Array.from({length:11},(_,i)=>({start:501,goal:1,average:40,
    legs:[{points:i===10?501:100-i,visits:5,won:i===10}]}))
  const form=practiceForm(cards,40)
  assert.equal(form.count,10)
  assert.equal(form.best,null)
  assert.deepEqual(form.trend,['19.2','19.4','19.6','19.8','20.0'])
})

import {rivalSample,rivalScoring} from '../virtual-game.mjs'

test('scout breakdown uses the same three confirmed meetings as the weighted average',()=>{
  const name='Rory Flint'
  const game=(day,points,visits)=>({name,day,won:day===14,scoring:{points,visits}})
  const history=[game(0,180,1),game(7,0,2),game(14,300,4),game(21,400,4),
    {...game(28,180,1),name:'Nina Bell'},{...game(35,150,1),won:undefined},
    {name,won:true},game(42,181,1),game(49,0,0),null]
  const saved=JSON.stringify(history)
  const sample=rivalSample(JSON.parse(saved),name)
  assert.deepEqual(sample.map(g=>g.day),[7,14,21])
  assert.match(rivalScoring(sample),/70.0 points per visit across 10 visits/)
  assert.match(rivalScoring(history,game(56,70,1)),/level with your 70.0 average/)
  assert.deepEqual(rivalSample(history,'Sam Quinn'),[])
  assert.deepEqual(rivalSample(null,name),[])
  rivalSample(history,name).reverse()
  assert.equal(JSON.stringify(history),saved)
})

test("confirmed leg replay respects the throw, zero scores and final checkout after reload", () => {
  const match = { career:false, name:"CPU", start:301, goal:2, average:40,
    human:1, wins:[0,1], board:{left:[0,121],visits:[180,0,0,180,121]} };
  const state = confirmQuick({match});
  const leg = JSON.parse(JSON.stringify(state.quickHistory[0].legs[0]));
  const before = JSON.stringify(leg);
  const rows = replayFrames(301,leg);
  assert.deepEqual(rows[0],{player:false,value:180,you:301,opponent:121});
  assert.equal(replayLine(rows[1],"Jo"),"You scored 0 · You 301 · Jo 121");
  assert.equal(replayLine(rows.at(-1),"Jo"),"Jo checked out 121 · You 121 · Jo 0");
  assert.equal(JSON.stringify(leg),before);
  for(const trace of [undefined,[],[180,0,0,180,120],[179,0,0,180,122],Array(257).fill(0)])
    assert.deepEqual(replayFrames(301,{...leg,trace}),[]);
  assert.deepEqual(replayFrames(301,{...leg,won:true}),[]);
  assert.deepEqual(replayFrames(301,{...leg,points:181}),[]);
});

import { unfinishedChances, nextChance, replaySteps } from '../virtual-game.mjs'

test('revisit only unfinished human checkouts, including a zero visit and alternate opener',()=>{
  const leg={number:2,trace:[180,132,0,48,0,0,0,81,0,40],won:true,finish:40,visits:5,points:301,high:132}
  const frames=replayFrames(301,leg)
  const chances=unfinishedChances(frames)
  assert.deepEqual(chances,[{index:5,points:121},{index:7,points:121}])
  assert.equal(nextChance(chances,0),5)
  assert.equal(nextChance(chances,5),7)
  assert.equal(nextChance(chances,9),5)
  assert.equal(nextChance(unfinishedChances(replayFrames(301,{...leg,trace:null})),0),undefined)
  const loss={number:1,trace:[180,180,81,121],won:false,finish:121,visits:2,points:261,high:180}
  assert.deepEqual(unfinishedChances(replayFrames(301,loss)),[{index:2,points:121}])
})

import { undoVisit, canRedoVisit, redoVisit } from '../virtual-game.mjs'

test('redo restores the exact turn, including a CPU finish, only on its own board',()=>{
  const previous={left:[40,80],visits:[100]}
  for(const board of [
    {left:[40,0],visits:[100,80]},
    {left:[0,20],visits:[100,60,40]},
    {left:[20,80],visits:[100,0,20]}
  ]){
    const original={human:1,board,previous,average:50}
    const back=undoVisit(original)
    assert.deepEqual(back.board,previous)
    assert.equal(redoVisit(back).board,board)
    assert.equal(redoVisit(back).previous,back.board)
    assert.equal(canRedoVisit({...back,paused:true}),false)
    assert.equal(canRedoVisit(JSON.parse(JSON.stringify(back))),false)
    assert.equal(canRedoVisit(play(back,'20',()=>true,()=>0.5)),false)
    assert.equal(canRedoVisit({board:previous}),false)
    assert.equal(canRedoVisit(redoVisit(back)),false)
  }
})

import { correctionLine } from '../virtual-game.mjs'

test('repeated undo stops at the CPU opener and redo follows only the chosen branch',()=>{
  const start={human:1,average:40,board:{left:[241,301],visits:[60]},previous:null}
  const first=play(start,'0',()=>true,()=>0.5)
  const second=play(first,'180',()=>true,()=>0.5)
  const won=play(second,'121')
  const back=undoVisit(won)
  assert.deepEqual(back,second)
  assert.equal(correctionLine(back),'Undo · You 180 · CPU '+second.board.visits.at(-1)+' → Left · You 301 · CPU '+first.board.left[0]+'\nRedo · You 121 → Your checkout · Confirm leg to count it')
  const earlier=undoVisit(back)
  assert.deepEqual(earlier,first)
  const all=undoVisit(earlier)
  assert.deepEqual(all,start)
  assert.equal(undoVisit(all),all)
  assert.deepEqual(redoVisit(redoVisit(redoVisit(all))),won)
  const changed=play(earlier,'100',()=>true,()=>0.5)
  assert.equal(canRedoVisit(changed),false)
  const replay=redoVisit(undoVisit(changed))
  assert.deepEqual(replay,changed)
  assert.equal(canRedoVisit(replay),false)
  const loaded=JSON.parse(JSON.stringify(back))
  assert.equal(canRedoVisit(loaded),false)
  assert.deepEqual(undoVisit(loaded),first)
})

import { visitEdit, correctionUndoLabel, undoCorrection } from '../virtual-game.mjs'

test('editing a net visit preserves later scores and rebuilds undo for either opener',()=>{
  for(const human of [0,1]){
    const start={human,start:301,average:40,board:human?{left:[241,301],visits:[60]}:{left:[301,301],visits:[]}}
    const first=play(start,'100',()=>true,()=>0.5)
    const game=play(first,'80',()=>true,()=>0.5)
    const snapshot=JSON.stringify(game)
    for(const input of ['','100','-4','179','1.2'])assert.ok(!visitEdit(game,human,input).match)
    assert.ok(!visitEdit(game,1-human,'40').match)
    assert.ok(!visitEdit({...game,paused:true},human,'40').match)
    assert.ok(!visitEdit(play(game,'121'),human,'40').match)
    assert.equal(visitEdit(game,human,'').label,'Started on 301 · Originally left 201.')
    const preview=visitEdit(game,human,'60')
    assert.equal(preview.alternate,'241')
    assert.equal(visitEdit(game,human,preview.alternate,true).alternate,'60')
    assert.equal(visitEdit(game,human,'301',true).alternate,'0')
    assert.equal(visitEdit(game,human,'0').alternate,'301')
    assert.equal(visitEdit(game,human+2,'161').alternate,'40')
    for(const invalid of ['','179','100','-1'])
      assert.equal(visitEdit(game,human,invalid).alternate,undefined)
    assert.equal(preview.label,visitEdit(game,human,'241',true).label)
    assert.ok(preview.label.includes('241 left after visit '+(human+1)+' · Now 161 left · Checkout '))
    assert.equal(visitEdit(game,human,'0').label,'100 → 0 scored · 301 left after visit '+(human+1)+' · Now 221 left')
    assert.equal(visitEdit(game,human+2,'161').label,'80 → 161 scored · Now 40 left · Checkout D20')
    const updated=preview.match
    assert.deepEqual(visitEdit(game,human,'241',true).match,updated)
    assert.deepEqual(visitEdit(game,human+2,'141',true).match,visitEdit(game,human+2,'60').match)
    assert.deepEqual(visitEdit(game,human,'301',true).match,visitEdit(game,human,'0').match)
    for(const input of ['','0','1','302','122','201','-3'])assert.ok(!visitEdit(game,human,input,true).match)
    assert.ok(!visitEdit(game,human+2,'202',true).match)
    assert.equal(updated.board.left[human],161)
    assert.equal(updated.board.left[1-human],game.board.left[1-human])
    assert.deepEqual(updated.board.visits.slice(human+1),game.board.visits.slice(human+1))
    assert.equal(undoVisit(updated).board.left[human],241)
    assert.deepEqual(undoVisit(undoVisit(updated)).board,start.board)
    const near=visitEdit(game,human+2,'140').match
    for(const n of ['160','161','180'])assert.ok(!visitEdit(near,human,n).match)
    assert.equal(visitEdit(near,human,'0').match.board.left[human],161)
    assert.equal(JSON.stringify(game),snapshot)
  }
})

import { checkoutReport, checkoutSummary, cardStats, legSummary, legScoring, finishWindow, legComparison } from '../virtual-game.mjs'

test('checkout visits honour alternate openers, exclude bogey numbers and preserve legacy cards',()=>{
  const first={number:1,trace:[132,180,48,0,0,121],won:false,finish:121,visits:3,points:180,high:132}
  const second={number:2,trace:[180,180,0,0,0,81,0,40],won:true,finish:40,visits:4,points:301,high:180}
  const card={start:301,legs:[first,second],wins:[1,1]}
  const before=JSON.stringify(card)
  assert.deepEqual(checkoutReport(card),{
    scoring:[
      'You · 7 visits · 68.7 per visit · High 180\n100–139 × 1 · 140–179 × 0 · 180 × 1',
      'CPU · 7 visits · 68.7 per visit · High 180\n100–139 × 1 · 140–179 × 0 · 180 × 2'
    ],
    player:{chances:4,made:1},opponent:{chances:5,made:1},retry:{points:121,count:3},retries:[{points:121,count:3}]
  })
  assert.equal(JSON.stringify(card),before)
  for(const legs of [[first],[second,first],[first,{...second,trace:null}],[first,{...second,points:200}]])
    assert.equal(checkoutReport({...card,legs}),null)
  assert.equal(checkoutReport({...card,wins:[2,0]}),null)
  const clean=checkoutReport({start:301,wins:[1,0],legs:[
    {number:1,trace:[180,40,121],won:true,finish:121,visits:2,points:301,high:180}
  ]})
  assert.equal(clean.retry,null)
  assert.deepEqual(clean.retries,[])
  assert.equal(checkoutSummary(clean),'You · 1 of 1   /   CPU · no chances')
})

import { careerFinish, settle as settleForPractice } from '../virtual-game.mjs'

test('career practice comes from the confirmed final leg and skips incomplete or stale scores',()=>{
  const match={pub:true,name:'Jo',human:0,start:301,goal:1,wins:[0,0],
    board:{left:[0,181],visits:[180,60,81,60,40]}}
  const result=m=>settleForPractice({match:m}).result
  const card=result(match)
  assert.equal(careerFinish(JSON.parse(JSON.stringify(card))),121)
  assert.equal(card.trace,undefined)
  assert.equal(careerFinish(result({...match,board:{left:[0,241],visits:[180,60,121]}})),121)
  assert.equal(careerFinish(result({...match,board:{left:[181,0],visits:[60,180,60,121]}})),121)
  assert.equal(careerFinish(result({...match,board:{...match.board,left:[0,140]}})),null)
  assert.equal(careerFinish(result({...match,board:{left:[0,140]}})),null)
  assert.equal(careerFinish({...card,practiceFinish:169}),null)
  assert.equal(careerFinish({}),null)
  assert.equal(result({...match,goal:2}),undefined)
  const alternate={...match,career:true,pub:false,goal:2,human:1,wins:[1,0],
    scoring:{legs:1,points:301,visits:3,high:120},board:{left:[121,0],visits:[60,180,60,81,60,40]}}
  assert.equal(careerFinish(settleForPractice({match:alternate,round:0,results:[]}).result),121)
})

import { restoreQuickSetup, hasGameProgress, readStandalone } from "../virtual-game.mjs";

test("standalone recovery distinguishes missing games from unreadable progress", () => {
  assert.equal(readStandalone(null, "quick"), null);
  for (const raw of ["", "{", "null", "[]", "{}", '{"start":501,"match":{}}'])
    assert.throws(() => readStandalone(raw, "quick"));
  assert.throws(() => readStandalone('{"size":8,"players":[],"results":[]}', "cup"));
  assert.throws(() => readStandalone('{"fixtures":true,"results":[]}', "league"));
  const saved = { start: 501, goal: 1, results: [], match: {
    human: 0, name: "CPU", wins: [0, 0], paused: true, draft: "04",
    board: { left: [401, 441], visits: [100, 60] }
  } };
  assert.deepEqual(readStandalone(JSON.stringify(saved), "quick"), saved);
});


test('restore undo from validated visits without inventing a CPU reply',()=>{
  for(const human of [0,1]){
    const opening=human?[60]:[]
    const load=(visits,remaining,other,previous)=>{
      const left=human?[other,remaining]:[remaining,other]
      const match={start:301,human,wins:[human,0],previous,board:{left,visits:[...opening,...visits]}}
      return readStandalone(JSON.stringify({match,results:[]}), 'quick').match
    }
    const cpu=human?241:301
    for(const previous of [undefined,{}, {left:[2,2],visits:[]}]){
      const active=load([0,40],301,cpu-40,previous)
      const back=undoVisit(active)
      assert.deepEqual(back.board.visits,opening)
      assert.equal(back.board.left[1-human],cpu)
      assert.deepEqual(redoVisit(back).board,active.board)
      const won=load([180,60,121],0,cpu-60,previous)
      const before=undoVisit(won)
      assert.equal(before.board.left[human],121)
      assert.deepEqual(before.board.visits,[...opening,180,60])
      assert.deepEqual(redoVisit(before).board,won.board)
    }
    assert.ok(!load([179,60],122,cpu-60,{}).previous)
    assert.ok(!load([60,40],240,cpu-40,{}).previous)
    assert.ok(!load([100],201,cpu,{}).previous)
    const lost=load([60,180,60,cpu-180],181,0)
    assert.deepEqual(undoVisit(lost).board.visits,[...opening,60,180])
  }
})

test('history rematches copy only the validated format for the selected mode',()=>{
  const quick={start:301,goal:5,average:50}
  const card={...quick,wins:[5,2],draft:'100',career:true,legs:[]}
  assert.deepEqual(repeatFormat(card,false),{...quick,name:'CPU'})
  assert.equal(repeatFormat(card,true),null)
  const rival={start:501,goal:1,rival:'Rory Flint',average:22}
  assert.deepEqual(repeatFormat(rival,true),{start:501,goal:1,name:'Rory Flint',average:22,rehearsal:true})
  assert.equal(repeatFormat(rival,false),null)
  assert.equal(repeatFormat({...rival,rival:'Unknown'},true),null)
  assert.equal(repeatFormat({...rival,rival:null,average:45},true).name,'CPU')
  for(const c of [null,{...quick,goal:4},{...quick,start:101},{...quick,average:101}])
    assert.equal(repeatFormat(c,false),null)
})


test('checkout practice groups only human unfinished visits by frequency then first appearance',()=>{
  const leg={number:1,trace:[180,180,41,0,40,0,0,0,0,0,40],won:true,finish:40,visits:6,points:301,high:180}
  const card={start:301,legs:[leg],wins:[1,0]}
  const report=checkoutReport(card)
  assert.deepEqual(report.retries,[{points:40,count:2},{points:121,count:1},{points:80,count:1}])
  assert.deepEqual(report.retry,report.retries[0])
  assert.equal(report.player.made,1)
  assert.equal(report.player.chances,5)
})

test('revert an earlier correction without replaying later visits or saving undo state',()=>{
  for(const human of [0,1]){
    const start={human,start:301,average:40,board:human?{left:[241,301],visits:[60]}:{left:[301,301],visits:[]}}
    const first=play(start,'100',()=>true,()=>0.5)
    const game=play(first,'80',()=>true,()=>0.5)
    const edited=visitEdit(game,human,'0').match
    assert.equal(correctionUndoLabel(edited),'Undo correction · Visit '+(human+1)+' → 100')
    assert.equal(correctionUndoLabel({...edited,paused:true}),'')
    assert.equal(correctionUndoLabel(JSON.parse(JSON.stringify(edited))),'')
    assert.equal(correctionUndoLabel(play(edited,'20',()=>true,()=>0.5)),'')
    const restored=undoCorrection(edited)
    assert.deepEqual(restored.board,game.board)
    assert.equal(undoCorrection(restored),restored)
    assert.deepEqual(undoVisit(restored).board,first.board)
    assert.equal(canRedoVisit(restored),false)
    const second=visitEdit(edited,human,'60').match
    assert.deepEqual(undoCorrection(second).board,edited.board)
    assert.equal(correctionUndoLabel(undoCorrection(second)),'')
  }
})

test('personal replay steps keep original visit indices with either opener and a CPU finish',()=>{
  assert.equal(replaySteps([],0,true),null)
  for(const first of [0,1]){
    const frames=Array.from({length:6+first},(_,i)=>({player:i%2===first}))
    const start=replaySteps(frames,0,true)
    assert.deepEqual(start,{index:first,position:0,count:3,previous:first+4,next:first+2})
    assert.equal(replaySteps(frames,first+3,true).index,first+2)
    assert.equal(replaySteps(frames,frames.length-1,true).next,first)
    assert.equal(replaySteps(frames,first+4,false).next,first+5)
  }
})

test('compare actual scoring bands with a zero visit and unequal visit counts',()=>{
  const leg={number:1,trace:[140,100,0,139,161],won:true,finish:161,points:301,visits:3,high:161}
  const report=checkoutReport({start:301,legs:[leg],wins:[1,0]})
  assert.deepEqual(report.scoring,[
    'You · 3 visits · 100.3 per visit · High 161\n100–139 × 0 · 140–179 × 2 · 180 × 0',
    'CPU · 2 visits · 119.5 per visit · High 139\n100–139 × 2 · 140–179 × 0 · 180 × 0'
  ])
})

test('current leg comparison ignores drafts and rejects inconsistent balances and impossible scores',()=>{
  const m={start:301,human:1,draft:'180',board:{visits:[140],left:[161,301]}}
  assert.equal(legScoring(m)[0],'You · No visits')
  const board={visits:[140,100,0,180,161],left:[0,21]}
  assert.deepEqual(legScoring({...m,board}),[
    'You · 2 visits · 140.0 per visit · High 180\n100–139 × 1 · 140–179 × 0 · 180 × 1',
    'CPU · 3 visits · 100.3 per visit · High 161\n100–139 × 0 · 140–179 × 2 · 180 × 0'
  ])
  assert.equal(legScoring({...m,board:{...board,left:[0,20]}}),null)
  assert.equal(legScoring({...m,board:{visits:[179],left:[122,301]}}),null)
  assert.equal(legScoring({...m,board:{visits:[],left:[301,301]}}),null)
})

test('leg review suggests only verified unfinished player routes, newest distinct first',()=>{
  const m={start:301,human:1,board:{visits:[40,132,40,8,40,0,40,0,40,121,40,40],left:[61,0]}}
  const original=JSON.stringify(m)
  // 169 is a bogey, 161 repeats and 40 was successfully checked out.
  assert.deepEqual(legComparison(m).slice(3),['161 · T20 → T17 → Bull'])
  assert.equal(JSON.stringify(m),original)
  assert.equal(legComparison({...m,board:{...m.board,left:[62,0]}}),null)
  const live={start:301,human:0,board:{visits:[131,0,34,0,32,0,32,0,32],left:[40,301]}}
  assert.deepEqual(legComparison(live).slice(3),['72 · T20 → D6','104 · T18 → Bull','136 · T20 → T20 → D8'])
})

test('finish window shows the minimum legal double-out distance for every leave',()=>{
  const doubles=Array.from({length:20},(_,i)=>2*(i+1)).concat(50)
  const hits=[25,...doubles]
  for(let i=1;i<=20;i++)hits.push(i,i*3)
  const two=new Set(doubles.flatMap(d=>hits.map(h=>h+d)))
  const three=new Set([...two].flatMap(n=>hits.map(h=>h+n)))
  for(let n=2;n<=170;n++){
    const expected=doubles.includes(n)?'1-dart finish':two.has(n)?'2-dart finish':
      three.has(n)?'3-dart finish':'No finish this visit'
    assert.equal(finishWindow(n),expected,String(n))
  }
  for(const n of [0,1,171,501,null,'40'])assert.equal(finishWindow(n),'')
})

test("recover quick settings without changing results, drafts or saved preferences", () => {
  const card = { start: 301, goal: 3, average: 65, wins: [3, 1] };
  const saved = { results: [], result: { card, wins: card.wins }, quickHistory: [card] };
  const original = JSON.stringify(saved);
  for (const pace of ["quick", "average"]) {
    const defaults = { start: 501, goal: 1, [pace]: 45 };
    assert.deepEqual(restoreQuickSetup(saved, defaults), { ...saved, start: 301, goal: 3, [pace]: 65 });
    const match = { start: 501, goal: 2, average: 72, draft: "04", paused: true };
    assert.deepEqual(restoreQuickSetup({ match, [pace]: 25 }, defaults),
      { match, start: 501, goal: 2, [pace]: 25 });
    assert.equal(restoreQuickSetup({ match }, defaults)[pace], 72);
    assert.deepEqual(restoreQuickSetup({ start: 401, goal: 0, [pace]: 101 }, defaults), defaults);
    const other = pace === "quick" ? "average" : "quick";
    assert.equal(restoreQuickSetup({ [other]: 55 }, defaults)[pace], 55);
    assert.equal(JSON.stringify(saved), original);
  }
});

test('standalone recovery protects damaged scorecards and preserves summary-only history',()=>{
  const summary={wins:[1,0],start:501,goal:1,average:45}
  const saved={start:501,results:[],quickHistory:[summary],result:{wins:[1,0],card:summary}}
  assert.deepEqual(readStandalone(JSON.stringify(saved),'quick'),saved)
  for(const card of [null,{}, {...summary,wins:'1-0'}, {...summary,legs:{}},
    {...summary,legs:[null]}, {...summary,legs:[{finish:{}}]}, {...summary,rival:[]}]) {
    assert.throws(()=>readStandalone(JSON.stringify({...saved,quickHistory:[card]}),'quick'),/Unreadable/)
  }
  assert.throws(()=>readStandalone(JSON.stringify({...saved,result:{wins:[1,0],card:{}}}),'quick'),/Unreadable/)
  const match={human:0,wins:[0,0],board:{left:[501,501],visits:[]},quickLegs:[null]}
  assert.throws(()=>readStandalone(JSON.stringify({...saved,match}),'quick'),/Unreadable/)
})

test('partial scorecards keep measured leg scoring without inventing missing figures',()=>{
  const leg={number:1,won:true,visits:2,points:301}
  const stats=l=>cardStats({start:301,wins:[1,0],legs:[l]})
  assert.equal(stats(leg),null)
  assert.deepEqual(legSummary(301,leg),{finish:'Checkout unavailable',scoring:'Your scoring · 301 points in 2 visits · 150.5 per visit'})
  assert.deepEqual(stats({...leg,high:180}),{average:'150.5',high:180,finish:null})
  assert.equal(stats({...leg,high:100}),null)
  assert.equal(legSummary(301,{...leg,visits:1}).scoring,'')
  assert.equal(legSummary(301,{...leg,trace:[0]}).scoring,'')
  assert.equal(legSummary(301,{finish:40}).finish,'Checkout unavailable')
})

test('temporary play distinguishes empty setup from matches, draws, seasons and records',()=>{
  const setup={start:501,goal:1,quickHistory:[],results:[],archive:[]}
  assert.equal(hasGameProgress(null),false)
  assert.equal(hasGameProgress(setup),false)
  for(const progress of [{match:{paused:true}},{match:{}},{result:{}},{size:8},
    {fixtures:[{}]},{results:[{}]},{quickHistory:[{}]},{archive:[{}]}]){
    assert.equal(hasGameProgress({...setup,...progress}),true)
  }
})

test("rematches adjust only a valid Quick Match pace and leave saved results untouched", () => {
  const card = Object.freeze({ start: 301, goal: 3, average: 55, wins: [3, 2], draft: "45" });
  for (const delta of [-5, 0, 5]) {
    assert.deepEqual(repeatFormat(card, false, delta),
      { name: "CPU", start: 301, goal: 3, average: 55 + delta });
  }
  for (const [average, delta] of [[25, -5], [99, 5], [101, -5], [24, 5], [50, 1], [NaN, 0]])
    assert.equal(repeatFormat({ ...card, average }, false, delta), null);
  assert.equal(repeatFormat({ ...card, rival: "Rory Flint" }, false, 5), null);
  assert.equal(repeatFormat({ ...card, start: 501, goal: 1 }, true, 5), null);
});

test("only finished races contribute to Quick Match form and best winning leg", () => {
  const won = { won: true, points: 301, visits: 2, high: 180, finish: 121 };
  const lost = { won: false, points: 200, visits: 4, high: 80, finish: 40 };
  const full = { start: 301, goal: 2, average: 45, wins: [2, 0], legs: [won, won] };
  const defeat = { ...full, wins: [0, 2], legs: [lost, lost] };
  const partial = { ...full, wins: [1, 0], legs: [won] };
  const late = { ...full, wins: [2, 1], legs: [won, won, lost] };
  assert.equal(quickForm([partial, late, full], full), null);
  assert.deepEqual(quickForm([full, partial, late, defeat], full), {
    count: 2, wins: 1, best: 2, average: "83.5", trend: ["50.0", "150.5"]
  });
  assert.equal(quickForm([defeat, defeat], defeat).best, null);
  assert.equal(quickForm([full, ...Array(9).fill(partial), defeat], full), null);
});

import { practiceBenchmark } from "../virtual-game.mjs";
test("practice benchmarks follow the active rival and exclude inconsistent legs", () => {
  const leg = { points: 501, visits: 5, won: true };
  const card = { start: 501, goal: 1, average: 42, rival: "Rory Flint", wins: [1, 0], legs: [leg] };
  const match = { start: 501, goal: 1, name: card.rival, rehearsal: true, average: 42,
    human: 0, board: { left: [441, 460], visits: [60, 41] } };
  const invalid = [{ ...card, wins: [0, 1] }, { ...card, legs: [leg, leg] },
    ...[{ visits: 2 }, { points: 490 }, { trace: [60], number: 1 }, { number: 2 }]
      .map(change => ({ ...card, legs: [{ ...leg, ...change }] }))];
  assert.equal(practiceBenchmark(invalid, match), "");
  assert.equal(practiceBenchmark(undefined, match), "");
  assert.equal(practiceBenchmark([card], { ...match, average: 47 }), "");
  assert.equal(practiceBenchmark([card], { ...match, name: "Nina Bell" }), "");
  assert.equal(practiceBenchmark([card], { ...match, board: { left: [0, 41], visits: [] } }), "");
  assert.equal(practiceBenchmark([...invalid, card], match), "Visit 2 · Best recent win in 5 visits");
  assert.equal(practiceBenchmark([{ ...card, wins: undefined }], match), "Visit 2 · Best recent win in 5 visits");
});

test("named practice rematches preserve the rival and validate both targets", () => {
  const card = Object.freeze({ rival: "Rory Flint", start: 501, goal: 1, average: 42, wins: [1, 0] });
  for (const delta of [-5, 0, 5]) {
    assert.deepEqual(repeatFormat(card, true, delta), {
      name: card.rival, average: 42 + delta, rehearsal: true, start: 501, goal: 1
    });
    assert.equal(repeatFormat(card, false, delta), null);
  }
  for (const [average, delta] of [[22, -5], [110, 5], [21, 5], [111, -5], [42, 1]])
    assert.equal(repeatFormat({ ...card, average }, true, delta), null);
  assert.equal(repeatFormat({ ...card, rival: "Unknown" }, true, 5), null);
});

test("practice pace prompts require a legal finish on the player's turn", () => {
  const card = { start: 501, goal: 1, average: 42, wins: [1, 0],
    legs: [{ points: 501, visits: 5, won: true }] };
  const cue = (left, visits, human = 0) => practiceBenchmark([card], {
    start: 501, goal: 1, average: 42, human, board: { left, visits }
  });
  const scores = [180, 45, 180, 45, 101, 45];
  assert.match(cue([40, 366], scores), /beat it$/);
  assert.match(cue([321, 40], [45, ...scores], 1), /beat it$/);
  assert.match(cue([40, 321], [...scores, 0, 45]), /match it$/);
  assert.doesNotMatch(cue([40, 276], [...scores, 0, 45, 0, 45]), /Check out/);
  assert.doesNotMatch(cue([169, 366], [100, 45, 100, 45, 132, 45]), /Check out/);
  assert.equal(cue([40, 366], [...scores, 0]), "");
});

import * as practiceEngine from '../virtual-game.mjs'
test('confirmed practice compares the full prior window even after reload',()=>{
  const rival='Rory Flint'
  const prior={start:501,goal:1,average:42,rival,wins:[1,0],legs:[{points:501,visits:5,won:true}]}
  const history=[...Array(9).fill({...prior,average:47}),prior]
  for(const visits of [4,5,6]){
    let match=practiceEngine.nextLeg({start:501,goal:1,average:42,name:rival,rehearsal:true,career:false,wins:[0,0]})
    for(const score of ['180','180','101',...Array(visits-4).fill('0'),'40'])
      match=practiceEngine.play(match,score,()=>true,()=>0.5)
    const saved=JSON.parse(JSON.stringify(practiceEngine.confirmPractice({match,quickHistory:history})))
    assert.equal(saved.quickHistory.length,10)
    assert.equal(saved.result.previousBest,5)
    assert.match(practiceEngine.practiceResult(saved.result),visits===4?/Beat/:visits===5?/Matched/:/Leg won/)
    assert.equal(practiceEngine.practiceResult({...saved.result,won:false}),'')
    assert.equal(practiceEngine.practiceResult(practiceEngine.confirmPractice({match,quickHistory:history.slice(0,9)}).result),'')
  }
})

test('undo and redo preview exact balances and pending CPU finishes without scoring',()=>{
  const previous={left:[101,40],visits:[100,100,100,161]}
  for(const cpu of [0,40]){
    const board={left:[41,40-cpu],visits:[...previous.visits,60,cpu]}
    const match={human:0,board,previous}
    const back=undoVisit(match)
    const snapshot=JSON.stringify(back)
    assert.equal(correctionLine(match),'Undo · You 60 · CPU '+cpu+' → Left · You 101 · CPU 40')
    assert.ok(correctionLine(back).endsWith(cpu?'CPU checkout · Confirm leg to count it':'Left · You 41 · CPU 40'))
    assert.equal(JSON.stringify(back),snapshot)
    assert.equal(redoVisit(back).board,board)
  }
})
