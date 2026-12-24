import test from 'node:test'
import assert from 'node:assert/strict'
import {qualifyingInvitation,inboxReports,trainingSummary,trainingIndex,briefingStatus,halfwayReview,fixtureMail,inboxPage,inboxMatches,formReport,reaction,reviseTraining,reviewTraining,openSeason,openingSession,advanceOpening,continueTour,readMessage,rivalry} from '../virtual-inbox.mjs'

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
  assert.equal(end.inbox.length,6)
  assert.match(end.inbox[1].title,/Qualifying School invitation/)
})
test('quick results do not create career mail or change time',()=>{
  assert.deepEqual(continueTour({result:{won:true},matchDay:7}),{result:null,matchDay:7})
})

import {resolveTraining,dateLabel,swapTraining} from '../virtual-calendar.mjs'
import {withBudget,balance,enter} from '../virtual-budget.mjs'
import {startSeason} from '../virtual-trophies.mjs'

test('opening invitation, draw and optional practice stop before paid entry',()=>{
  const first=openSeason(withBudget({season:1,round:0,results:[],match:null}))
  assert.match(dateLabel(first.openingDay),/^Mon/)
  assert.equal(enter(first,true),null)
  const read=readMessage(first,0)
  assert.equal(read.openingDay,first.openingDay)
  const tuesday=advanceOpening(JSON.parse(JSON.stringify(read)),1)
  assert.equal(tuesday.inbox.length,2)
  assert.equal(tuesday.inbox[1].read,true)
  assert.equal(openSeason(tuesday),tuesday)
  assert.equal(advanceOpening(tuesday,1),tuesday)
  assert.equal(tuesday.plan[0].id,0)
  assert.match(dateLabel(tuesday.plan[0].day),/^Tue/)
  for(const choice of ['skip','done']){
    const ready=resolveTraining(tuesday,tuesday.plan[0].day,choice)
    assert.equal(ready.sessions[0].score,null)
    assert.match(dateLabel(ready.matchDay),/^Sat/)
    assert.equal(ready.match,null)
    assert.equal(balance(ready),150)
    assert.equal(enter(ready,false),null)
    assert.equal(balance(enter(ready,true)),50)
  }
  for(const ready of [advanceOpening(first,1,true),advanceOpening({...first,hideTraining:true},1)]){
    assert.deepEqual(ready.plan,[])
    assert.equal(ready.sessions,undefined)
    assert.equal(ready.inbox[0].day,ready.matchDay)
    assert.equal(balance(ready),150)
    const next=openSeason(startSeason({...ready,results:[0,1,2,3]}))
    assert.equal(next.openingDay,ready.matchDay+2)
    assert.equal(advanceOpening(next,1),next)
    assert.equal(next.inbox.length,3)
  }
})

test('manager compares only measured results for the same drill, once per decision',()=>{
  const tuesday=advanceOpening(openSeason(withBudget({season:1,round:0,results:[]})),1)
  const day=tuesday.plan[0].day
  const prior={...tuesday,sessions:[{id:0,choice:'log',score:3},{id:1,score:8},{id:0,choice:'done',score:null}]}
  for(const [score,description] of [[0,/Down 3/],[3,/matched/],[10,/Up 7/]]){
    const ready=JSON.parse(JSON.stringify(reviewTraining(prior,day,'log',score)))
    assert.match(ready.inbox[0].body,description)
    assert.match(ready.inbox[0].body,/Rory Flint/)
    assert.equal(ready.inbox[0].day,day)
    assert.equal(ready.inbox.length,tuesday.inbox.length+1)
    assert.equal(reviewTraining(ready,day,'log',score),ready)
    assert.equal(readMessage(ready,0).matchDay,ready.matchDay)
    assert.deepEqual(ready.ledger,prior.ledger)
  }
  assert.match(reviewTraining(tuesday,day,'log',0).inbox[0].body,/first measured/)
  assert.equal(reviewTraining(prior,day,'log',null),prior)
  assert.match(reviewTraining(prior,day,'done').inbox[0].body,/without a score/)
  for(const action of ['skip','skipAll'])assert.equal(reviewTraining(prior,day,action).inbox,prior.inbox)
})

import {cpu,rivals,rivalStyle,nextLeg,play} from '../virtual-game.mjs'
import {visit} from '../score.mjs'

test('rematch preview and result reflect only shared recorded games across seasons',()=>{
  const loss={name:'Rory Flint',won:false,wins:[1,2],round:2,event:0,season:1}
  const state=JSON.parse(JSON.stringify({history:[loss,{...loss,name:'Finn Lake'},{...loss,season:2}]}))
  const brief=rivalry(state,loss.name)
  assert.match(brief,/0–2/)
  assert.match(brief,/won the last 2/)
  assert.match(brief,/2 meetings went to a deciding leg/)
  assert.match(brief,/Finals won.*You 0 · Rory Flint 2/)
  const win={...loss,won:true,wins:[2,1]}
  assert.match(reaction(state,win),/reverse/)
  assert.match(reaction(state,{...win,round:0}),/break a run of 2 defeats/)
  assert.match(reaction(state,loss),/Back-to-back/)
  assert.match(rivalry({history:[{name:loss.name,won:false}]},loss.name),/0–1/)
  assert.match(rivalry(state,'Nina Bell'),/First recorded/)
  assert.equal(state.history.length,3)
})

