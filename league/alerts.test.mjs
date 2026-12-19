import test from 'node:test'
import assert from 'node:assert/strict'
import notify from '../api/new-member.js'
import nodemailer from 'nodemailer'
import {notifyJoin} from '../member-alert.mjs'
test('mailbox check requires admin access and never takes a claim or sends a message',async t=>{
  const before=process.env
  process.env={...before,MEMBER_SMTP_PASSWORD:'mock',MEMBER_ALERT_TO:'owner@example.test'}
  t.after(()=>{process.env=before})
  let admin=false,verified=0,sends=0
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('accounts:lookup'))return Response.json({users:[{emailVerified:true,localId:'abc',email:'player@example.test'}]})
    assert.ok(url.endsWith('/admins/abc'))
    return new Response(null,{status:admin?200:404})
  })
  t.mock.method(nodemailer,'createTransport',()=>({verify:async()=>verified++,sendMail:async()=>sends++}))
  const check=()=>notify({method:'POST',headers:{authorization:'Bearer test','x-ochecrew-check':'smtp'}},
    {setHeader(){},status:code=>({end:()=>code})})
  assert.equal(await check(),403)
  assert.equal(verified,0)
  admin=true
  assert.equal(await check(),204)
  assert.equal(verified,1)
  assert.equal(sends,0)
})
test('pending alerts resume only for the same verified account and stop after success or expiry',async t=>{
  let value=null,calls=0,status=503
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>value,setItem:(key,v)=>{value=v},removeItem:()=>{value=null}
  }})
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage})
  const user={uid:'A',emailVerified:true,getIdToken:async()=>'secret'}
  const auth={currentUser:user}
  t.mock.method(globalThis,'fetch',async()=>{calls++;return {status}})
  await notifyJoin(auth,true)
  assert.equal(calls,1)
  assert.deepEqual(Object.keys(JSON.parse(value)),['uid','until'])
  await notifyJoin({currentUser:{...user,uid:'B'}})
  assert.equal(calls,1)
  status=502
  await notifyJoin(auth,false,async()=>{status=204})
  assert.equal(calls,3)
  assert.equal(value,null)
  await notifyJoin(auth)
  value=JSON.stringify({uid:'A',until:Date.now()-1})
  await notifyJoin(auth)
  assert.equal(value,null)
  assert.equal(calls,3)
})
test('join alert refreshes a stale token once and stops if the verified account changes',async t=>{
  const attempts=[],requests=[]
  const user={uid:'new',emailVerified:true,getIdToken:async force=>{
    attempts.push(force)
    return force?'fresh':'old'
  }}
  const auth={currentUser:user}
  let status=401
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(url,'/api/new-member')
    requests.push(opts.headers.Authorization)
    return {status}
  })
  await notifyJoin(auth,true,async()=>{status=204})
  assert.deepEqual(requests,['Bearer old','Bearer fresh'])
  status=403
  await notifyJoin(auth,true,async()=>{})
  assert.deepEqual(attempts,[false,true,false,true])
  await notifyJoin(auth,true,async()=>{auth.currentUser=null})
  assert.equal(requests.length,5)
  auth.currentUser=user
  await notifyJoin(auth,true,async()=>{user.emailVerified=false})
  assert.equal(requests.length,6)
})
test('alerts require a verified member, claim a single send and use a fixed recipient',async t=>{
  const before=process.env
  process.env={...before,MEMBER_SMTP_PASSWORD:'mock',MEMBER_ALERT_TO:'owner@example.test'}
  t.after(()=>{process.env=before})
  let verified=false,claimed=false,sent=0
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('accounts:lookup'))return Response.json({users:[{emailVerified:verified,localId:'abc',email:'player@example.test'}]})
    if(url.endsWith('/members/abc'))return Response.json({createTime:new Date().toISOString()})
    assert.ok(url.endsWith('/joinAlerts?documentId=abc'))
    if(claimed)return new Response(null,{status:409})
    claimed=true
    return Response.json({})
  })
  let online=false
  t.mock.method(nodemailer,'createTransport',()=>({verify:async()=>{if(!online)throw Error('offline')},sendMail:async message=>{
    assert.ok(['owner@example.test','player@example.test'].includes(message.to))
    sent++
  }}))
  const send=authorization=>notify({method:'POST',headers:{authorization},body:{to:'another@example.test'}},
    {setHeader(){},status:code=>({end:()=>code})})
  assert.equal(await send(''),401)
  assert.equal(await send('Bearer mock'),403)
  verified=true
  assert.equal(await send('Bearer mock'),502)
  assert.equal(claimed,false)
  online=true
  assert.equal(await send('Bearer mock'),204)
  assert.equal(await send('Bearer mock'),204)
  assert.equal(sent,2)
})

