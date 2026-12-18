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
    if(url.includes('accounts:lookup'))return Response.json({users:[{emailVerified:true,localId:'abc'}]})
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
test('alerts require a verified member, claim a single send and use a fixed recipient',async t=>{
  const before=process.env
  process.env={...before,MEMBER_SMTP_PASSWORD:'mock',MEMBER_ALERT_TO:'owner@example.test'}
  t.after(()=>{process.env=before})
  let verified=false,claimed=false,sent=0
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('accounts:lookup'))return Response.json({users:[{emailVerified:verified,localId:'abc'}]})
    if(url.endsWith('/members/abc'))return Response.json({createTime:new Date().toISOString()})
    assert.ok(url.endsWith('/joinAlerts?documentId=abc'))
    if(claimed)return new Response(null,{status:409})
    claimed=true
    return Response.json({})
  })
  let online=false
  t.mock.method(nodemailer,'createTransport',()=>({verify:async()=>{if(!online)throw Error('offline')},sendMail:async message=>{
    assert.equal(message.to,'owner@example.test')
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
  assert.equal(sent,1)
})