test('tour styles affect scoring while quick matches retain the original pace',()=>{
  assert.equal(new Set(rivals.map(rivalStyle)).size,7)
  const reply=(career,name)=>play(nextLeg({start:501,average:50,wins:[0,0],career,name}),'60',()=>true,()=>0.9).board.visits[1]
  assert.ok(reply(true,'Rory Flint')<reply(true,'Nina Bell'))
  assert.equal(reply(false,'Rory Flint'),reply(false,'Nina Bell'))
  let seed=234
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  for(const name of rivals){
    for(const average of [25,55,90]){
      let count=0
      for(let leg=0;leg<150;leg++){
        let board={left:[501],visits:[]}
        while(board.left[0]){
          assert.ok(board.visits.length<150)
          const points=cpu(board.left[0],average,random,name)
          board=visit(board,points,true)
          assert.equal(board.visits.at(-1),points)
          count++
        }
      }
      const pace=501*150/count
      assert.ok(Math.abs(average-pace)<6,name+' '+average+' vs '+pace)
    }
  }
})

import {settle} from '../virtual-game.mjs'

test('accepted tour visits follow the throw across reloads and include zero visits',()=>{
  const match={name:'Rory Flint',career:true,human:0,start:501,goal:2,average:50,
    wins:[0,0],board:{left:[0,321],visits:[180,60,180,60,0,60,141]}}
  const firstLeg=settle({match,season:1,round:0,target:50,results:[]})
  const loaded=JSON.parse(JSON.stringify(firstLeg))
  assert.equal(loaded.match.human,1)
  loaded.match.board={left:[321,0],visits:[60,180,60,180,60,141]}
  const result=settle(loaded)
  assert.deepEqual(result.result.scoring,{legs:2,visits:7,points:1002,high:180,rhythm:{turns:4,hits:4}})
  const ready=continueTour(result)
  assert.match(ready.inbox[0].body,/143.1 points per visit across 7 visits/)
  assert.equal(ready.history.length,1)
  assert.equal(continueTour(ready),ready)
  delete loaded.match.scoring
  assert.equal(formReport(loaded,settle(loaded).result),null)
})

test('feedback weights previous visits, excludes missing data and uses measured drills',()=>{
  const state={history:[{scoring:{points:100,visits:1}},{},{scoring:{points:300,visits:9}}],
    sessions:[{id:1,score:3},{id:1,score:null},{id:2,score:7}]}
  const review=points=>formReport(state,{scoring:{points,visits:10,high:60}})
  assert.match(review(450).body,/Above your 40.0 average/)
  assert.equal(review(450).drillId,1)
  assert.match(review(400).body,/Level with/)
  assert.equal(review(300).drillId,2)
  assert.equal(formReport(state,{}),null)
  const last=continueTour({...first,round:0,results:[1,2,3,0],
    result:{event:3,round:0,name:'Sam Quinn',wins:[0,2],won:false,award:100,scoring:{points:0,visits:20,high:0}}})
  assert.match(last.inbox[0].body,/0.0 points per visit/)
  assert.equal(last.inbox[0].drillId,2)
  assert.equal(last.inbox[1].source,'Virtual News')
})

test('inbox filtering keeps original indices across same-day messages and reloads',()=>{
  const state={matchDay:7,inbox:[
    {source:'Mick · Manager',day:3,title:'Your plan',body:'Face Rory Flint in Galway.'},
    {source:'Virtual News',day:3,title:'Galway Harbour Cup',body:'Rory Flint wins.',draw:{event:0,season:1}},
    {source:'Irish Tour · Draw',day:3,title:'Opening match',body:'Rory Flint',read:true}
  ]}
  const copy=structuredClone(state)
  assert.deepEqual(inboxMatches(state.inbox,'manager'),[0])
  assert.deepEqual(inboxMatches(state.inbox,'news','  flINT  Galway '),[1])
  assert.deepEqual(inboxMatches(state.inbox,'draws'),[1,2])
  assert.deepEqual(inboxMatches(state.inbox,'unread'),[0,1])
  assert.deepEqual(inboxMatches(state.inbox,'all','2027'),[0,1,2])
  assert.deepEqual(inboxMatches(state.inbox,'all','missing'),[])
  assert.deepEqual(state,copy)
  const read=JSON.parse(JSON.stringify(readMessage(state,1)))
  assert.deepEqual(inboxMatches(read.inbox,'unread'),[0])
  assert.equal(read.matchDay,7)
  assert.equal(readMessage(read,1),read)
})

