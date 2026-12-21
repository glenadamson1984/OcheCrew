import test from 'node:test'
import assert from 'node:assert/strict'
import {approveReviewedLeg,introduction} from './pool.mjs'
import {cycle,seedGroups,schedule,introductionDraw} from './season.mjs'
import {firstMatchStep,personalWeekly,weeklyActivity,weeklyRecords,unfinishedWeeks,resultFollowUps,unstartedBookings} from './activity.mjs'
import {visit} from '../score.mjs'
import {rearrange} from '../rearrange.mjs'
import {upcomingCalendar} from '../calendar.mjs'

// In-memory journey only. No Firebase, email, devices or real player data.
const stamp=t=>({toMillis:()=>t,isEqual:other=>other.toMillis()===t})
function booking(id,players,at){
  const game={players,names:players,status:'accepted',at:stamp(at),visits:[],confirmed:[],left:[501,501]}
  return {id,ref:id,data:()=>game}
}
function finish(game){
  for(const points of [180,60,180,60,141])Object.assign(game,visit(game,points,true))
  game.confirmed=[game.players[0]]
}

test('a Sunday match can finish after Irish midnight while the next opponent books independently',()=>{
  const cutoff=Date.parse('2027-11-01T00:00Z')
  const included=new Set(['a','b','c'])
  const pairs=[
    {id:'oct',weekOf:'2027-10-25',players:['b','a']},
    {id:'nov',weekOf:'2027-11-01',players:['a','c']}
  ]
  const weekly=pairs.map(({id,weekOf,players},index)=>{
    const record=booking('wk_'+id,players,cutoff+(index?19:-1)*3600000)
    Object.assign(record.data(),{weeklyId:id,weekOf})
    return record
  })
  const friendly=booking('F'.repeat(20),['a','b'],cutoff-7200000)
  finish(friendly.data())
  friendly.data().confirmed.push('b')
  const docs=[weekly[1],friendly,weekly[0]]
  const [old,next]=weekly.map(r=>r.data())
  const stats=time=>personalWeekly(docs,pairs,'a',time)
  const step=time=>firstMatchStep(docs,'a',true,pairs,time)
  assert.equal(unstartedBookings(docs,included,cutoff-1)[0].ref,'wk_oct')
  Object.assign(old,visit(old,180,true))
  assert.equal(unstartedBookings(docs,included,cutoff).length,0)
  assert.equal(unfinishedWeeks(docs,included,cutoff)[0].ref,'wk_oct')
  assert.equal(step(cutoff)[4],'matches.html#fixture=wk_oct')
  assert.equal(step(cutoff-1)[1],'Play your weekly match')
  assert.equal(step(cutoff)[1],'Finish an earlier weekly match')
  assert.match(step(cutoff)[2],/2027-10-25 .*You have 501 left .*Opponent has 321 left/)
  assert.match(firstMatchStep(docs,'b',true,pairs,cutoff)[2],/You have 321 left .*Opponent has 501 left/)
  assert.equal(stats(cutoff).played,0)
  assert.equal(upcomingCalendar(docs,cutoff).count,1)
  for(const points of [60,180,60,141])Object.assign(old,visit(old,points,true))
  assert.match(step(cutoff)[2],/2027-10-25 .*Your opponent finished first/)
  assert.match(firstMatchStep(docs,'b',true,pairs,cutoff)[2],/2027-10-25 .*You finished first/)
  old.confirmed=['a']
  assert.deepEqual(resultFollowUps(docs,included,cutoff)[0].missing,['b'])
  assert.equal(step(cutoff)[4],'matches.html#fixture=wk_nov')
  assert.equal(stats(cutoff).pending[0].href,'matches.html#fixture=wk_oct')
  const start=next.at.toMillis()
  finish(next)
  next.confirmed.push('c')
  assert.equal(stats(start).weeks,1)
  assert.equal(weeklyActivity(docs,included,start).returning,0)
  old.confirmed.push('b')
  assert.equal(step(start),null)
  assert.deepEqual(stats(start).pending,[])
  assert.deepEqual(stats(start).recent.map(r=>r.week),['2027-11-01','2027-10-25'])
  assert.equal(weeklyActivity(docs,included,start).returning,1)
  assert.deepEqual(weeklyRecords(docs,included,start).get('a'),{played:2,won:1,lost:1})
})

test('pilot journey from reviewed welcome through two different opponents across the Irish clock change',async()=>{
  const hour=3600000
  let now=Date.parse('2027-03-21T19:00Z')
  const welcome=booking('W'.repeat(20),['admin','a'],now)
  const records=[welcome],assignments=[],history=[],approvals=new Map()
  const step=()=>firstMatchStep(records,'a',approvals.has('a'),assignments,now)
  const personal=()=>personalWeekly(records,assignments,'a',now)
  const tx={get:async id=>id===welcome.id?welcome:{exists:()=>approvals.has(id)},
    set:(id,value)=>approvals.set(id,value)}
  const approve=()=>approveReviewedLeg(tx,'a',welcome,'admin','a',now)
  finish(welcome.data())
  await assert.rejects(approve,/Welcome leg changed/)
  assert.equal(step()[0],1)
  welcome.data().confirmed.push('a')
  await approve()
  assert.equal(step()[0],2)
  assert.equal(personal().played,0)
  const roster=['a','b','c','d'].map((uid,county)=>({uid,county,hours:'1'.repeat(168)}))
  const seeds=seedGroups(roster),[group]=cycle(seeds,roster).divisions
  assert.equal(group.name,introduction)
  const included=new Set(group.active),opponents=new Set()
  for(const [index,weekOf] of ['2027-03-22','2027-03-29'].entries()){
    const rotation=introductionDraw(group,history,{weekOf})
    const {fixtures:games,byes}=schedule(group,rotation,{weekOf})
    history.unshift({mode:'intro',rotation,seeds,games,byes})
    const pair=games.find(g=>g.players.includes('a'))
    const other=pair.players.find(id=>id!=='a')
    opponents.add(other)
    const id='island_'+weekOf+'_'+games.indexOf(pair)
    assignments.push({id,weekOf,players:pair.players})
    const friendly=booking(String(index).repeat(20),['a',other],now+hour)
    now+=hour
    finish(friendly.data())
    friendly.data().confirmed.push(other)
    records.push(friendly)
    assert.equal(personal().played,index)
    assert.equal(step()[4],'matches.html#pair='+id)
    const start=Date.parse(pair.startsAt)
    const record=booking('wk_'+id,['a',other],start),game=record.data()
    Object.assign(game,{weeklyId:id,weekOf,status:'invited'})
    records.push(record)
    assert.equal(step()[1],'Waiting for a reply')
    game.status='accepted'
    const later=[start+2*hour]
    Object.assign(game,rearrange(game,other,'propose',later,[],now,stamp))
    assert.equal(step()[1],'Review a time change')
    assert.equal(game.at.toMillis(),start)
    Object.assign(game,rearrange(game,'a','accept',later,[],now,stamp))
    assert.match(upcomingCalendar(records,now).content,/SEQUENCE:1/)
    now=game.at.toMillis()
    assert.equal(step()[1],'Play your weekly match')
    finish(game)
    assert.equal(personal().played,index)
    assert.equal(step()[1],'Waiting for your opponent')
    game.confirmed.push(other)
    assert.equal(personal().played,index+1)
    if(!index)assert.equal(step()[0],4)
  }
  assert.equal(step(),null)
  assert.equal(opponents.size,2)
  assert.equal(weeklyActivity(records,included,now).returning,1)
  assert.deepEqual(weeklyRecords(records,included,now).get('a'),{played:2,won:2,lost:0})
})