test('welcome email goes only to the server-verified account and stays separate from the admin alert',async t=>{
 const before=process.env;process.env={...before,MEMBER_SMTP_PASSWORD:'mock',MEMBER_ALERT_TO:'admin@example.test'};t.after(()=>process.env=before)
 const messages=[];t.mock.method(console,'info',()=>{})
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('accounts:lookup'))return Response.json({users:[{emailVerified:true,localId:'new',email:'verified@example.test'}]})
  if(url.endsWith('/members/new'))return Response.json({createTime:new Date().toISOString()})
  assert.ok(url.endsWith('/joinAlerts?documentId=new'));return Response.json({})
 })
 t.mock.method(nodemailer,'createTransport',()=>({verify:async()=>{},sendMail:async message=>messages.push(message)}))
 const result=await notify({method:'POST',headers:{authorization:'Bearer token'},body:{email:'attacker@example.test',to:'attacker@example.test',subject:'injected'}},{setHeader(){},status:code=>({end:()=>code})})
 assert.equal(result,204);assert.equal(messages.length,2)
 const welcome=messages.find(m=>m.to==='verified@example.test'),admin=messages.find(m=>m.to==='admin@example.test')
 assert.ok(welcome.subject.startsWith('Welcome to OcheCrew'));assert.match(welcome.text,/https:\/\/ochecrew.com\/matches.html/);assert.match(welcome.html,/Open My fixtures/);assert.equal(welcome.replyTo,'info@ochecrew.com');assert.ok(!JSON.stringify(admin).includes('verified@example.test'));assert.ok(!JSON.stringify(messages).includes('attacker@example.test'))
})
test('welcome preview requires admin access, sends to the verified admin only, and never claims a registration',async t=>{
 const before=process.env;process.env={...before,MEMBER_SMTP_PASSWORD:'mock',MEMBER_ALERT_TO:'admin@example.test'};t.after(()=>process.env=before)
 let allowed=false;const messages=[];t.mock.method(console,'info',()=>{})
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('accounts:lookup'))return Response.json({users:[{emailVerified:true,localId:'admin',email:'myadmin@example.test'}]})
  assert.ok(url.endsWith('/admins/admin'));return new Response(null,{status:allowed?200:404})
 })
 t.mock.method(nodemailer,'createTransport',()=>({verify:async()=>{},sendMail:async message=>messages.push(message)}))
 const send=()=>notify({method:'POST',headers:{authorization:'Bearer token','x-ochecrew-check':'welcome'},body:{to:'outsider@example.test'}},{setHeader(){},status:code=>({end:()=>code})})
 assert.equal(await send(),403);assert.equal(messages.length,0);allowed=true;assert.equal(await send(),204);assert.equal(messages.length,1);assert.equal(messages[0].to,'myadmin@example.test')
})
test('failure of one message does not prevent the other and diagnostic logs contain no recipient or token',async t=>{
 const before=process.env;process.env={...before,MEMBER_SMTP_PASSWORD:'mock',MEMBER_ALERT_TO:'admin@example.test'};t.after(()=>process.env=before)
 const log=[],sent=[];t.mock.method(console,'info',(...args)=>log.push(args));t.mock.method(console,'error',(...args)=>log.push(args))
 t.mock.method(globalThis,'fetch',async url=>url.includes('accounts:lookup')?Response.json({users:[{emailVerified:true,localId:'new',email:'player@example.test'}]}):url.endsWith('/members/new')?Response.json({createTime:new Date().toISOString()}):Response.json({}))
 t.mock.method(nodemailer,'createTransport',()=>({verify:async()=>{},sendMail:message=>{sent.push(message.to);if(message.to==='admin@example.test')throw Error('private smtp error admin@example.test')}}))
 assert.equal(await notify({method:'POST',headers:{authorization:'Bearer sensitiveToken'}},{setHeader(){},status:code=>({end:()=>code})}),502)
 assert.deepEqual(sent,['admin@example.test','player@example.test']);assert.match(JSON.stringify(log),/smtp_failed/);assert.ok(!JSON.stringify(log).includes('@'));assert.ok(!JSON.stringify(log).includes('sensitiveToken'))
})
test('invalid verified-recipient values cannot be used to send mail',async t=>{
 const before=process.env;process.env={...before,MEMBER_SMTP_PASSWORD:'mock',MEMBER_ALERT_TO:'admin@example.test'};t.after(()=>process.env=before)
 t.mock.method(globalThis,'fetch',async()=>Response.json({users:[{emailVerified:true,localId:'new',email:'one@example.test,other@example.test'}]}))
 t.mock.method(nodemailer,'createTransport',()=>assert.fail('must not create transport'))
 assert.equal(await notify({method:'POST',headers:{authorization:'Bearer token'}},{setHeader(){},status:code=>({end:()=>code})}),403)
})