test('the intervening Saturday delivers one identical exhibition for every training decision',()=>{
  const result={...first.result,won:false,wins:[0,2],award:100}
  const finished={...first,round:0,results:[0],result,matchDay:7,ledger:[{amount:50}]}
  const tuesday=continueTour(finished)
  const updates=s=>s.inbox.filter(m=>m.exhibition)
  assert.equal(updates(tuesday).length,0)
  const direct=continueTour({...finished,hideTraining:true})
  const [story]=updates(direct)
  assert.equal(story.day,14)
  assert.equal(story.fixtureKey,'1-1-0')
  assert.match(story.body,/You face Finn Lake at the Cork City Open/)
  assert.match(story.body,/2–[01]/)
  assert.deepEqual(direct.inbox.map(m=>m.day),[21,14,7])
  for(const choice of ['skip','skipAll','done','log']){
    const next=reviewTraining(structuredClone(tuesday),10,choice,5)
    assert.deepEqual(updates(next),[story])
    assert.equal(reviewTraining(next,10,choice,5),next)
    const read=readMessage(next,next.inbox.findIndex(m=>m.exhibition))
    const loaded=JSON.parse(JSON.stringify(read))
    const ready=reviewTraining(loaded,14,'skipAll')
    assert.deepEqual(updates(ready),[{...story,read:true}])
    assert.deepEqual(ready.ledger,finished.ledger)
    assert.deepEqual(ready.history,tuesday.history)
    assert.deepEqual(ready.results,finished.results)
    assert.equal(ready.matchDay,21)
    assert.ok(!ready.match)
  }
  assert.equal(updates(continueTour({...first,hideTraining:true})).length,0)
})

test('exhibition news tracks the upcoming rival even in defeat and distinguishes comebacks from deciders',()=>{
  const story=season=>continueTour({...first,season,target:50,matchDay:7,round:0,results:[0],hideTraining:true,
    result:{...first.result,won:false,wins:[0,2],award:100}}).inbox.find(m=>m.exhibition)
  const sweep=story(1)
  assert.match(sweep.body,/Finn Lake beat Max Vale 2–0/)
  assert.match(sweep.body,/Finn Lake checked out 50 with Max Vale on 30/)
  assert.match(sweep.body,/Finn Lake averaged 50.1 points per visit across 20 visits, with a best of 127/)
  const comeback=story(2)
  assert.match(comeback.title,/Rory Flint rallies from a leg down/)
  assert.match(comeback.body,/Rory Flint beat Finn Lake 2–1/)
  assert.match(comeback.body,/Finn Lake averaged 53.8 points per visit across 23 visits, with a best of 83/)
  assert.match(story(3).title,/Finn Lake takes the deciding leg/)
  assert.match(story(4).title,/Finn Lake upsets Sam Quinn/)
  assert.deepEqual(inboxMatches([sweep,comeback],'news','Finn Lake checked out 153'),[1])
})

test('unread paging keeps open reports visible without skipping the next message',()=>{
  const messages=Array.from({length:21},()=>({day:3}))
  const first=inboxPage(inboxMatches(messages,'unread'),[])
  messages[0].read=messages[9].read=true
  const unread=inboxMatches(messages,'unread')
  const second=inboxPage(unread,first.page)
  assert.equal(second.total,21)
  assert.deepEqual(second.page,[10,11,12,13,14,15,16,17,18,19])
  const refill=inboxPage(unread,[...first.page.slice(1),...second.page],1)
  assert.deepEqual(refill,{page:[20],total:20})
})

test('current fixture mail follows the invitation, draw, round and pro fixture without replay',()=>{
  const start=openSeason({season:2,round:0,results:[],matchDay:7})
  const next=advanceOpening(start,2)
  const messages=[...next.inbox,{fixtureKey:'1-0-0'},{fixtureKey:'2-0-1'},{proNext:'pro-2-0'},{}]
  const find=state=>inboxMatches(messages,'fixture','',fixtureMail(state))
  assert.deepEqual(find(start),[1])
  assert.deepEqual(find(JSON.parse(JSON.stringify(next))),[0])
  assert.deepEqual(find({...next,round:1}),[3])
  assert.deepEqual(find({...next,results:[0,0,0,0]}),[4])
})

test('Cork review snapshots the tour and free recovery route once without spending',()=>{
  const state={season:2,results:[0,0],target:45,round:0,matchDay:21,
    result:{event:1,round:0,name:'Finn Lake',wins:[1,2],won:false,award:100},
    ledger:[{id:'opening',amount:100}]}
  const review=halfwayReview(state)
  assert.match(review.body,/0 won, 2 lost/)
  assert.match(review.body,/€200.*Balance at Cork · €100.*2 wins at the Lantern/)
  const next=JSON.parse(JSON.stringify(continueTour(state)))
  assert.deepEqual(next.inbox[1],review)
  assert.equal(next.inbox[2].day,review.day)
  assert.equal(fixtureMail(next)(review),true)
  assert.deepEqual(next.ledger,state.ledger)
  assert.equal(next.matchDay,35)
  assert.equal(readMessage(next,1).matchDay,35)
  assert.deepEqual(continueTour({...next,result:state.result}).inbox,next.inbox)
  assert.equal(halfwayReview({...state,results:[0],round:1}),null)
  assert.equal(halfwayReview({...state,result:{pub:true}}),null)
})

test('halfway review counts title wins and runner-up losses and respects sparse saves',()=>{
  const state={season:1,results:[3,2],round:0,result:{event:1}}
  const review=halfwayReview(state)
  assert.match(review.body,/5 won, 1 lost/)
  assert.doesNotMatch(review.body,/Balance/)
  const double=halfwayReview({...state,results:[3,3],ledger:[{amount:1900}]})
  assert.match(double.body,/6 won, 0 lost.*Two titles.*€2,000.*leave €1700/)
})

