// Run from the repo root with node scripts/check-scoring-rules.mjs <firestore-emulator.jar>
// Uses a disposable demo database on loopback only. No Firebase account needed.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {checkout,visit} from '../score.mjs'
import {weekBounds} from '../availability.mjs'
import {prepareSeason,reviewReservedSeason} from './season-reservations.mjs'

const project='demo-ochecrew'
const port='18739'
const base='http://127.0.0.1:'+port+'/v1/projects/'+project+'/databases/(default)/documents/'
if(!process.argv[2])throw Error('Provide a local Firestore emulator JAR')
const child=spawn(process.env.JAVA||'java',['-jar',process.argv[2],'--host','127.0.0.1','--port',port,
  '--project_id',project,'--rules','firestore.rules'],{windowsHide:true})
let log=''
for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{log=(log+chunk).slice(-4000)})
const closed=once(child,'close')
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
function token(uid){
  const now=Math.floor(Date.now()/1000)
  return encode({alg:'none',typ:'JWT'})+'.'+encode({sub:uid,user_id:uid,email_verified:true,
    aud:project,iss:'https://securetoken.google.com/'+project,iat:now,exp:now+3600})+'.'
}
function value(x){
  if(x instanceof Date)return {timestampValue:x.toISOString()}
  if(Array.isArray(x))return {arrayValue:{values:x.map(value)}}
  if(x&&typeof x==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(x).map(([k,v])=>[k,value(v)]))}}
  return typeof x==='number'?{integerValue:String(x)}:{stringValue:x}
}
async function write(path,data,uid,expected=200){
  const fields=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,value(v)]))
  const res=await fetch(base+path,{method:'PATCH',headers:{'Content-Type':'application/json',
    Authorization:'Bearer '+(uid?token(uid):'owner')},body:JSON.stringify({fields})})
  const body=await res.text()
  assert.equal(res.status,expected,path+' '+(uid||'seed')+' '+JSON.stringify(data)+' '+body.slice(0,500))
}
try{
  for(let i=0;i<150&&!log.includes('Dev App Server is now running')&&child.exitCode===null;i++)await wait(100)
  assert.match(log,/Dev App Server is now running/)
  const season=seasonId=>prepareSeason(project,{phase:'competitive',seasonId,county:null,
    ids:['a','b','c'],firstMonday:'2027-03-22',bestOf:1})
  const commit=payload=>fetch(base.slice(0,-1)+':commit',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer owner'},body:JSON.stringify(payload)})
  const drafts=[season('spring'),season('summer')]
  // Force the last reservation to collide. Neither the losing season nor its
  // earlier reservations should survive a failed commit.
  const shared=drafts[0].writes.at(-1).update
  const collision=drafts[1].writes.at(-1).update
  collision.name=shared.name
  collision.fields.resultId=shared.fields.resultId
  const attempts=await Promise.all(drafts.map(commit))
  assert.equal(attempts.filter(r=>r.ok).length,1)
  const loser=attempts.findIndex(r=>!r.ok)
  assert.equal((await attempts[loser].json()).error.status,'ALREADY_EXISTS')
  for(const [i,draft] of drafts.entries()){
    for(const {update} of draft.writes.slice(0,-1)){
      const res=await fetch(base+update.name.split('/documents/')[1],{headers:{Authorization:'Bearer owner'}})
      assert.equal(res.status,i===loser?404:200)
    }
  }
  assert.equal((await commit(season(loser===0?'summer':'spring'))).ok,false)
  const winner=drafts[1-loser]
  const [header,...links]=await Promise.all(winner.writes.map(async({update})=>{
    const response=await fetch(base+update.name.split('/documents/')[1],{headers:{Authorization:'Bearer owner'}})
    assert.equal(response.status,200)
    return response.json()
  }))
  const standings=reviewReservedSeason(project,header.fields.seasonId.stringValue,header,links,[])
  assert.equal(standings.outstanding,3)
  assert.ok(standings.rows.every(row=>row.points===0))
  console.log('Passed concurrent season reservations, rollback and duplicate season rejection')
  const now=Date.now(),players=['a','b']
  const game={status:'accepted',at:new Date(now-120000),players,visits:[],left:[501,501],confirmed:[]}
  // A cross-county welcome requires both opt-ins and a completed, jointly confirmed leg.
  const host={alias:'Host',county:'Cork'},guest={alias:'Guest',county:'Down'}
  await write('admins/host',{role:'admin'})
  await write('members/host',host)
  await write('members/guest',guest)
  await write('pool/host',host)
  const room='fixtures/welcome',review={reviewer:'host',fixture:'welcome'}
  const invite={...game,players:['host','guest'],names:[host.alias,guest.alias],
    status:'invited',at:new Date(now+3600000)}
  await write(room,invite,'host',403)
  await write('pool/guest',guest)
  await write(room,invite,'host')
  const accepted={...invite,status:'accepted'}
  await write(room,accepted,'host',403)
  await write(room,accepted,'guest')
  await write('approvals/guest',review,'host',403)
  // Move only the booking time back, then play every visit as its actual participant.
  let leg={...accepted,at:game.at}
  await write(room,leg)
  for(const points of [180,60,180,60,141]){
    const turn=leg.visits.length%2
    const left=[...leg.left]
    left[turn]-=points
    leg={...leg,left,visits:[...leg.visits,points]}
    await write(room,leg,leg.players[turn])
  }
  await write(room,{...leg,confirmed:['host','guest']},'host',403)
  await write(room,{...leg,confirmed:['guest']},'guest')
  await write('approvals/guest',review,'host',403)
  await write(room,{...leg,confirmed:['guest','host']},'host')
  await write('approvals/guest',review,'guest',403)
  await write('approvals/host',review,'host',403)
  await write('approvals/other',review,'host',403)
  await write('approvals/guest',review,'host')
  async function grant(uid,place,actor='host'){
    const name='projects/'+project+'/databases/(default)/documents/'
    const writes=[
      {update:{name:name+'founders/'+uid,fields:{place:value(place)}},
       updateTransforms:[{fieldPath:'started',setToServerValue:'REQUEST_TIME'}]},
      {update:{name:name+'foundingPlaces/'+place,fields:{uid:value(uid)}}}
    ]
    const res=await fetch(base.slice(0,-1)+':commit',{method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token(actor)},body:JSON.stringify({writes})})
    return res.status
  }
  assert.equal(await grant('guest','1','guest'),403)
  assert.equal(await grant('guest','31'),403)
  assert.equal(await grant('host','1'),403)
  assert.equal(await grant('other','1'),403)
  await write('foundingPlaces/1',{uid:'guest'},'host',403)
  assert.equal(await grant('guest','1'),200)
  assert.equal(await grant('guest','2'),403)
  await write('pool/other',guest)
  await write('approvals/other',review)
  assert.equal(await grant('other','1'),403)
  assert.equal(await grant('other','30'),200)
  for(const [path,actor,status] of [['founders/guest','guest',200],['founders/guest','other',403],
    ['founders','host',200],['founders','guest',403],['foundingPlaces/1','guest',403]]){
    const response=await fetch(base+path,{headers:{Authorization:'Bearer '+token(actor)}})
    assert.equal(response.status,status,path)
  }
  console.log('Passed private founding grants, slot cap, eligibility and duplicate rejection')
  console.log('Passed cross-county welcome invitation, scoring, joint confirmation and admin approval')
  // Use a future Irish week so the invitation stays valid on every test day.
  const monday=new Date(now)
  monday.setUTCDate(monday.getUTCDate()+15-(monday.getUTCDay()||7))
  const weekOf=monday.toISOString().slice(0,10)
  const [opens,closes]=weekBounds(weekOf).map(ms=>new Date(ms))
  const weeklyId='island_'+weekOf+'_0',booking='fixtures/wk_'+weeklyId
  await write('weekly/'+weeklyId,{weekOf,players:invite.players,opens,closes})
  const weeklyInvite={...invite,at:opens,weekOf,weeklyId}
  await write(booking,{...invite,at:opens},'host',403)
  await write('fixtures/unlinked',weeklyInvite,'host',403)
  await write(booking,{...weeklyInvite,at:new Date(+opens-1)},'host',403)
  await write(booking,{...weeklyInvite,alternatives:[closes]},'host',403)
  await write(booking,weeklyInvite,'host')
  const booked={...weeklyInvite,status:'accepted'}
  await write(booking,booked,'guest')
  const revised=new Date(+closes-3600000)
  await write(booking,{...booked,move:{by:'guest',options:[revised,closes]}},'guest',403)
  await write(booking,{...booked,move:{by:'guest',options:[revised]}},'guest')
  const changed={...booked,at:revised,prior:[opens]}
  await write(booking,changed,'guest',403)
  await write(booking,{...booked,at:revised},'host',403)
  await write(booking,changed,'host')
  await write('fixtures/separate',{...invite,at:closes},'host')
  console.log('Passed weekly identity, Irish boundaries, rearrangement history and separate friendly')
  for(const [id,offset] of [['open',600000],['closed',-60000]]){
    await write('weekly/'+id,{players,closes:new Date(now+offset)})
    const fixture={...game,weeklyId:id,weekOf:'2026-12-14'}
    const path='fixtures/wk_'+id
    await write(path,fixture)
    const first={...fixture,visits:[60],left:[441,501]}
    await write(path,first,'b',403)
    await write(path,first,'a',offset>0?200:403)
    if(offset<0)await write(path,first)
    await write(path,fixture,'a',offset>0?200:403)
    if(offset>0)await write(path,first,'a')
    const second={...first,visits:[60,45],left:[441,456]}
    await write(path,second,'b')
    await write(path,first,'b')
    const finish={...fixture,visits:[180,0,180,0,141],left:[0,501]}
    await write(path,finish)
    await write(path,{...finish,confirmed:['a']},'a')
    await write(path,{...finish,confirmed:['a','b']},'b')
  }
  // Compare every total and possible double finish against the player scorer.
  for(let n=0;n<=180;n++){
    const path='fixtures/friendly'
    await write(path,game)
    let possible=true
    try{visit(game,n)}catch{possible=false}
    await write(path,{...game,visits:[n],left:[501-n,501]},'a',possible?200:403)
    if(n<2)continue
    const setup={...game,visits:[100,0,100,0,100,0,100-Math.floor(n/2),0,101-Math.ceil(n/2),0],left:[n,501]}
    await write(path,setup)
    await write(path,{...setup,visits:[...setup.visits,n],left:[0,501]},'a',checkout(n)?200:403)
  }
  console.log('Passed weekly start, undo, continuation, confirmation and 360 score decisions')
}finally{
  child.kill()
  await closed
}
