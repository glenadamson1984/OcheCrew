import test from 'node:test'
import assert from 'node:assert/strict'
import {membership,planAccess,nextPlace,reservePlace,sixMonths,registrationOrder,founderSnapshot} from '../membership.mjs'
import checkout from '../api/stripe-test.js'

test('only server-confirmed membership snapshots distinguish founders from free players',()=>{
  for(const exists of [false,true]){
    const doc={exists:()=>exists,data:()=>({place:'3'})}
    assert.equal(founderSnapshot({...doc,metadata:{fromCache:true}}),undefined)
    assert.equal(founderSnapshot({...doc,metadata:{hasPendingWrites:true}}),undefined)
    assert.deepEqual(founderSnapshot({...doc,metadata:{fromCache:false}}),exists?{place:'3'}:null)
  }
})

test('founding list uses registration dates across pages and fails closed on missing records',async t=>{
  const doc=(uid,day)=>({name:'members/'+uid,createTime:'2027-01-0'+day+'T10:00:00Z'})
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.searchParams.has('pageToken')?
    {documents:[doc('b',1)]}:{documents:[doc('test',1),doc('a',2)],nextPageToken:'page2'}))
  const dates=await registrationOrder('mock',new Set(['a','b']))
  assert.ok(dates.get('b')<dates.get('a'))
  assert.equal(dates.has('test'),false)
  await assert.rejects(registrationOrder('mock',new Set(['missing'])),/Roster changed/)
})

test('waiting for an opponent preserves six calendar months and end dates clamp to the last day',()=>{
  const start=Date.parse('2027-08-31T19:00Z'),reserved=start-30*86400000
  const grant={started:{toMillis:()=>reserved},place:'1'}
  assert.equal(membership({weeks:0},grant,start).end,null)
  assert.equal(membership({weeks:1,firstStart:reserved-1},grant,start).start,reserved)
  const end=Date.parse('2028-02-29T19:00Z')
  assert.equal(sixMonths(start),end)
  const stats={weeks:12,firstStart:start}
  assert.equal(membership(stats,grant,end-1).pro,true)
  assert.equal(membership(stats,grant,end).pro,false)
  assert.equal(membership(stats,{...grant,place:'31'},end-1).pro,false)
})
test('planned access preserves history, limits free weeks and keeps friendlies separate',()=>{
  const free=membership({weeks:9},null,0)
  assert.equal(planAccess(free).weekly,true)
  assert.equal(planAccess(free,true).weekly,false)
  assert.equal(planAccess(free).friendly,false)
  const used=membership({weeks:10},null,0)
  assert.equal(planAccess(used).weekly,false)
  assert.equal(planAccess(used).history,true)
  const pro={...used,pro:true}
  assert.equal(planAccess(free).tournaments,false)
  assert.equal(planAccess(pro).tournaments,false)
  assert.equal(planAccess(pro).weekly,true)
  assert.equal(planAccess(pro,true).weekly,false)
  assert.equal(planAccess(pro,true).friendly,true)
})
test('founding slots never recycle and concurrent claims abort before writing',async()=>{
  const grants=Array.from({length:30},(_,i)=>({place:String(i+1)}))
  assert.equal(nextPlace(grants),null)
  assert.equal(nextPlace(grants.slice(0,29)),'30')
  const writes=[]
  const tx={get:async ref=>({exists:()=>ref==='used'}),set:(...args)=>writes.push(args)}
  await assert.rejects(reservePlace(tx,'used','slot','abc','1',0),/Already/)
  await assert.rejects(reservePlace(tx,'member','used','abc','1',0),/taken/)
  assert.equal(writes.length,0)
  await reservePlace(tx,'member','slot','abc','1',1)
  assert.deepEqual(writes,[['member',{place:'1',started:1}],['slot',{uid:'abc'}]])
})
test('Stripe rehearsal refuses live keys and non-admins and uses fixed test subscriptions',async t=>{
  const env=process.env
  process.env={...env,OCHECREW_STRIPE_TEST_KEY:'sk_live_mock'}
  t.after(()=>{process.env=env})
  let admin=false,live=false,amount
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.includes('accounts:lookup'))return Response.json({users:[{emailVerified:true,localId:'abc'}]})
    if(url.endsWith('/admins/abc'))return new Response(null,{status:admin?200:403})
    assert.equal(url,'https://api.stripe.com/v1/checkout/sessions')
    amount=options.body.get('line_items[0][price_data][unit_amount]')
    return Response.json({id:'cs_test_demo',livemode:live,url:'https://checkout.stripe.com/test'})
  })
  const call=interval=>checkout({method:'POST',headers:{authorization:'Bearer mock'},body:{interval,amount:1}},
    {setHeader(){},status:code=>({end:()=>code,json:()=>code})})
  for(const key of ['sk_live_mock','rk_live_mock','pk_test_mock','rk_test_','']){
    process.env.OCHECREW_STRIPE_TEST_KEY=key
    assert.equal(await call('month'),503)
  }
  process.env.OCHECREW_STRIPE_TEST_KEY='rk_test_mock'
  assert.equal(await call('month'),403)
  assert.equal(amount,undefined)
  admin=true
  assert.equal(await call('week'),400)
  assert.equal(await call('month'),200)
  assert.equal(amount,'499')
  assert.equal(await call('year'),200)
  assert.equal(amount,'4999')
  live=true
  assert.equal(await call('year'),502)
})