test('final briefing follows the actual checkout plan even after a scoring slump',()=>{
  const won={...first,round:2,matchDay:7,history:[{scoring:{visits:5,points:300}}],
    sessions:[{id:0,score:0},{id:0,score:null},{id:2,score:7}],
    result:{...first.result,round:1,scoring:{visits:10,points:400,high:80}}}
  const state=JSON.parse(JSON.stringify(continueTour(won)))
  const [note]=state.inbox
  assert.equal(note.day,10)
  assert.equal(note.drillId,0)
  assert.match(note.body,/Below your 60.0 average/)
  assert.doesNotMatch(note.body,/rebuild your scoring/)
  assert.match(note.body,/Sat.*Checkout combinations · 10 attempts.*41 · S9 → D16.*80 · T20 → D10.*0\/10.*1\/10/)
  for(const action of ['skip','done','log']){
    const ready=reviewTraining(readMessage(state,0),10,action,9)
    assert.equal(ready.matchDay,14)
    assert.equal(ready.round,2)
    assert.equal(ready.inbox.filter(m=>m.body===note.body).length,1)
    assert.equal(reviewTraining(ready,10,action,9),ready)
  }
  const hidden=continueTour({...won,hideTraining:true}).inbox[0]
  assert.equal(hidden.drillId,undefined)
  assert.doesNotMatch(hidden.body,/Optional session|rebuild your scoring/)
})

test('later training dates announce the reordered drill once alongside same-day news',()=>{
  const draw=continueTour({...first,round:0,results:[0],matchDay:7,
    result:{...first.result,won:false,wins:[0,2],award:100}})
  const start=swapTraining(draw,10,2,1)
  assert.deepEqual(start.plan.map(s=>s.id),[1,2,0])
  const reload=s=>JSON.parse(JSON.stringify(s))
  for(const choice of ['skip','done','log']){
    const saturday=reload(reviewTraining(start,10,choice,5))
    const [note,news]=saturday.inbox
    assert.equal(note.day,14)
    assert.equal(news.day,14)
    assert.ok(news.exhibition)
    assert.match(note.title,/Scoring rhythm · 7 days to Cork City Open/)
    assert.match(note.body,/Finn Lake.*Sat.*10 attempts.*20s.*19s/)
    assert.equal(note.drillId,2)
    assert.ok(fixtureMail(saturday)(note))
    assert.equal(reviewTraining(saturday,10,choice,5),saturday)
    const read=reload(readMessage(saturday,0))
    assert.deepEqual(read.plan,saturday.plan)
    assert.equal(read.inbox[1].read,undefined)
    const tuesday=reload(reviewTraining(read,14,'skip'))
    assert.equal(tuesday.inbox[0].day,17)
    assert.match(tuesday.inbox[0].body,/Checkout combinations.*41 · S9 → D16/)
    assert.equal(tuesday.inbox[1].read,true)
    assert.equal(tuesday.inbox.filter(m=>m.exhibition).length,1)
    const ready=reviewTraining(tuesday,17,'skip')
    assert.deepEqual(ready.inbox,tuesday.inbox)
    assert.deepEqual(ready.results,start.results)
    assert.equal(ready.matchDay,21)
    assert.ok(!ready.match)
  }
  for(const next of [reviewTraining(start,10,'skipAll'),reviewTraining({...start,hideTraining:true},10,'skip')]){
    assert.deepEqual(next.inbox.filter(m=>!m.exhibition),start.inbox)
  }
})

test('swaps keep one revised plan per day without losing news or changing the fixture',()=>{
  const start=continueTour({...first,round:0,results:[0],matchDay:7,
    result:{...first.result,won:false,wins:[0,2],award:100}})
  const original=structuredClone(start)
  const swapped=reviseTraining(start,10,2,1)
  assert.deepEqual(start,original)
  assert.deepEqual(swapped.inbox.slice(1),start.inbox)
  assert.equal(swapped.inbox[0].drillId,1)
  assert.match(swapped.inbox[0].body,/D20.*Scoring rhythm.*Checkout combinations.*Finn Lake/)
  assert.equal(reviseTraining(swapped,10,2,1),swapped)
  assert.deepEqual({...swapped,inbox:start.inbox,plan:start.plan},start)
  const loaded=JSON.parse(JSON.stringify(readMessage(swapped,0)))
  const revised=reviseTraining(loaded,10,1,0)
  assert.equal(revised.inbox.length,swapped.inbox.length)
  assert.ok(!revised.inbox[0].read)
  assert.match(revised.inbox[0].body,/80 · T20 → D10.*Scoring rhythm.*Doubles ladder/)
  assert.ok(fixtureMail(revised)(revised.inbox[0]))
  const saturday=reviewTraining(revised,10,'skip')
  const changed=reviseTraining(saturday,14,2,1)
  assert.deepEqual(changed.inbox.slice(1),saturday.inbox)
  assert.deepEqual(changed.inbox.filter(m=>m.planUpdate).map(m=>m.day),[14,10])
  assert.equal(changed.inbox.filter(m=>m.exhibition).length,1)
  assert.equal(reviseTraining(changed,10,1,0),changed)
  assert.equal(reviseTraining({...start,hideTraining:true},10,2,1).inbox,start.inbox)
})

