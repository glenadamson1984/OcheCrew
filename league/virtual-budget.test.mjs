import test from 'node:test'
import assert from 'node:assert/strict'
import {rivalScoring,rivalSample} from '../virtual-game.mjs'
import {draftPace,localMeetings,tourPace,localRecord,localMatch,shortlist,withBudget,balance,entryCost,tourRoute,enter,pauseFixture,pubMatch,settleBudget} from '../virtual-budget.mjs'
import {continueTour} from '../virtual-inbox.mjs'
import {rankings} from '../virtual-rankings.mjs'

const initial={season:1,results:[],round:0,match:null,result:null,titles:0}
const reload=s=>withBudget(JSON.parse(JSON.stringify(s)))
const finish=(s,won)=>settleBudget({...s,match:{...s.match,board:{left:won?[0,20]:[20,0],visits:[]}}})

test('entry is explicit, cannot overdraw, survives reload and abandoned replay',()=>{
  const s=withBudget(initial)
  assert.equal(enter(s,false),null)
  assert.equal(enter({...s,plan:[{}]},true),null)
  const paid=reload(enter(s,true))
  assert.equal(balance(paid),50)
  assert.equal(entryCost(paid),0)
  assert.equal(enter(paid,true),paid)
  assert.equal(enter({...paid,results:[0]},true),null)
  assert.equal(entryCost({...paid,season:2}),100)
})
test('title award once, fees never reduce gross ranking money',()=>{
  const active={...enter(withBudget(initial),true),round:2,match:{career:true,human:0,name:'Finn Lake',goal:2,wins:[1,1]}}
  const completed=reload(finish(active,true))
  assert.equal(balance(completed),1050)
  assert.equal(completed.titles,1)
  assert.equal(rankings(completed).player.total,1000)
  assert.equal(settleBudget(completed),completed)
  const retry=finish({...active,ledger:completed.ledger,titles:1},true)
  assert.equal(balance(retry),1050)
  assert.equal(retry.titles,1)
})
test('zero balance recovery, no charge on loss, one message on reaching affordability',()=>{
  let s={...withBudget(initial),ledger:[],matchDay:7}
  assert.equal(enter(s,true),null)
  s=continueTour(finish(pubMatch(s),false))
  assert.equal(balance(s),0)
  for(let i=0;i<2;i++)s=reload(continueTour(finish(pubMatch(s),true)))
  assert.equal(s.inbox.filter(m=>m.title==='Back in the draw').length,1)
  assert.equal(s.inbox.length,3)
  assert.equal(localRecord(s,'lantern').wins,2)
  assert.equal(localRecord(s,'lantern').losses,1)
  assert.equal(rivalScoring(localMeetings(s,'lantern')),'')
  assert.equal(s.matchDay,7)
  assert.equal(rankings(s).player.rank,null)
  assert.equal(balance(s),100)
  assert.equal(balance(enter(s,true)),0)
})
test('older saves retain winnings and current entry without a retrospective charge',()=>{
  const old={...initial,results:[2],round:1}
  const migrated=reload(reload(old))
  assert.equal(balance(migrated),650)
  assert.equal(entryCost(migrated),0)
  assert.equal(entryCost(withBudget({...initial,match:{career:true}})),0)
  assert.equal(entryCost(withBudget({...initial,match:{career:false}})),100)
})

test('parked pub leg survives tour entry and reload without a second pub draw',()=>{
  const started=pubMatch(withBudget(initial))
  const parked=reload(pauseFixture(started))
  assert.equal(parked.match,null)
  assert.equal(pauseFixture(parked),parked)
  const paid=enter(parked,true)
  const tour={...paid,match:{career:true,name:'Rory Flint',wins:[0,1],human:0,goal:2}}
  const paused=reload(pauseFixture(tour))
  assert.equal(paused.paused,true)
  assert.deepEqual(paused.match,tour.match)
  assert.equal(pubMatch(paused),paused)
  const returned=pubMatch(reload(continueTour(finish(tour,false))))
  assert.deepEqual(returned.match,started.match)
  assert.equal(returned.pubCount,1)
  assert.equal(returned.parkedPub,null)
})

test('local shortlist protects entry money and offers a free route from zero',()=>{
  const s={...initial,ledger:[]}
  assert.equal(shortlist(s).available,false)
  assert.match(shortlist(s).advice,/2 free Lantern wins/)
  assert.equal(localMatch(s,true),s)
  assert.equal(pubMatch(s).match.start,301)
  const exact={...s,ledger:[{id:'opening',amount:100}]}
  assert.equal(shortlist(exact).risk,true)
  assert.equal(localMatch(exact),exact)
  const paid=localMatch(exact,true)
  assert.equal(balance(paid),75)
  assert.equal(localMatch(paid,true),paid)
  const lost=finish(paid,false)
  assert.equal(balance(lost),75)
  assert.equal(enter(continueTour(lost),true),null)
  assert.match(shortlist(lost).advice,/1 free Lantern win covers/)
})

