import test from 'node:test'
import assert from 'node:assert/strict'
import nodemailer from 'nodemailer'
import {notificationHandler} from '../api/admin-message.js'
import {notifyPlayer} from '../admin-notice.mjs'

const messageId='abcdef0123456789abcd'
test('only a fresh committed admin welcome message can alert its verified recipient once',async t=>{
  let linked=false,kind='welcome',admin=true,verified=true,enabled=true,stale=false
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
      if(!linked)return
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
  assert.equal(await run(),424);linked=true
  verified=false;assert.equal(await run(),403);verified=true
  stale=true;assert.equal(await run(),403);stale=false
  enabled=false;assert.equal(await run(),503);enabled=true
  assert.equal(claimed.size,0)
  assert.equal(await run(),204)
  assert.equal(await run(),502)
  assert.equal(outbox.length,1)
  assert.equal(outbox[0].to,'player@example.test')
  assert.equal(outbox[0].subject,'You have unread messages in OcheCrew')
  assert.match(outbox[0].text,/https:\/\/ochecrew\.com\/player\.html#welcomeChat\n/)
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

import {addressBook} from '../alert-address.mjs'
test('a player binds only their own verified address, with private reads, expiry and deletion',async t=>{
  let verified=true,profile=true
  const data=new Map()
  const book=addressBook({
    async put(key,value,options){
      assert.equal(options.access,'private')
      data.set(key,value)
    },
    async get(key,options){
      assert.deepEqual(options,{access:'private',useCache:false})
      if(data.has(key))return {stream:data.get(key),statusCode:200}
    },
    async del(key){data.delete(key)}
  })
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.includes('accounts:lookup')){
      assert.deepEqual(JSON.parse(options.body),{idToken:'mock'})
      return Response.json({users:[{localId:'real',email:'verified@example.test',emailVerified:verified}]})
    }
    assert.match(url,/players\/real\?/)
    assert.equal(options.headers.authorization,'Bearer mock')
    return new Response(null,{status:profile?200:404})
  })
  const sync=(action='sync',authorization='Bearer mock')=>book.sync({method:'POST',headers:{authorization},
    body:{action,uid:'other',email:'fake@example.test'}},{setHeader(){},status:code=>({end:()=>code})})
  assert.equal(await sync('sync',''),401)
  profile=false
  assert.equal(await sync(),403)
  profile=true
  assert.equal(await sync(),204)
  assert.equal((await book.lookup('real')).email,'verified@example.test')
  assert.equal(await book.lookup('other'),undefined)
  const key=[...data.keys()][0]
  assert.doesNotMatch(data.get(key),/mock|fake/)
  data.set(key,JSON.stringify({email:'old@example.test',checked:0}))
  assert.equal(await book.lookup('real'),undefined)
  assert.equal(await sync(),204)
  verified=false
  assert.equal(await sync(),403)
  assert.equal(data.size,0)
  verified=true
  assert.equal(await sync(),204)
  profile=false
  assert.equal(await sync('remove'),204)
  assert.equal(data.size,0)
})

test('player messages notify only the configured admin without using the player email or chat text',async t=>{
  const before=process.env
  process.env={...before,MEMBER_ALERT_TO:'admin@example.test'}
  t.after(()=>{process.env=before})
  let owner=false,kind='welcome',age=0
  const outbox=[],claimed=new Set()
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.headers.authorization,'Bearer mock')
    if(url.endsWith('/players/player?mask.fieldPaths=county'))
      return new Response(null,{status:owner?200:403})
    assert.ok(url.endsWith('/chatIndex/'+messageId))
    return Response.json({fields:{sender:{stringValue:'player'},room:{stringValue:'player'},
      kind:{stringValue:kind},sent:{timestampValue:new Date(Date.now()-age).toISOString()}}})
  })
  t.mock.method(nodemailer,'createTransport',()=>({sendMail:async mail=>{
    outbox.push(mail)
    return {accepted:[mail.to]}
  }}))
  const handler=notificationHandler({
    configured:()=>true,lookup:()=>assert.fail('No player address needed'),
    reserve:async id=>{
      if(claimed.has(id))throw Error('Already claimed')
      claimed.add(id)
    }
  })
  const run=()=>handler({method:'POST',headers:{authorization:'Bearer mock'},
    body:{messageId,to:'wrong@example.test',text:'private reply',sender:'host'}},
    {setHeader(){},status:code=>({end:()=>code})})
  assert.equal(await run(),403)
  owner=true
  for(kind of ['fixture','weekly'])assert.equal(await run(),403)
  kind='welcome'
  age=600000
  assert.equal(await run(),403)
  age=0
  delete process.env.MEMBER_ALERT_TO
  assert.equal(await run(),503)
  assert.equal(claimed.size,0)
  process.env.MEMBER_ALERT_TO='admin@example.test'
  assert.equal(await run(),204)
  assert.equal(await run(),502)
  assert.equal(outbox.length,1)
  assert.equal(outbox[0].to,'admin@example.test')
  assert.ok(outbox[0].text.includes('https://ochecrew.com/admin.html#welcome-'+messageId+'\n'))
  assert.doesNotMatch(JSON.stringify(outbox),/wrong@example|private reply|player.html/)
})

test('welcome alert links accept only fresh player messages and fixed-length references',async()=>{
  const {welcomeReference,welcomeRoom}=await import('../welcome-link.mjs')
  const {lifetime}=await import('../chat-model.mjs')
  assert.equal(welcomeReference('#welcome-'+messageId),messageId)
  for(const hash of ['#welcome-','#welcome-../admins','#welcome-'+messageId+'/more','#welcomeChat'])
    assert.equal(welcomeReference(hash),null)
  const row={sender:'p',room:'p',kind:'welcome',sent:{toMillis:()=>1}}
  assert.equal(welcomeRoom(row,lifetime),'p')
  for(const other of [undefined,{...row,sender:'admin'},{...row,kind:'fixture'},{...row,sent:null}])
    assert.equal(welcomeRoom(other,lifetime),null)
  assert.equal(welcomeRoom(row,lifetime+1),null)
})