test('briefing outcomes follow the scheduled slot through swaps, reload and later dates',()=>{
  const draw=continueTour({...first,round:0,results:[0],matchDay:7,
    result:{...first.result,won:false,wins:[0,2],award:100}})
  const original=draw.inbox[0]
  assert.equal(briefingStatus(draw,original),'Today’s drill')
  const edited=reviseTraining(draw,10,2,1)
  const revision=edited.inbox[0]
  assert.equal(briefingStatus(edited,original),'Swapped to Doubles ladder · Today’s drill')
  assert.equal(briefingStatus(edited,revision),'Today’s drill')
  for(const [choice,label] of Object.entries({skip:'Skipped',skipAll:'Skipped',done:'Self-reported · No score',log:'Recorded 0/10'})){
    const next=JSON.parse(JSON.stringify(reviewTraining(edited,10,choice,0)))
    const before=structuredClone(next)
    assert.equal(briefingStatus(next,revision),label)
    assert.equal(briefingStatus(next,original),'Swapped to Doubles ladder · '+label)
    assert.equal(briefingStatus(next,{...original,trainingFor:undefined}),'')
    assert.equal(briefingStatus(next,{...original,trainingFor:28}),'')
    assert.deepEqual(next,before)
  }
})

test('Inbox finds actual outcomes and compares only measured attempts on the same drill',()=>{
  const draw=continueTour({...first,round:0,results:[0],matchDay:7,
    sessions:[{id:1,choice:'log',score:3},{id:1,choice:'done',score:null},{id:2,choice:'log',score:9}],
    result:{...first.result,won:false,wins:[0,2],award:100,scoring:{visits:1,points:20,high:20}},
    history:[{scoring:{visits:1,points:60}}]})
  const edited=reviseTraining(draw,10,2,1)
  const saturday=reviewTraining(edited,10,'log',0)
  const tuesday=reviewTraining(saturday,14,'done')
  const state=JSON.parse(JSON.stringify(reviewTraining(tuesday,17,'skip')))
  const before=structuredClone(state)
  const find=(filter,query)=>inboxMatches(state.inbox,filter,query,null,state).map(i=>state.inbox[i])
  assert.deepEqual(find('training').map(m=>m.day),[17,14,10])
  assert.deepEqual(find('measured','Doubles recorded 0/10 down 3').map(m=>m.day),[10])
  assert.equal(find('measured').length,1)
  assert.equal(find('measured')[0].planUpdate,true)
  assert.equal(find('training','skipped')[0].day,17)
  assert.equal(find('training','self-reported')[0].day,14)
  assert.equal(find('all','swapped down 3').length,1)
  assert.deepEqual(find('measured','skipped'),[])
  assert.deepEqual(state,before)
})

test('Galway draw links the opening drill to measured history across seasons',()=>{
  const invitation=openSeason(withBudget({season:2,round:0,matchDay:84,results:[],
    sessions:[{id:0,choice:'log',score:2},{id:0,choice:'log',score:8},
      {id:1,choice:'log',score:3},{id:2,choice:'done',score:null},{id:0,choice:'skip',score:null}]}))
  const before=structuredClone(invitation)
  assert.deepEqual(openingSession(invitation),{day:80,id:1})
  assert.deepEqual(invitation,before)
  const draw=JSON.parse(JSON.stringify(advanceOpening(invitation,2)))
  assert.deepEqual(draw.plan,[openingSession(invitation)])
  assert.match(draw.inbox[0].title,/Rory Flint/)
  assert.match(draw.inbox[0].body,/Doubles ladder.*D20.*3\/10.*4\/10/)
  const find=(s,filter)=>inboxMatches(s.inbox,filter,'',fixtureMail(s),s)
  assert.deepEqual(find(draw,'draws'),[0])
  assert.deepEqual(find(draw,'training'),[0])
  assert.deepEqual(find(draw,'measured'),[])
  for(const choice of ['log','skip','done']){
    const ready=reviewTraining(draw,80,choice,0)
    assert.deepEqual(find(ready,'measured'),choice==='log'?[1]:[])
    if(choice==='log')assert.equal(briefingStatus(ready,ready.inbox[1]),'Recorded 0/10 · Down 3')
    assert.deepEqual(ready.ledger,invitation.ledger)
    assert.equal(ready.matchDay,84)
    assert.equal(reviewTraining(ready,80,choice,0),ready)
  }
  for(const direct of [advanceOpening(invitation,2,true),advanceOpening({...invitation,hideTraining:true},2)]){
    assert.deepEqual(find(direct,'training'),[])
    assert.deepEqual(find(direct,'draws'),[0])
    assert.doesNotMatch(direct.inbox[0].body,/Optional session/)
  }
})

test('Mick compares 60+ practice with confirmed scoring visits only across both throws',()=>{
  const drill={matchDay:7,id:2,choice:'log',score:6}
  const match={name:'Rory Flint',career:true,human:0,start:501,goal:2,average:50,
    wins:[0,0],board:{left:[0,321],visits:[0,60,151,60,180,60,170]}}
  const first=settle({match,season:1,round:0,target:50,results:[],matchDay:7,sessions:[drill]})
  const loaded=JSON.parse(JSON.stringify(first))
  loaded.match.board={left:[321,0],visits:[60,180,60,180,60,141]}
  const result=settle(loaded)
  assert.deepEqual(loaded.match.scoring.rhythm,{turns:3,hits:2})
  assert.deepEqual(result.result.scoring.rhythm,{turns:5,hits:4})
  const note=/Practice 6\/10 · Match 4\/5/
  assert.match(formReport(result,result.result).body,note)
  assert.match(continueTour(result).inbox[0].body,note)
  for(const patch of [{hideTraining:true},{matchDay:14},{sessions:[{...drill,choice:'done'}]},{sessions:[]}]){
    assert.doesNotMatch(formReport({...result,...patch},result.result).body,/Visits of 60/)
  }
  delete loaded.match.scoring.rhythm
  assert.equal(settle(loaded).result.scoring.rhythm,undefined)
})

