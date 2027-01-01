import test from 'node:test'
import assert from 'node:assert/strict'
import nodemailer from 'nodemailer'
import {notificationHandler} from '../api/admin-message.js'
import {notifyPlayer} from '../admin-notice.mjs'

const messageId='abcdef0123456789abcd'
test('only a fresh committed admin welcome message can alert its verified recipient once',async t=>{
  let kind='welcome',admin=true,verified=true,enabled=true,stale=false
  const claimed=new Set(),outbox=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.headers.authorization,'Bearer mock')
    if(url.endsWith('/admins/host'))return new Response(null,{status:admin?200:403})
    assert.ok(url.endsWith('/chatIndex/'+messageId))
    return Response.json({fields:{sender:{stringValue:'host'},room:{stringValue:'player'},
      kind:{stringValue:kind},sent:{timestampValue:new Date(Date.now()-(stale?600000:0)).toISOString()}}})
  })
  t.mock.method(nodemailer,'createTransport',()=>({sendMail:async mail=>{
    outbox.push(mail)
    return {accepted:[mail.to]}
  }}))
  const handler=notificationHandler({
    configured:()=>enabled,
    lookup:async uid=>{
      assert.equal(uid,'player')
      return {localId:uid,emailVerified:verified,email:'player@example.test'}
    },
    reserve:async id=>{
      if(claimed.has(id))throw Error('Already used')
      claimed.add(id)
    }
  })
  const run=(authorization='Bearer mock')=>handler({method:'POST',headers:{authorization},
    body:{messageId,to:'intruder@example.test',text:'private chat content'}},
    {setHeader(){},status:code=>({end:()=>code})})
  assert.equal(await run(''),401)
  kind='fixture';assert.equal(await run(),403);kind='welcome'
  admin=false;assert.equal(await run(),403);admin=true
  verified=false;assert.equal(await run(),403);verified=true
  stale=true;assert.equal(await run(),403);stale=false
  enabled=false;assert.equal(await run(),503);enabled=true
  assert.equal(claimed.size,0)
  assert.equal(await run(),204)
  assert.equal(await run(),502)
  assert.equal(outbox.length,1)
  assert.equal(outbox[0].to,'player@example.test')
  assert.equal(outbox[0].subject,'You have unread messages in OcheCrew')
  assert.match(outbox[0].text,/https:\/\/ochecrew.com\/player.html/)
  assert.doesNotMatch(JSON.stringify(outbox),/intruder|private chat content/)
})

test('notify by message reference only and never turn mail failure into a failed chat',async t=>{
  const user={getIdToken:async()=>'mock'}
  let status=503
  const requests=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    requests.push([url,JSON.parse(options.body)])
    if(!status)throw Error()
    return {status}
  })
  assert.match(await notifyPlayer(user,messageId),/server setup/)
  status=204
  assert.match(await notifyPlayer(user,messageId),/accepted by the mail server/)
  status=0
  assert.match(await notifyPlayer(user,messageId),/Do not resend/)
  assert.deepEqual(requests,Array(3).fill(['/api/admin-message',{messageId}]))
})
