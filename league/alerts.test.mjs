import test from 'node:test'
import assert from 'node:assert/strict'
import notify from '../api/new-member.js'
import nodemailer from 'nodemailer'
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