import {openingPairs} from '../virtual-rankings.mjs'

test('Draws finds both halves at every tour stop and keeps past pairings read-only',()=>{
  for(const hideTraining of [true,false]){
    let state=advanceOpening(openSeason(withBudget({season:1,round:0,results:[],target:45,hideTraining})),1)
    for(let event=0;event<4;event++){
      state=JSON.parse(JSON.stringify(state))
      const current=fixtureMail(state)
      const pairs=openingPairs(1,event)
      const matches=inboxMatches(state.inbox,'draws',pairs[3][1],current,state)
      const draws=matches.map(i=>state.inbox[i]).filter(m=>m.openingDraw)
      assert.equal(draws.length,event+1)
      assert.deepEqual(draws.filter(current),[draws[0]])
      const {near,far}=draws[0].openingDraw
      assert.deepEqual([near,far].flatMap(half=>half.split(' · ')),pairs.map(p=>p.join(' vs ')))
      const read=readMessage(state,state.inbox.indexOf(draws[0]))
      assert.deepEqual({...read,inbox:state.inbox},state)
      state=continueTour({...read,plan:[],results:[...read.results,0],
        result:{event,round:0,name:pairs[0][1],won:false,wins:[0,2],award:100,fixedDraw:true}})
      assert.equal(continueTour(state),state)
    }
    assert.equal(state.inbox.filter(m=>m.openingDraw).length,4)
    assert.ok(state.inbox.filter(m=>m.openingDraw).every(m=>m.read&&!fixtureMail(state)(m)))
  }
})

import {drillRecord,fixturePlan} from '../virtual-calendar.mjs'
import {trainingJournal} from '../guided-drills.mjs'

test('legacy drill totals agree across the calendar, journal, manager and Inbox',()=>{
  const start={season:1,results:[],round:0,matchDay:21,plan:[{id:1,day:17}],
    sessions:[{id:0,score:10},{id:1,score:0},{id:1,choice:'skip',score:9},
      {id:1,choice:'done',score:8},{id:1,choice:'log',score:11}]}
  assert.equal(openingSession({...start,openingDay:16}).id,1)
  const ready=JSON.parse(JSON.stringify(reviewTraining(start,17,'log',3)))
  assert.deepEqual(drillRecord(ready,1),{count:2,best:3,recent:[0,3]})
  assert.equal(fixturePlan(ready).rows[0].comparison,'Up 3 from 0/10')
  assert.equal(trainingJournal(ready,1)[0].change,3)
  assert.equal(trainingJournal(ready,1).at(-1).status,'Recorded total')
  assert.equal(briefingStatus(ready,{trainingFor:21,day:17,drillId:1}),'Recorded 3/10 · Up 3')
  assert.match(ready.inbox[0].body,/New career best.*previous best was 0\/10/)
  assert.equal(reviewTraining(ready,17,'log',3),ready)
})

test('career best outlasts the five-score window and only a new high earns a message',()=>{
  const state={season:2,results:[],round:0,matchDay:56,plan:[{day:52,id:0}],
    sessions:[9,1,2,3,4,5].map(score=>({choice:'log',score,id:0}))}
  assert.deepEqual(drillRecord(state,0),{count:6,best:9,recent:[1,2,3,4,5]})
  assert.deepEqual(drillRecord(state,1),{count:0,best:null,recent:[]})
  for(const score of [6,9,10]){
    const next=reviewTraining(state,52,'log',score)
    assert.equal(next.inbox[0].body.includes('New career best'),score===10)
  }
  assert.doesNotMatch(reviewTraining({...state,sessions:[]},52,'log',0).inbox[0].body,/New career best/)
})

test('hiding future sessions midweek resolves only today and reaches match day once',()=>{
  const start=continueTour({...first,round:0,results:[0],matchDay:7,
    ledger:[{id:'opening',amount:120}],
    result:{...first.result,won:false,wins:[0,2],award:100}})
  const reload=s=>JSON.parse(JSON.stringify(s))
  for(const week of [start,reviewTraining(start,10,'done')]){
    const hidden=reload({...week,hideTraining:true})
    const today=hidden.plan[0]
    assert.deepEqual(fixturePlan(hidden).rows.map(r=>r.day).slice(-2),[today.day,21])
    const restored={...hidden,hideTraining:false}
    assert.deepEqual(fixturePlan(restored),fixturePlan(week))
    assert.equal(reviewTraining(restored,today.day,'skip').plan[0].day,week.plan[1].day)
    assert.equal(reviewTraining(hidden,today.day,'log'),hidden)
    for(const choice of ['skip','done','log']){
      const ready=reload(reviewTraining(hidden,today.day,choice,0))
      assert.deepEqual(ready.plan,[])
      assert.equal(ready.matchDay,21)
      assert.equal(ready.sessions.length,(week.sessions||[]).length+1)
      assert.equal(ready.sessions.at(-1).choice,choice)
      assert.equal(ready.sessions.at(-1).score,choice==='log'?0:null)
      assert.equal(ready.inbox.filter(m=>m.exhibition).length,1)
      assert.ok(!ready.inbox.some(m=>m.trainingFor===21&&m.day>today.day))
      assert.equal(reviewTraining(ready,today.day,choice,0),ready)
      assert.deepEqual(ready.ledger,start.ledger)
      assert.deepEqual(ready.results,start.results)
      assert.deepEqual(ready.history,start.history)
      assert.ok(!ready.match)
    }
  }
})

