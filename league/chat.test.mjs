import test from 'node:test'
import assert from 'node:assert/strict'
import {draftLength,readMessage,senderLabel,timeline,lifetime,messageBody,messageDeadline,reportLink,earlierUnread,readingWindow,historyPage} from '../chat-model.mjs'
test('new replies keep the oldest displayed message available while scrolling back without reviving expiry',()=>{
  const rows=Array.from({length:44},(_,i)=>({id:'m'+i,sent:i+1,sender:'other'}))
  assert.equal(readingWindow(rows,20,'m20'),24)
  assert.equal(readingWindow(rows,40,'m20'),40)
  assert.equal(readingWindow(rows,20,null),20)
  const {active}=timeline(rows,'me',0,lifetime+21)
  assert.equal(readingWindow(active,20,'m20'),20)
  assert.equal(active.some(r=>r.id==='m20'),false)
})
test('chat warnings distinguish an earlier weekly closure from individual expiry',()=>{
  const sent=Date.parse('2027-03-20T22:30Z')
  assert.deepEqual(messageDeadline(sent),{label:'Expires',at:sent+lifetime})
  assert.deepEqual(messageDeadline(sent,sent+lifetime+1),{label:'Expires',at:sent+lifetime})
  assert.deepEqual(messageDeadline(sent,sent+3600000),{label:'Chat closes',at:sent+3600000})
})
test('opening the latest chat page cannot clear unread messages on earlier pages',()=>{
  const rows=Array.from({length:24},(_,i)=>({sender:i===2?'me':'other',sent:i+1}))
  assert.equal(earlierUnread(rows,20,'me',0),3)
  assert.equal(earlierUnread(rows,20,'me',2),1)
  assert.equal(earlierUnread(rows,20,'me',4),0)
  assert.equal(earlierUnread(rows,40,'me',0),0)
})
test('each message expires individually at 14 days, regardless of later replies',()=>{
  const now=2000000000,cut=now-14*86400000
  assert.equal(lifetime,14*86400000)
  const messages=[{id:'b',sent:cut+2,sender:'you'},{id:'a',sent:cut+1,sender:'me'},
    {id:'c',sent:cut,sender:'you'},{id:'d',sent:cut-1,sender:'me'}]
  const view=timeline(messages,'me',0,now)
  assert.deepEqual(view.expired,['c','d'])
  assert.deepEqual(view.active.map(r=>r.id),['a','b'])
  assert.equal(view.unread,1)
  assert.equal(view.next,now+1)
  assert.equal(timeline(messages,'me',cut+2,now).unread,0)
  assert.equal(timeline(messages,'me',0,now+2).active.length,0)
})
test('plain text messages reject blank and oversized entries',()=>{
  assert.throws(()=>messageBody('  \n'))
  assert.throws(()=>messageBody('a'.repeat(501)))
  assert.equal(messageBody('a'.repeat(500)).length,500)
  assert.equal(messageBody(' Monday at 9? '),'Monday at 9?')
})
test('reports are unsent drafts with a reference, without exposing chat text',()=>{
  const link=new URL(reportLink('abc'))
  assert.equal(link.protocol,'mailto:')
  assert.equal(link.pathname,'info@ochecrew.com')
  assert.match(link.searchParams.get('body'),/reference abc/)
})

test('welcome chat distinguishes the player from other admins without disclosing account IDs',()=>{
  assert.equal(senderLabel('a','a','Pat','p'),'You')
  assert.equal(senderLabel('b','a','Pat','p'),'Another admin')
  assert.equal(senderLabel('p','a','Pat','p'),'Player · Pat')
  assert.equal(senderLabel('a','p','Admin','p'),'League admin')
  assert.equal(senderLabel('p','p','Admin','p'),'You')
  assert.equal(senderLabel('b','a','Opponent',null),'Opponent')
})

test('earlier chat pages stop at the first unread reply without loading more than 20 extra messages',()=>{
  const rows=Array.from({length:65},(_,i)=>({sent:i+1,sender:i===41?'me':'other'}))
  assert.deepEqual(historyPage(rows,20,'me',41),{count:23,firstUnread:true})
  assert.deepEqual(historyPage(rows,20,'me',25),{count:40,firstUnread:true})
  assert.deepEqual(historyPage(rows,20,'me',24),{count:40,firstUnread:false})
  assert.deepEqual(historyPage(rows,40,'me',24),{count:41,firstUnread:true})
  assert.deepEqual(historyPage(rows,20,'me',45),{count:40,firstUnread:false})
  assert.deepEqual(historyPage(rows,60,'me',65),{count:65,firstUnread:false})
})

test('overlapping chat updates share reads within a conversation and allow retry after failure',async()=>{
  const cache=new Map()
  let reads=0
  const store={async read(){
    if(++reads===1)throw Error('offline')
    return 'reply'
  }}
  const first=readMessage(cache,store,'a')
  assert.equal(readMessage(cache,store,'a'),first)
  await assert.rejects(first,/offline/)
  assert.equal(await readMessage(cache,store,'a'),'reply')
  assert.equal(await readMessage(cache,store,'a'),'reply')
  assert.equal(reads,2)
  await readMessage(new Map(),store,'a')
  assert.equal(reads,3)
})

test('an old read failing after refresh leaves the replacement cached',async()=>{
  const cache=new Map()
  const stale=readMessage(cache,{async read(){throw Error('old')}},'a')
  cache.clear()
  const fresh=readMessage(cache,{async read(){return 'new'}},'a')
  await assert.rejects(stale,/old/)
  assert.equal(cache.get('a'),fresh)
  assert.equal(await fresh,'new')
})

test('chat counter and send validation agree after trimming pasted messages',()=>{
  const valid='a'.repeat(498)+'🎯'
  assert.deepEqual(draftLength(' '+valid+'\n'),{tooLong:false,label:'500 of 500 characters'})
  assert.equal(messageBody(' '+valid+'\n'),valid)
  assert.equal(draftLength(valid+'!').label,'Remove 1 more character to send.')
  assert.equal(draftLength(valid+'!!').label,'Remove 2 more characters to send.')
  assert.equal(draftLength(valid+'!').tooLong,true)
  assert.throws(()=>messageBody(valid+'!'))
})