test('paid challenge and free pub leg pause independently without moving the calendar',()=>{
  const s={...initial,ledger:[{id:'opening',amount:25}],matchDay:7,plan:[{day:3,id:1}]}
  const active=localMatch(s,true)
  const parked=reload(pauseFixture(active))
  assert.equal(balance(parked),0)
  const free=pubMatch(parked)
  const both=reload(pauseFixture(free))
  const resumed=localMatch(both)
  assert.deepEqual(resumed.match,active.match)
  assert.equal(resumed.ledger.length,2)
  const won=reload(finish(resumed,true))
  assert.equal(balance(won),125)
  assert.equal(balance(finish({...resumed,ledger:won.ledger},true)),125)
  assert.equal(won.inbox.length,1)
  assert.equal(won.inbox[0].day,3)
  assert.match(won.inbox[0].body,/Canal House Challenge/)
  assert.deepEqual(won.plan,s.plan)
  assert.equal(won.matchDay,7)
  assert.deepEqual(rankings(s),rankings(won))
  assert.deepEqual(pubMatch(continueTour(won)).match,free.match)
})

test('tour route previews the fee and conditional dates without resolving or spending',()=>{
  const s=withBudget({...initial,matchDay:7})
  const before=structuredClone(s)
  const route=tourRoute(s)
  assert.deepEqual(route.stages.map(g=>g.day),[7,14,21])
  assert.deepEqual(route.stages.map(g=>g.name),['Rory Flint',undefined,undefined])
  assert.deepEqual([route.paid,route.fee,route.exit,route.advance],[false,100,100,250])
  assert.deepEqual(s,before)
  assert.equal(tourRoute({...s,openingDay:0}),null)
  assert.equal(tourRoute({...s,results:[0,0,0,0]}),null)
})

test('road to the final uses paid fees and confirmed current-season scores only',()=>{
  const s=reload({...enter(withBudget(initial),true),round:2,matchDay:21,history:[
    {season:0,event:0,round:0,name:'Rory Flint',won:true,wins:[2,0]},
    {season:1,event:0,round:0,name:'Rory Flint',day:7,won:true,wins:[2,1]}
  ]})
  const route=tourRoute(s)
  assert.deepEqual([route.paid,route.fee,route.exit,route.advance],[true,100,500,1000])
  assert.equal(route.stages[0].score,'2–1')
  assert.equal(route.stages[1].score,undefined)
  assert.equal(route.stages[1].day,undefined)
  assert.equal(route.stages[2].name,'Finn Lake')
  assert.equal(balance(s),50)
  assert.equal(tourRoute(withBudget({...initial,round:1})).fee,0)
})

test('Mick compares measured local games at the same venue without advancing the tour',()=>{
  const plan=[{id:0,day:3}]
  const opening={...withBudget(initial),plan,matchDay:7}
  function result(s,won,visits){
    return settleBudget({...s,match:{...s.match,board:{left:won?[0,s.match.start-60*(visits.length-1)/2]:[301,0],visits}}})
  }
  const win=result(pubMatch(opening),true,[180,60,121])
  assert.match(win.result.form.body,/150.5 points per visit/)
  assert.equal(win.inbox[0].body,win.result.form.body)
  const challenge=result(localMatch(continueTour(win),true),true,[180,60,180,60,141])
  assert.doesNotMatch(challenge.result.form.body,/earlier measured/)
  const loss=result(pubMatch(continueTour(challenge)),false,[0,180,0,121])
  assert.match(loss.result.form.body,/lost to Jo Lane.*0.0 points per visit.*Below your 150.5 average/)
  assert.doesNotMatch(loss.result.form.body,/missed doubles/)
  assert.equal(loss.inbox[0].drillId,2)
  assert.equal(loss.inbox[0].day,3)
  assert.equal(loss.inbox.length,3)
  assert.deepEqual(loss.plan,plan)
  assert.equal(loss.matchDay,7)
  assert.equal(rankings(loss).player.rank,null)
  const loaded=reload(loss)
  assert.equal(settleBudget(loaded),loaded)
  assert.deepEqual(continueTour(loaded).inbox,loss.inbox)
})

test('a measured comeback combines coaching and entry recovery in one message',()=>{
  const s=pubMatch({...withBudget(initial),ledger:[{amount:50}]})
  const next=settleBudget({...s,match:{...s.match,board:{left:[0,241],visits:[180,60,121]}}})
  assert.equal(next.inbox.length,1)
  assert.equal(next.inbox[0].title,'Back in the draw')
  assert.match(next.inbox[0].body,/150.5 points per visit.*€100.*afford the Galway Harbour Cup/)
  assert.equal(balance(next),100)
})