test('skip from a result goes straight to the next decision once and preserves the draw',()=>{
  const base={...first,matchDay:7,ledger:[{id:'opening',amount:100}],hideTraining:false}
  const final={...base,round:2,result:{...base.result,round:1,name:'Nina Bell'}}
  const city={...base,round:0,results:[0],result:{...base.result,won:false,wins:[0,2],award:100}}
  for(const state of [base,final,city]){
    const original=structuredClone(state)
    const normal=continueTour(state)
    const ready=JSON.parse(JSON.stringify(continueTour(state,true)))
    assert.deepEqual(state,original)
    assert.equal(ready.matchDay,state===city?21:14)
    assert.deepEqual(ready.plan,[])
    assert.equal(ready.sessions.length,state===city?3:1)
    assert.ok(ready.sessions.every(s=>s.choice==='skip'&&s.score===null))
    assert.equal(ready.hideTraining,false)
    assert.deepEqual(ready.history,normal.history)
    assert.deepEqual(ready.results,normal.results)
    assert.deepEqual(ready.ledger,state.ledger)
    assert.equal(ready.round,state.round)
    assert.ok(!ready.match)
    assert.equal(ready.inbox.filter(m=>m.exhibition).length,state===city?1:0)
    const brief=ready.inbox.find(fixtureMail(ready))
    assert.equal(brief.day,ready.matchDay)
    assert.equal(brief.drillId,undefined)
    assert.deepEqual(brief.openingDraw,normal.inbox[0].openingDraw)
    assert.equal(brief.drawProgress,normal.inbox[0].drawProgress)
    assert.equal(continueTour(ready,true),ready)
    assert.equal(reviewTraining(ready,10,'done'),ready)
    assert.deepEqual(continueTour({...ready,result:state.result},true),ready)
    const hidden={...state,hideTraining:true}
    assert.deepEqual(continueTour(hidden,true),continueTour(hidden))
  }
})

import {preparePro,pathway} from '../virtual-school.mjs'

test('tour completion invites once on the result date and waits for a qualifying decision',()=>{
  assert.equal(qualifyingInvitation(first),null)
  for(const hideTraining of [false,true]){
    const finish={season:2,results:[1,0,2,0],round:0,target:45,matchDay:140,hideTraining,
      ledger:[{id:'opening',amount:0}],match:null,
      result:{event:3,round:0,name:'Sam Quinn',wins:[0,2],won:false,award:100,
        scoring:{points:180,visits:6,high:60}}}
    const before=structuredClone(finish)
    const preview=qualifyingInvitation(finish)
    assert.deepEqual(finish,before)
    assert.match(preview.body,/Tess Nolan.*Win twice.*Pro Masters.*retry for free/)
    const next=JSON.parse(JSON.stringify(continueTour(finish)))
    assert.deepEqual(next.inbox.map(m=>m.day),[140,140,140])
    assert.deepEqual(next.inbox.filter(fixtureMail(next)),[preview])
    assert.equal(next.inbox[2].proNext,pathway(next).id)
    assert.ok(preview.body.includes(dateLabel(pathway(next).day)))
    const read=readMessage(next,2)
    assert.deepEqual({...read,inbox:next.inbox},next)
    assert.deepEqual(continueTour({...read,result:finish.result}),read)
    assert.equal(read.matchDay,140)
    assert.equal(read.match,null)
    assert.deepEqual(read.ledger,finish.ledger)
    const ready=preparePro(read,preview.proNext)
    assert.equal(ready.matchDay,147)
    assert.equal(ready.plan.length,hideTraining?0:1)
    assert.equal(ready.match,null)
    assert.equal(preparePro(ready,preview.proNext),ready)
    const later={...ready,proHistory:[{season:2,won:true}]}
    assert.equal(fixtureMail(later)(preview),false)
    assert.equal(preparePro(later,preview.proNext),later)
  }
})

test('rival scoring weights the last three measured meetings and excludes the pending result',()=>{
  const name='Rory Flint'
  const game=(points,visits)=>({name,won:false,scoring:{points,visits}})
  const state={season:3,round:1,matchDay:7,target:50,results:[],
    history:[game(180,1),game(0,2),game(200,4),game(400,4),
      {...game(180,1),name:'Nina Bell'},game(181,1),game(50,0),{name,won:true}],
    result:{...game(350,5),won:true,event:0,round:0,wins:[2,0],award:0}}
  const before=structuredClone(state)
  assert.match(rivalry(state,name),/60.0 points per visit across 10 visits in your last 3 measured meetings/)
  const note=reaction(state,state.result)
  assert.match(note,/70.0 points per visit, above your 60.0 average/)
  const next=JSON.parse(JSON.stringify(continueTour(state)))
  assert.ok(next.inbox.find(m=>m.source==='Virtual News').body.includes(note))
  assert.equal(continueTour(next),next)
  assert.deepEqual(state,before)
  assert.match(rivalry(next,name),/73.1 points per visit across 13 visits/)
  assert.match(reaction(state,{...state.result,scoring:{points:0,visits:3}}),/0.0 points per visit, below/)
  assert.match(reaction(state,{...state.result,scoring:{points:120,visits:2}}),/level with/)
})

