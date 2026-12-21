import test from 'node:test'
import assert from 'node:assert/strict'
import {weeklyActivity,participationTrend,firstMatchStep,waitingProgress,weeklyRecords,personalWeekly,welcomeBookings,resultFollowUps,unstartedBookings,unfinishedWeeks} from './activity.mjs'
import {weeklyPlacement} from './season.mjs'
import {pairingCards} from '../availability.mjs'

const included=new Set(['a','b','c'])
const now=Date.parse('2027-03-28T22:59:59Z')
function pair(id,weekOf='2027-03-22',players=['a','b']){
  return {id,players,weekOf}
}
test('first and second match guidance only advances for an exact published pairing',()=>{
  const step=(docs,pairs)=>firstMatchStep(docs,'a',true,pairs,now-7200000)
  const first=leg('first',['b','a'],'2027-03-15')
  const prior=pair('first','2027-03-15')
  assert.equal(step([first],[])[0],2)
  assert.equal(step([first],[pair('first')])[0],2)
  assert.equal(step([first],[prior])[0],4)
  const wrong=leg('next',['a','c'])
  assert.equal(step([first,wrong],[prior,pair('next')])[1],'Arrange your next weekly match')
  assert.equal(step([first,leg('next')],[prior,pair('next')]),null)
})
function leg(id,players=['a','b'],weekOf='2027-03-22',change={}){
  return {id:'wk_'+id,data:()=>({players,weekOf,weeklyId:id,status:'accepted',
    at:{toMillis:()=>Date.parse(weekOf+'T19:00Z')},confirmed:players,
    visits:[180,0,180,0,141],left:[0,501],...change})}
}
test('welcome review links only open single legs with the signed-in admin',()=>{
  const stamp=offset=>({toMillis:()=>now+offset})
  const ref=id=>id.padEnd(20,'0')
  const game=(id,patch={})=>({id:ref(id),data:()=>({...leg('x').data(),weeklyId:null,weekOf:null,confirmed:[],...patch})})
  const empty={visits:[],left:[501,501],at:stamp(5000)}
  const offer={...empty,status:'invited',at:stamp(-1)}
  const records=[game('pending',{confirmed:['a']}),game('booked',empty),
    game('reply',{...offer,players:['b','a'],alternatives:[stamp(4000),stamp(2000)]}),
    game('expired',offer),game('closed',{status:'cancelled'}),game('bo3_demo_1'),
    game('done',{confirmed:['a','b']}),game('other',{players:['b','c']}),leg('weekly'),
    game('dated',{weekOf:'2027-03-22'}),game('badTime',{at:null}),game('self',{players:['a','a']}),
    {...game('bad'),id:'not-a-single-leg'}]
  const rows=welcomeBookings(records,'a',now)
  assert.deepEqual([...rows.keys()],['b'])
  assert.deepEqual(rows.get('b').map(x=>x.id),['pending','reply','booked'].map(ref))
  assert.equal(rows.get('b')[1].at,now+2000)
  assert.match(rows.get('b')[1].label,/Your reply/)
  assert.deepEqual(rows.get('b').map(row=>row.needsReply),[false,true,false])
  assert.equal(welcomeBookings(records,'b',now).get('a')[0].needsReply,true)
  assert.match(rows.get('b')[0].label,/Waiting for player confirmation/)
  assert.match(welcomeBookings(records,'b',now).get('a')[0].label,/Your result confirmation/)
  for(const confirmed of [null,['a','a'],['a','c'],['c']]){
    const review=welcomeBookings([game('issue',{confirmed})],'a',now)
    assert.equal(review.get('b')[0].label,'Check result confirmations')
    assert.equal(review.get('b')[0].needsCheck,true)
    assert.equal(review.get('b')[0].needsReply,false)
  }
})
test('welcome review flags inconsistent scores separately from valid pending confirmations',()=>{
  const match={...leg('x').data(),weeklyId:null,weekOf:null,confirmed:['b']}
  const records=[match,{...match,left:[0,301]}].map((game,i)=>({id:String(i).repeat(20),data:()=>game}))
  const rows=welcomeBookings(records,'a',now).get('b')
  assert.deepEqual(rows.map(r=>[r.needsCheck,r.needsReply]),[[false,true],[true,false]])
})
test('welcome review keeps the agreed booking separate from the earliest pending change',()=>{
  const stamp=n=>({toMillis:()=>now+n*60000})
  const row=(by,at=now)=>welcomeBookings([{id:'W'.repeat(20),data:()=>({
    players:['b','a'],status:'accepted',confirmed:[],visits:[],left:[501,501],at:stamp(60),
    move:{by,options:[stamp(180),stamp(0),stamp(120)]}
  })}],'a',at).get('b')[0]
  assert.equal(row('b').at,stamp(60).toMillis())
  assert.equal(row('b').proposed,stamp(120).toMillis())
  assert.match(row('b').label,/Review new times/)
  assert.equal(row('b').needsReply,true)
  assert.equal(row('a').needsReply,false)
  assert.equal(row('b',stamp(180).toMillis()).needsReply,false)
  assert.match(row('a').label,/Time change requested/)
  assert.equal(row('c').proposed,undefined)
  assert.equal(row('b',stamp(180).toMillis()).proposed,undefined)
})
test('admin follow-up highlights the nearest valid offer or booking in either snapshot order',()=>{
  const start=Date.parse('2027-03-28T20:00Z')
  const stamp=n=>({toMillis:()=>start+n*3600000})
  for(const status of ['invited','accepted']){
    const fields={status,visits:[],confirmed:[],left:[501,501]}
    const next=leg('later',undefined,'2027-03-29',fields)
    const current=leg('soon',undefined,undefined,{...fields,at:stamp(status==='invited'?-1:1),alternatives:[stamp(3),stamp(2),stamp(1)]})
    for(const docs of [[current,next],[next,current]]){
      const row=waitingProgress(docs,included,['b'],start).get('b')
      assert.equal(row.ref,'wk_soon')
      assert.equal(row.at,stamp(1).toMillis())
      assert.equal(row.invited,status==='invited')
      assert.equal(waitingProgress(docs,included,['b'],stamp(3).toMillis()).get('b').ref,'wk_later')
    }
  }
})
test('admin separates ongoing weekly legs after Irish midnight from missing starts and unsigned finishes',()=>{
  const partial={visits:[60],left:[441,501],confirmed:[]}
  const game=leg('started',undefined,undefined,partial)
  const docs=[game,game,{...game,id:'friendly'},leg('finished',undefined,undefined,{confirmed:['a']}),
    leg('excluded',['a','test'],undefined,partial),leg('invalid',undefined,undefined,{...partial,left:[440,501]}),
    leg('empty',undefined,undefined,{visits:[],left:[501,501],confirmed:[]})]
  assert.deepEqual(unfinishedWeeks(docs,included,now),[])
  assert.deepEqual(unfinishedWeeks(docs,included,now+1000),[
    {ref:'wk_started',players:['a','b'],week:'2027-03-22',left:[441,501],visits:1}
  ])
  assert.deepEqual(unfinishedWeeks([leg('started')],included,now+1000),[])
})
test('players can resume the exact prior fixture after two later results without counting it',()=>{
  const docs=[leg('early',['b','a'],'2027-03-08',{visits:[60,100],left:[441,401],confirmed:[]}),
    leg('mid',undefined,'2027-03-15'),leg('latest')]
  const pairs=[pair('early','2027-03-08'),pair('mid','2027-03-15'),pair('latest')]
  const stats=personalWeekly(docs,pairs,'a',now)
  assert.deepEqual(stats.unfinished,[{week:'2027-03-08',remaining:401,other:441,href:'matches.html#fixture=wk_early'}])
  assert.equal(stats.weeks,2)
  assert.deepEqual(stats.pending,[])
  assert.deepEqual(personalWeekly(docs,pairs.slice(1),'a',now).unfinished,[])
  assert.equal(personalWeekly(docs,pairs,'b',now).unfinished[0].remaining,441)
})
test('waiting list distinguishes each player’s next action and never assumes a no-show',()=>{
  const empty={left:[501,501],confirmed:[],visits:[]}
  const check=(change,at=now)=>waitingProgress([leg('a',undefined,undefined,change)],included,['a','b','c'],at)
  const invited=check({...empty,status:'invited'},Date.parse('2027-03-22T18:00Z'))
  assert.match(invited.get('a').label,/Waiting for opponent/)
  assert.match(invited.get('b').label,/Needs to reply/)
  assert.equal(invited.get('c').ref,undefined)
  assert.match(check(empty).get('a').label,/Check with both/)
  assert.match(check(empty,now+1000).get('a').label,/Week closed/)
  const pending=check({confirmed:['a']})
  assert.match(pending.get('a').label,/Awaiting opponent/)
  assert.match(pending.get('b').label,/Needs to confirm/)
  assert.equal(pending.get('a').ref,'wk_a')
  assert.equal(check({...empty,weeklyId:null}).get('a').ref,undefined)
})
test('an impossible visit pauses an unfinished match until corrected on both dashboards',()=>{
  for(const [points,left] of [[179,322],[60,440],[60,441]]){
    const docs=[leg('live',undefined,undefined,{visits:[points],left:[left,501],confirmed:[]})]
    const correct=left===441
    assert.equal(firstMatchStep(docs,'a',true,[pair('live')],now)[1],correct?'Play your weekly match':'Check the recorded visits')
    const rows=waitingProgress(docs,included,['a','b'],now)
    for(const row of rows.values())assert.equal(row.label,correct?'Scoring started':'Score needs review')
  }
})
test('agreed weekly starts enter review at 15 minutes or Irish close without treating offers as bookings',()=>{
  const empty={confirmed:[],visits:[],left:[501,501]}
  const late=leg('late',undefined,undefined,{...empty,move:{options:[{toMillis:()=>now}]}})
  const at=late.data().at.toMillis()
  const docs=[late,late,leg('old',undefined,'2027-03-15',empty),{...late,id:'friendly'},
    leg('offer',undefined,undefined,{...empty,status:'invited'}),leg('cancel',undefined,undefined,{...empty,status:'cancelled'}),
    leg('test',['a','test'],undefined,empty),leg('live',undefined,undefined,{...empty,visits:[0]})]
  const rows=t=>unstartedBookings(docs,included,t).map(row=>[row.ref,row.closed])
  assert.deepEqual(rows(at+899999),[['wk_old',true]])
  assert.deepEqual(rows(at+900000),[['wk_late',false],['wk_old',true]])
  const last=leg('last',undefined,undefined,{...empty,at:{toMillis:()=>now-60000}})
  assert.equal(unstartedBookings([last],included,now).length,0)
  assert.equal(unstartedBookings([last],included,now+1000)[0].closed,true)
})
test('admin waiting progress keeps the agreed review time despite pending or invalid changes',()=>{
  const stamp=t=>({toMillis:()=>t})
  const at=now-3600000
  const progress=(when,by='a',option=now)=>waitingProgress([leg('move',undefined,undefined,{
    confirmed:[],visits:[],left:[501,501],at:stamp(at),move:{by,options:[stamp(option)]}
  })],included,['a','b'],when)
  assert.match(progress(at).get('a').label,/Waiting for a new time/)
  assert.deepEqual(progress(at).get('b').pending,{replyBy:'b',earliest:now})
  assert.deepEqual(progress(at,'b').get('a').pending,{replyBy:'a',earliest:now})
  assert.match(progress(at+899999).get('b').label,/Needs to review/)
  for(const row of progress(at+900000).values()){
    assert.match(row.label,/Check with both players .*Time change pending/)
    assert.deepEqual(row.pending,{replyBy:'b',earliest:now})
    assert.equal(row.at,at)
    assert.equal(row.priority,3)
  }
  assert.equal(progress(at,'other').get('b').label,'Start time reached')
  assert.equal(progress(at,'other').get('b').pending,undefined)
  assert.equal(progress(now).get('a').pending,undefined)
  assert.equal(progress(at,'a',now+1000).get('a').label,'Start time reached')
  assert.doesNotMatch(progress(now).get('a').label,/pending/)
  assert.match(progress(now+1000).get('a').label,/Week closed/)
})
test('late bookings distinguish future rearrangement offers from the agreed start',()=>{
  const stamp=t=>({toMillis:()=>t})
  const at=now-3600000,check=now-1800000
  const row=(by,t=check)=>unstartedBookings([leg('move',undefined,undefined,{
    confirmed:[],visits:[],left:[501,501],at:stamp(at),
    move:{by,options:[stamp(now),stamp(check),stamp(check+60000),stamp(now+1000)]}
  })],included,t)[0]
  assert.equal(row('b').at,at)
  assert.deepEqual(row('b').pending,{replyBy:'a',earliest:check+60000})
  assert.deepEqual(row('a',check+60000).pending,{replyBy:'b',earliest:now})
  assert.equal(row('other').pending,null)
  assert.equal(row('a',now).pending,null)
  assert.equal(row('a',now+1000).pending,null)
})
test('weekly result review keeps older unsigned scores and flags invalid visits without listing ongoing play',()=>{
  const old=leg('old',undefined,'2027-03-01',{confirmed:['a']})
  const docs=[leg('bad',undefined,undefined,{visits:[179]}),old,old,leg('done'),leg('other',undefined,'2027-03-15'),
    leg('live',undefined,undefined,{visits:[60],left:[441,501],confirmed:[]}),{...old,id:'friendly'},
    leg('test',['a','test'],undefined,{confirmed:[]}),leg('future',undefined,'2027-03-29',{confirmed:[]})]
  const rows=resultFollowUps(docs,included,now)
  assert.deepEqual(rows.map(row=>row.ref),['wk_old','wk_bad'])
  assert.deepEqual(rows[0].missing,['b'])
  assert.match(rows[1].error,/Impossible score/)
})
test('weekly records count both sides exactly once across counties and exclude test accounts',()=>{
  const first=leg('1')
  const second=leg('2',['c','a'],'2027-03-15')
  const docs=[first,first,second,leg('3',['b','test']),leg('4',undefined,undefined,{confirmed:['b']}),
    {...first,id:'friendly'},leg('invalid',undefined,undefined,{visits:[501]})]
  const rows=weeklyRecords(docs,included,now)
  assert.deepEqual(rows.get('a'),{played:2,won:1,lost:1})
  assert.deepEqual(rows.get('b'),{played:1,won:0,lost:1})
  assert.deepEqual(rows.get('c'),{played:1,won:1,lost:0})
  assert.equal(rows.has('test'),false)
  assert.deepEqual(weeklyRecords(docs,new Set(['b','c']),now).get('b'),{played:0,won:0,lost:0})
})
test('placement ignores welcome legs, friendlies, duplicates and ineligible weekly results',()=>{
  const match=leg('one')
  const docs=[match,match,{...match,id:'friendly'},leg('welcome',undefined,undefined,{weeklyId:null}),
    leg('test',['a','test']),leg('next',['a','c'],'2027-03-29'),leg('pending',['a','c'],undefined,{confirmed:['a']})]
  const stats=weeklyPlacement(docs,included,now)
  assert.deepEqual(stats.get('a'),{legs:1,visits:3,points:501})
  assert.deepEqual(stats.get('b'),{legs:1,visits:2,points:0})
  assert.equal(stats.size,2)
})
test('fewest winning visits includes older wins outside recent form and excludes unsigned finishes',()=>{
  const weeks=['2027-02-08','2027-02-15','2027-02-22','2027-03-01','2027-03-08','2027-03-15','2027-03-22']
  const pairs=weeks.map(week=>pair(week,week))
  const games=weeks.map((week,i)=>leg(week,undefined,week,i===0?{}:
    i===6?{confirmed:['a']}:{visits:[0,0,180,0,180,0,141]}))
  const record=personalWeekly(games,pairs,'a',now)
  assert.equal(record.played,6)
  assert.ok(record.recent.every(game=>game.visits===4))
  assert.deepEqual(record.fewestVisits,{visits:3,count:1,week:weeks[0],href:'matches.html#fixture=wk_'+weeks[0]})
})
test('private weekly history requires the exact assigned opponents and week, regardless of throw order',()=>{
  const pairs=[{id:'one',players:['a','b'],weekOf:'2027-03-22'},{id:'two',players:['a','c'],weekOf:'2027-03-15'}]
  const latest=leg('one',['b','a'],undefined,{names:['Ben','Amy']})
  const earlier=leg('two',['a','c'],'2027-03-15',{names:['Amy','Ciara']})
  const docs=[earlier,latest,latest,leg('unassigned'),{...latest,id:'friendly'}]
  const stats=personalWeekly(docs,pairs,'a',now)
  assert.deepEqual([stats.played,stats.won,stats.lost],[2,1,1])
  assert.deepEqual([stats.winRate,stats.visitChange],[50,-167])
  const first=personalWeekly([earlier],pairs,'a',now)
  assert.deepEqual([first.winRate,first.visitChange],[100,null])
  const empty=personalWeekly([],pairs,'a',now)
  assert.deepEqual([empty.winRate,empty.visitChange],[null,null])
  assert.deepEqual(stats.fewestVisits,{visits:3,count:1,week:'2027-03-15',href:'matches.html#fixture=wk_two'})
  assert.deepEqual([stats.winStreak,stats.bestStreak],[0,1])
  const wins=personalWeekly([earlier,leg('one'),leg('one'),{...latest,id:'friendly'}],pairs,'a',now)
  assert.deepEqual([wins.winStreak,wins.bestStreak],[2,2])
  assert.equal(wins.visitChange,0)
  assert.deepEqual(wins.fewestVisits,{visits:3,count:2,week:'2027-03-22',href:'matches.html#fixture=wk_one'})
  assert.equal(wins.recent[0].opponent,'Opponent')
  assert.deepEqual(stats.recent.map(g=>g.opponent),['Ben','Ciara'])
  assert.deepEqual(stats.recent.map(g=>g.average),['0.0','167.0'])
  assert.deepEqual(stats.recent.map(g=>[g.visits,g.highest,g.checkout,g.remaining]),
    [[2,0,null,501],[3,180,141,0]])
  assert.deepEqual([stats.visits,stats.average,stats.maximums,stats.bestFinish],[5,'100.2',2,141])
  assert.deepEqual([stats.highest,stats.tons,stats.bigTons],[180,0,1])
  const loss=personalWeekly([latest],pairs,'a',now)
  assert.equal(loss.fewestVisits,null)
  assert.deepEqual([loss.average,loss.maximums,loss.bestFinish],['0.0',0,0])
  assert.equal(stats.recent[0].href,'matches.html#fixture=wk_one')
  assert.equal(personalWeekly([leg('one',['a','c']),leg('two',['a','c'])],pairs,'a',now).played,0)
  assert.equal(personalWeekly(docs,pairs,'d',now).played,0)
  const pending=leg('one',['b','a'],undefined,{names:['Ben','Amy'],confirmed:['a']})
  const other=leg('two',['b','a'],'2027-03-15',{confirmed:[]})
  const unsigned=[pending,other,{...pending,id:'friendly'},leg('extra',undefined,undefined,{confirmed:[]})]
  assert.deepEqual(personalWeekly(unsigned,pairs,'a',now).pending,[{week:'2027-03-22',opponent:'Ben',
    action:'Waiting for opponent confirmation',href:'matches.html#fixture=wk_one'}])
  assert.equal(personalWeekly(unsigned,pairs,'b',now).pending[0].action,'Review your score')
  assert.equal(stats.pending.length,0)
})
test('weekly scoring bands count only the player’s own confirmed visits, including checkouts, once',()=>{
  const match=leg('final',undefined,undefined,{names:['Amy','Ben'],
    visits:[100,180,139,180,140,141],left:[122,0]})
  const bands=uid=>{
    const stats=personalWeekly([match,match],[pair('final')],uid,now)
    return [stats.highest,stats.tons,stats.bigTons,stats.maximums]
  }
  assert.deepEqual(bands('a'),[140,2,1,0])
  assert.deepEqual(bands('b'),[180,0,1,2])
})
test('weekly breakdown shows the signed-in player’s finish or remaining score when the second thrower wins',()=>{
  const match=leg('final',undefined,undefined,{names:['Amy','Ben'],
    visits:[100,180,0,180,60,141],left:[341,0]})
  const game=uid=>personalWeekly([match],[pair('final')],uid,now).recent[0]
  assert.deepEqual([game('a').highest,game('a').checkout,game('a').remaining],[100,null,341])
  assert.deepEqual([game('b').highest,game('b').checkout,game('b').remaining],[180,141,0])
  assert.deepEqual(game('a').opponentStats,{average:'167.0',visits:3,highest:180,checkout:141,remaining:0})
  assert.deepEqual(game('b').opponentStats,{average:'53.3',visits:3,highest:100,checkout:null,remaining:341})
  const firstWins=personalWeekly([leg('final')],[pair('final')],'a',now).recent[0]
  assert.deepEqual(firstWins.opponentStats,{average:'0.0',visits:2,highest:0,checkout:null,remaining:501})
})
test('invalid signatures require review even when the recorded visits are legal',()=>{
  for(const patch of [{confirmed:['a','a']},{confirmed:['other']},{confirmed:['b'],visits:[60],left:[441,501]}]){
    const docs=[leg('one',undefined,undefined,patch)]
    assert.equal(firstMatchStep(docs,'a',true,[pair('one')],now)[1],'Check result confirmations')
    assert.equal(resultFollowUps(docs,included,now)[0].error,'Check result confirmations')
    const stats=personalWeekly(docs,[pair('one')],'a',now)
    assert.equal(stats.played,0)
    assert.equal(stats.pending[0].action,'Check result confirmations')
    assert.equal(waitingProgress(docs,included,['a'],now).get('a').label,'Check result confirmations')
  }
})
test('weekly participation counts distinct players, repeat weeks and Irish summer midnight',()=>{
  const docs=[leg('a'),leg('a'),leg('b',['a','c']),leg('c',['b','a'],'2027-03-15')]
  const singleWeek=new Map([['c','2027-03-22']])
  assert.deepEqual(weeklyActivity(docs,included,now),{first:3,returning:2,singleWeek,current:3,matches:2,waiting:[]})
  assert.deepEqual(weeklyActivity(docs,included,now+1000),{first:3,returning:2,singleWeek,current:0,matches:0,waiting:[]})
  assert.deepEqual(weeklyActivity(docs,new Set(['b','c']),now),{first:0,returning:0,singleWeek:new Map(),current:0,matches:0,waiting:['b','c']})
})
test('participation trend retains earlier history, counts each player once and rolls over at Irish midnight',()=>{
  const recent=leg('recent',['a','c'])
  const docs=[recent,recent,leg('other',['a','b']),leg('old',['a','b'],'2027-02-01'),
    leg('older',['a','c'],'2027-01-04'),leg('pending',['b','c'],'2027-03-15',{confirmed:['c']})]
  const trend=participationTrend(docs,included,now)
  assert.equal(trend.length,4)
  assert.deepEqual(trend[0],{week:'2027-03-22',matches:2,first:0,second:2,regular:1})
  assert.equal(trend[1].matches,0)
  assert.deepEqual(participationTrend(docs,new Set(['a','c']),now)[0],
    {week:'2027-03-22',matches:1,first:0,second:2,regular:0})
  const next=participationTrend(docs,included,now+1000)
  assert.equal(next[0].week,'2027-03-29')
  assert.deepEqual(next[1],trend[0])
})
test('returning player review only shows bookings after each player’s first completed week',()=>{
  const docs=[leg('first',['a','b'],'2027-03-15'),leg('older',['b','c'],'2027-03-08',{confirmed:[]}),
    leg('later',['a','c'],'2027-03-22',{confirmed:['c']})]
  const {singleWeek}=weeklyActivity(docs,included,now)
  const rows=waitingProgress(docs,included,[...singleWeek.keys()],now,singleWeek)
  assert.equal(rows.get('a').ref,'wk_later')
  assert.equal(rows.get('a').label,'Needs to confirm result')
  assert.deepEqual(rows.get('b'),{label:'No later booking recorded'})
  assert.equal(rows.has('c'),false)
  docs.push(leg('return',['a','c']))
  assert.equal(weeklyActivity(docs,included,now).singleWeek.has('a'),false)
})
test('the first booking opens the exact weekly fixture and prioritises pending time changes',()=>{
  const at={toMillis:()=>now-1200000}
  const step=(move,uid='a')=>firstMatchStep([leg('island_2027-03-22_1',undefined,undefined,
    {visits:[],left:[501,501],confirmed:[],at,move})],uid,true,[pair('island_2027-03-22_1')],now-3600000)
  const move={by:'b',options:[{toMillis:()=>now-60000}]}
  assert.equal(step()[1],'Weekly match booked')
  for(const prompt of [step(),step(move),step(move,'b')]){
    assert.match(prompt[2],/23:39 \(Irish time\)/)
    assert.doesNotMatch(prompt[2],/23:58/)
  }
  assert.equal(step(move)[1],'Review a time change')
  assert.equal(step(move,'b')[1],'Time change requested')
  assert.equal(step(move)[4],'matches.html#fixture=wk_island_2027-03-22_1')
  assert.equal(step({...move,options:[{toMillis:()=>now-7200000}]})[1],'Weekly match booked')
})
test('a pending time change cannot postpone the original booking review reminder',()=>{
  const start=now-3600000
  for(const uid of ['a','b']){
    const step=(time,offer)=>firstMatchStep([leg('late',undefined,undefined,{
      at:{toMillis:()=>start},visits:[],left:[501,501],confirmed:[],
      move:{by:'b',options:[{toMillis:()=>offer}]}
    })],uid,true,[pair('late')],time)
    assert.equal(step(start,now)[1],uid==='a'?'Review a time change':'Time change requested')
    assert.equal(step(start,now+1000)[1],'Play your weekly match')
    const reminder=step(start+900000,now)
    assert.equal(reminder[1],'No score recorded yet')
    assert.match(reminder[2],/original booking stands.*admin review/)
    assert.doesNotMatch(step(start+900000,start+900000)[2],/pending/)
  }
})
test('both weekly steps offer review after 15 scoreless minutes until the Irish cutoff',()=>{
  const start=now-20*60000
  const booking=leg('late',undefined,undefined,{at:{toMillis:()=>start},visits:[],left:[501,501],confirmed:[]})
  for(const prior of [[],[leg('first',undefined,'2027-03-15')]]){
    const step=t=>firstMatchStep([...prior,booking],'a',true,[pair('first','2027-03-15'),pair('late')],t)
    assert.equal(step(start+899999)[1],'Play your weekly match')
    const prompt=step(start+900000)
    assert.equal(prompt[0],prior.length?5:3)
    assert.match(prompt[2],/admin review.*No automatic forfeit/)
    assert.equal(prompt[4],'matches.html#fixture=wk_late')
    assert.doesNotMatch(step(now+1000)[2],/still play/)
  }
})
test('waiting on a previous opponent does not hide a new pairing or invitation',()=>{
  const old=leg('old',['a','b'],'2027-03-15',{confirmed:['a']})
  const pair={id:'new',players:['c','a'],weekOf:'2027-03-22'}
  const invite=leg('new',pair.players,pair.weekOf,{status:'invited',confirmed:[],visits:[],
    left:[501,501],at:{toMillis:()=>now+500}})
  const past=['old','first'].map((id,i)=>({id,players:['a','b'],weekOf:i?'2027-03-08':'2027-03-15'}))
  const step=(docs,pairs=[pair])=>firstMatchStep(docs,'a',true,[...past,...pairs],now-7200000)
  assert.equal(step([old],[])[1],'Waiting for your opponent')
  assert.equal(step([old])[1],'Agree a match time')
  assert.equal(step([old,invite])[4],'matches.html#fixture=wk_new')
  assert.equal(step([invite,old,leg('first',undefined,'2027-03-08')])[0],5)
  assert.equal(step([leg('old',undefined,'2027-03-15',{confirmed:['b']}),invite])[1],'Confirm your result')
})
test('weekly dashboard and pairing card agree on clashes with a friendly and a proposed move',()=>{
  const stamp=h=>({toMillis:()=>Date.parse('2027-03-23T'+h+':00Z')})
  const time=stamp(16).toMillis()
  const invitation=leg('one',undefined,undefined,{status:'invited',visits:[],confirmed:[],left:[501,501],
    at:stamp(18),alternatives:[stamp(20)]})
  const assignment={...pair('one'),names:['One','Two']}
  const show=patch=>{
    const friendly={players:['b','c'],status:'accepted',visits:[],confirmed:[],at:stamp(18),...patch}
    const docs=[invitation,{id:'friendly',data:()=>friendly}]
    const step=firstMatchStep(docs,'b',true,[assignment],time)
    const card=pairingCards([assignment],'b',[],docs.map(d=>d.data()),time)[0]
    return [step[1]+' '+step[2],card.text]
  }
  for(const text of show({}))assert.match(text,/Earliest free .*20:00/)
  for(const text of show({move:{by:'b',options:[stamp(20)]}}))assert.match(text,/All offered times clash/)
  for(const text of show({status:'invited',players:['c','b']}))assert.match(text,/18:00/)
})
test('replacement times can overlap their original booking but must respect other fixtures',()=>{
  const stamp=hm=>({toMillis:()=>Date.parse('2027-03-23T'+hm+'Z')})
  const time=stamp('16:00').toMillis()
  const assignment={...pair('one'),names:['One','Two']}
  const show=(options,uid='a')=>{
    const weekly=leg('one',undefined,undefined,{visits:[],confirmed:[],left:[501,501],
      at:stamp('18:00'),move:{by:'b',options:options.map(stamp)}})
    const friendly={players:['a','c'],status:'accepted',visits:[],confirmed:[],at:stamp('20:00')}
    const docs=[weekly,{id:'friendly',data:()=>friendly}]
    const step=firstMatchStep(docs,uid,true,[assignment],time)
    const card=pairingCards([assignment],uid,[],docs.map(d=>d.data()),time)[0]
    return [step[1]+' '+step[2],card.text]
  }
  for(const line of show(['20:00']))assert.match(line,/All proposed changes clash/)
  assert.match(show(['18:30'])[0],/Review a time change/)
  assert.match(show(['20:00','21:00'])[1],/Still booked for .*18:00.*Earliest free change .*21:00/)
  assert.match(show(['20:00'],'b')[0],/Time change requested/)
})
test('weekly invitation summaries show only remaining distinct times in Irish local time',()=>{
  const timestamp=hour=>({toMillis:()=>Date.parse('2027-03-28T'+hour+':00Z')})
  const invite=leg('offer',undefined,undefined,{status:'invited',visits:[],confirmed:[],left:[501,501],
    at:timestamp(17),alternatives:[timestamp(20),timestamp(18)]})
  for(const uid of ['a','b']){
    const detail=hour=>firstMatchStep([invite],uid,true,[pair('offer')],timestamp(hour).toMillis())[2]
    assert.match(detail(17),/2 times offered .*Earliest .*19:00 \(Irish time\)/)
    assert.match(detail(18),/One time offered .*21:00 \(Irish time\)/)
    assert.doesNotMatch(detail(20),/Irish time/)
  }
})
test('weekly invitation guidance distinguishes sender, recipient, alternatives and the Irish cutoff',()=>{
  const invite=patch=>leg('offer',undefined,undefined,{status:'invited',visits:[],confirmed:[],left:[501,501],...patch})
  const step=(uid,patch={},at=now,extra=[])=>firstMatchStep([...extra,invite(patch)],uid,true,
    [pair('offer'),pair('first','2027-03-15')],at)
  const offers={alternatives:[{toMillis:()=>now+500}]}
  assert.equal(step('a',offers)[1],'Waiting for a reply')
  assert.equal(step('b',offers)[1],'Reply to your weekly invitation')
  assert.equal(step('b',offers)[4],'matches.html#fixture=wk_offer')
  assert.match(step('a',{},now-7200000)[2],/Withdraw/)
  assert.match(step('b',{},now-7200000)[2],/Suggest/)
  assert.match(step('b')[2],/No new start times/)
  assert.equal(step('b',offers,now+1000)[4],'#edit')
  assert.equal(step('a',offers,now,[leg('first',undefined,'2027-03-15')])[0],5)
  assert.equal(step('b',{status:'cancelled'})[4],'matches.html#weekly')
  assert.equal(firstMatchStep([invite({status:'cancelled'})],'b',true,[],now)[4],'#edit')
})
test('a later booking does not hide a first or second fixture with time left to arrange',()=>{
  const cutoff=Date.parse('2027-03-28T21:59Z')
  const pairs=[pair('next','2027-03-29'),pair('sun'),pair('prior','2027-03-15')]
  for(const prior of [[],[leg('prior',undefined,'2027-03-15')]]){
    for(const status of ['invited','accepted']){
      const next=leg('next',undefined,'2027-03-29',{status,visits:[],confirmed:[],left:[501,501]})
      const step=time=>firstMatchStep([next,...prior],'a',true,pairs,time)
      assert.equal(step(cutoff)[0],prior.length?5:2)
      assert.equal(step(cutoff)[1],'Arrange your earlier weekly match')
      assert.equal(step(cutoff)[4],'matches.html#pair=sun')
      assert.equal(step(cutoff+1)[4],'matches.html#fixture=wk_next')
    }
  }
})
test('an exhausted Sunday invitation gives way to the next draw only once its last option expires',()=>{
  const last=Date.parse('2027-03-28T22:00Z') // 23:00 in Ireland after the clock change
  const offer={status:'invited',visits:[],confirmed:[],left:[501,501]}
  const sunday=leg('sun',undefined,undefined,{...offer,alternatives:[{toMillis:()=>last}]})
  const next=leg('next',undefined,'2027-03-29',offer)
  const pairs=[pair('sun'),pair('next','2027-03-29'),pair('prior','2027-03-15')]
  for(const prior of [[],[leg('prior',undefined,'2027-03-15')]]){
    const step=(time,more=[])=>firstMatchStep([...prior,sunday,...more],'b',true,pairs,time)
    assert.equal(step(last-1,[next])[4],'matches.html#fixture=wk_sun')
    assert.equal(step(last)[4],'matches.html#pair=next')
    assert.equal(step(last,[next])[4],'matches.html#fixture=wk_next')
    assert.equal(step(last,[next])[0],prior.length?5:2)
  }
})
test('first and second booking shortcuts target the earliest week still open for offers',()=>{
  const pairs=[pair('later','2027-04-05'),pair('next','2027-03-29'),pair('sun'),pair('prior','2027-03-15')]
  for(const prior of [[],[leg('prior',undefined,'2027-03-15')]]){
    assert.equal(firstMatchStep(prior,'a',true,pairs,now-7200000)[4],'matches.html#pair=sun')
    assert.equal(firstMatchStep(prior,'a',true,pairs,now)[4],'matches.html#pair=next')
    assert.equal(firstMatchStep(prior,'a',true,[pair('bad#id','2027-03-29')],now)[4],'matches.html#weekly')
  }
})
test('first match guide separates approval, invitations, play and mutual confirmation',()=>{
  const step=(docs,approved=true,assigned=true)=>firstMatchStep(docs,'a',approved,assigned?[pair('a'),pair('b','2027-03-15')]:[],now)
  assert.equal(step([],false)[0],1)
  assert.equal(step([],true,false)[4],'#edit')
  assert.equal(step([{...leg('a'),id:'friendly'}])[0],2)
  assert.equal(step([leg('a',['b','c'])])[0],2)
  const match=change=>step([leg('a',undefined,undefined,change)])
  assert.equal(match({status:'invited'})[4],'matches.html#weekly')
  assert.equal(match({left:[501,501],visits:[],confirmed:[]})[0],3)
  assert.match(match({confirmed:['b']})[1],/Confirm your result/)
  assert.match(match({confirmed:['a']})[1],/Waiting/)
  assert.match(match({visits:[501]})[1],/Check/)
  assert.equal(step([leg('a')])[0],4)
  assert.equal(step([leg('a'),leg('b')])[0],4)
  assert.equal(step([leg('a'),leg('b',['a','b'],'2027-03-15')]),null)
})
test('second-week guidance advances from a fresh pairing to a booking and disappears after confirmation',()=>{
  const first=leg('one',['a','b'],'2027-03-15')
  const pair={id:'two',players:['c','a'],weekOf:'2027-03-22'}
  const step=(more=[],pairs=[pair])=>firstMatchStep([first,...more],'a',true,
    [{id:'one',players:['a','b'],weekOf:'2027-03-15'},...pairs],now)
  assert.equal(step([],[])[4],'#edit')
  assert.equal(step([],[{...pair,weekOf:'2027-03-15'},{...pair,players:['c','b']}])[0],4)
  assert.equal(step([{...leg('friend'),id:'friendly'}])[4],'matches.html#weekly')
  const next=change=>leg('two',pair.players,pair.weekOf,change)
  assert.equal(step([next({visits:[],left:[501,501],confirmed:[]})])[4],'matches.html#fixture=wk_two')
  assert.match(step([next({confirmed:['c']})])[1],/Confirm your result/)
  assert.match(step([next({confirmed:['a']})])[1],/Waiting/)
  assert.equal(step([next({})]),null)
})
test('friendlies, excluded opponents and unverified or wrongly dated results cannot inflate activity',()=>{
  const docs=[{...leg('x'),id:'friendly'},leg('outside',['a','test']),leg('future',undefined,'2027-03-29'),
    leg('badWeek',undefined,'2027-03-23'),leg('wrong',undefined,undefined,{at:{toMillis:()=>0}}),
    ...[{confirmed:['a']},{visits:[501]},{status:'cancelled'},{weeklyId:null}].map((change,i)=>leg('bad'+i,undefined,undefined,change))]
  assert.deepEqual(weeklyActivity(docs,included,now),{first:0,returning:0,singleWeek:new Map(),current:0,matches:0,waiting:['a','b','c']})
})