test('local rematches track confirmed outcomes through pauses, losses and a comeback',()=>{
  const s=withBudget(initial)
  const playPub=(state,won)=>{
    const active=pubMatch(state)
    const board=won?{left:[0,241],visits:[180,60,121]}:{left:[301,0],visits:[0,180,0,121]}
    return reload(continueTour(settleBudget({...active,match:{...active.match,board}})))
  }
  assert.equal(localRecord(pauseFixture(pubMatch(s)),'lantern').run,0)
  const losses=playPub(playPub(s,false),false)
  assert.match(losses.inbox[0].body,/Jo Lane has won 2 in a row/)
  const next=playPub(losses,true)
  assert.match(next.inbox[0].body,/You 1–2 Jo Lane. You end a run of 2 defeats/)
  assert.deepEqual(localRecord(next,'lantern'),{name:'Jo Lane',wins:1,losses:2,last:true,run:1})
  assert.equal(localRecord(next,'canal').run,0)
  assert.equal(rankings(next).player.rank,null)
})

test('older local reviews require an explicit venue and outcome',()=>{
  const s={inbox:[{localVenue:'canal',body:'You beat Erin Daly at Canal House Challenge. Good win.'},
    {localVenue:'canal',body:'No recorded result.'},{body:'You lost to Erin Daly at Canal House Challenge.'}]}
  assert.deepEqual(localRecord(s,'canal'),{name:'Erin Daly',wins:1,losses:0,last:true,run:1})
})

test('a tour pace draft survives reload and stays editable without paying entry',()=>{
  const base=withBudget({...initial,matchDay:7})
  assert.equal(tourPace(base),50)
  const draft=reload(draftPace(base,25))
  assert.deepEqual(draft,{...base,paceDraft:{season:1,value:25}})
  assert.equal(tourPace(draft),25)
  assert.equal(enter(draft,false),null)
  assert.equal(tourPace(draftPace(draft,100)),100)
  assert.equal(tourPace({...draft,season:2}),50)
  assert.equal(tourPace({...draft,target:43}),43)
  assert.equal(tourPace({...draft,paceDraft:{season:1,value:101}}),50)
  assert.equal(balance(draft),balance(base))
  assert.equal(entryCost(draft),entryCost(base))
})

test('ignore invalid pace changes and preserve locked or unavailable fixtures',()=>{
  for(const value of [24,101,50.1,NaN,'60',50])assert.equal(draftPace(initial,value),initial)
  for(const patch of [{match:{}},{result:{}},{target:60},{openingDay:0},{plan:[{}]},{results:[1,2,1,0]}]){
    const state={...initial,...patch}
    assert.equal(draftPace(state,70),state)
  }
})

test('side match results return to the same training decision with both drafts and the draw intact',()=>{
  const plan=[{day:10,id:0,attempts:[false,true],draft:0}]
  const start=withBudget({...initial,round:2,matchDay:14,plan,target:45,
    sessions:[{day:3,id:1,choice:'done'}],history:[{round:1,won:true}]})
  for(const play of [pubMatch,localMatch]){
    for(const won of [true,false]){
      const paused=reload(pauseFixture(play(start,true)))
      const result=reload(finish(play(paused,true),won))
      assert.ok(result.result.pub)
      const returned=continueTour(result)
      for(const key of ['plan','sessions','round','results','target','history','matchDay']){
        assert.deepEqual(returned[key],start[key])
      }
      assert.equal(returned.match,null)
      assert.equal(returned.result,null)
      assert.equal(continueTour(returned),returned)
      assert.equal(balance(returned),balance(result))
    }
  }
})

test('local scout and manager share the last three measured meetings at one venue',()=>{
  const game=(day,points,visits)=>({day,localVenue:'lantern',localWon:false,scoring:{points,visits}})
  const state=reload({...withBudget(initial),inbox:[
    {...game(12,501,3),localVenue:'canal'},game(11,181,1),
    {...game(10,90,1),localWon:undefined},game(9,0,2),
    {...game(9,120,2),localWon:undefined,body:'You lost to Jo Lane at The Lantern.'},
    game(8,180,1),game(7,30,1)
  ]})
  const before=structuredClone(state)
  const games=localMeetings(state,'lantern')
  assert.deepEqual(rivalSample(games).map(g=>g.day),[8,9,9])
  assert.match(rivalScoring(games),/60.0 points per visit across 5 visits/)
  assert.match(rivalScoring(localMeetings(state,'canal')),/167.0 points per visit/)
  assert.deepEqual(state,before)
  const active=pubMatch(state)
  const result=settleBudget({...active,match:{...active.match,board:{left:[0,241],visits:[180,60,121]}}})
  assert.match(result.result.form.body,/Above your 60.0 average across 3 earlier measured matches/)
  assert.equal(settleBudget(reload(result)).inbox.length,state.inbox.length+1)
})