test('first encounters and missing rival scores never imply a scoring comparison',()=>{
  const r={name:'Nina Bell',won:true,wins:[2,1],scoring:{points:501,visits:7}}
  for(const history of [[],[{name:r.name,won:true}],[{...r,scoring:{points:-1,visits:3}}]]){
    assert.doesNotMatch(rivalry({history},r.name),/points per visit/)
    assert.doesNotMatch(reaction({history},r),/points per visit/)
  }
  assert.doesNotMatch(reaction({history:[r]},{...r,scoring:null}),/points per visit/)
})

test('training summary compares matching scores across pages and separates participation',()=>{
  const sessions=Array.from({length:12},(_,day)=>({day,matchDay:20,id:0,choice:'log',score:day%10}))
  sessions.push({day:12,matchDay:20,id:1,choice:'log',score:0},
    {day:13,matchDay:20,id:0,choice:'done'},{day:14,matchDay:20,id:1,choice:'skip'})
  const messages=sessions.map(({day})=>({day,trainingFor:20,title:'Plan',drillId:0})).reverse()
  messages.unshift({...messages[0],drillId:1},{day:15,trainingFor:20,drillId:0})
  const state=JSON.parse(JSON.stringify({sessions}))
  const summary=(filter,query)=>trainingSummary(messages,inboxMatches(messages,filter,query,null,state),trainingIndex(state))
  assert.deepEqual(summary('training'),[
    {id:1,measured:1,latest:0,previous:null,best:0,reported:0,skipped:1},
    {id:0,measured:12,latest:1,previous:0,best:9,reported:1,skipped:0}
  ])
  assert.deepEqual(summary('measured','recorded 9/10'),[
    {id:0,measured:1,latest:9,previous:null,best:9,reported:0,skipped:0}
  ])
  assert.deepEqual(summary('training','skipped'),[
    {id:1,measured:0,latest:null,previous:null,best:null,reported:0,skipped:1}
  ])
})

test('guided manager mail keeps a searchable snapshot of each target and its last guided result',()=>{
  const start=advanceOpening(openSeason(withBudget({season:1,round:0,results:[]})),1)
  const day=start.plan[0].day
  for(const id of [0,1,2]){
    const attempts=Array(10).fill(false)
    const state={...start,plan:[{day,id,attempts}],sessions:[]}
    const first=reviewTraining(state,day,'log',0,true)
    assert.doesNotMatch(first.inbox[0].guidedResults,/Previously/)
    const prior={...state,sessions:[
      {id,choice:'log',guided:true,attempts:Array(10).fill(true),score:10},
      {id,choice:'log',attempts,score:0},{id,choice:'done'},
      {id:(id+1)%3,choice:'log',guided:true,attempts,score:0}
    ]}
    const saved=JSON.parse(JSON.stringify(reviewTraining(prior,day,'log',0,true)))
    saved.sessions.push(saved.sessions.at(-1))
    const size=id===2?5:2
    const rows=saved.inbox[0].guidedResults.split('\n')
    assert.equal(rows.length,10/size)
    for(const row of rows)assert.ok(row.endsWith('0/'+size+' · Previously '+size+'/'+size))
    assert.deepEqual(inboxMatches(saved.inbox,'manager',rows[0]),[0])
    assert.equal(reviewTraining(saved,day,'log',0,true),saved)
    assert.equal(reviewTraining(prior,day,'log',0).inbox[0].guidedResults,undefined)
    assert.equal(reviewTraining(prior,day,'done').inbox[0].guidedResults,undefined)
  }
})

test('guided filter restores old reports from matching attempts without changing saved mail',()=>{
  const set=(day,hit)=>({day,id:1,choice:'log',guided:true,score:hit?10:0,attempts:Array(10).fill(hit)})
  const report={day:10,source:'Mick · Manager',drillId:1,title:'Doubles ladder · 0/10'}
  const state={sessions:[set(3,true),{...set(4,false),guided:false},set(10,false),set(17,false)],
    inbox:[{...report,day:17,guidedResults:'Original'},report,{...report,day:4},
      {...report,trainingFor:14},{...report,day:3},{...report,source:'Virtual News'}]}
  const before=structuredClone(state)
  const view=inboxReports(state)
  assert.deepEqual(inboxMatches(view,'guided'),[0,1])
  assert.deepEqual(inboxMatches(view,'guided','D20 previously 2/2'),[1])
  assert.equal(view[0].guidedResults,'Original')
  assert.equal(view[1].guidedResults.split('\n')[0],'D20 · 0/2 · Previously 2/2')
  assert.deepEqual(state,before)
  assert.equal(inboxReports({...state,sessions:[{...set(10,false),attempts:[false]}]})[1].guidedResults,undefined)
  assert.equal(inboxReports({...state,sessions:[set(10,false),set(10,false)]})[1].guidedResults,undefined)
  assert.equal(inboxReports({...state,inbox:[report,report]})[0].guidedResults,undefined)
})
