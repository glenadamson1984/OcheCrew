import test from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import {receive,recentEvents,eventSummary} from '../server/pro-events.mjs'
test('owner history distinguishes scheduled, reversed and completed cancellations without storing previous attributes',async()=>{
  const created=Date.parse('2027-01-03T12:00Z')/1000
  const change=(n,patch,previous_attributes={},action='updated')=>eventSummary({
    id:'evt_'+n,type:'customer.subscription.'+action,livemode:true,created:created+n,
    data:{object:{id:'sub_123',customer:'cus_123',metadata:{ochecrew_uid:'private'},
      status:'active',cancel_at:null,cancel_at_period_end:false,...patch},previous_attributes}
  })
  const events=[change(1,{cancel_at_period_end:true}),change(2,{},{cancel_at_period_end:true,notes:'private'}),
    change(3,{}),change(4,{cancel_at:created+600}),change(5,{status:'canceled'},{},'deleted')]
  assert.ok(!JSON.stringify(events).includes('private'))
  const files=new Map(events.map(e=>['pro/2027-01/'+e.id+'.json',e]))
  const history=await recentEvents((created+10)*1000,{
    list:async({prefix})=>({blobs:[...files.keys()].filter(k=>k.startsWith(prefix)).map(pathname=>({pathname}))}),
    get:async path=>({statusCode:200,stream:JSON.stringify(files.get(path))})
  })
  assert.deepEqual(history.events.map(e=>e.label),['Subscription ended','Cancellation scheduled',
    'Subscription updated','Scheduled cancellation reversed','Cancellation scheduled'])
})
test('private payment history isolates missing or invalid files and returns only safe fields',async()=>{
  const time=Date.parse('2027-03-01T12:00Z')
  const files=['evt_A','evt_B','evt_C','evt_D'].map(id=>({pathname:'pro/2027-03/'+id+'.json',uploadedAt:new Date(time)}))
  const history=await recentEvents(time,{
    list:async({prefix})=>({blobs:files.filter(f=>f.pathname.startsWith(prefix))}),
    get:async(path,opts)=>{
      assert.equal(opts.access,'private')
      if(path===files[1].pathname)return null
      if(path===files[2].pathname)throw Error('temporary error')
      return {statusCode:200,stream:JSON.stringify({id:'evt_A',type:'invoice.paid',object:'in_A',
        created:time/1000,amount:499,status:'paid',customer:'cus_X',email:'private@example.org'})}
    }
  })
  assert.equal(history.unavailable,3)
  assert.deepEqual(history.events.map(e=>e.id),['evt_A'])
  assert.equal(history.events[0].amount,499)
  assert.equal(Object.hasOwn(history.events[0],'email'),false)
})
import {report,subscriptions} from '../server/pro-report.mjs'
import proReport from '../api/pro-report.js'
import {overlappingPlans,invoiceFollowUp} from '../pro-dashboard.mjs'
test('invoice follow-up counts retries once and pairs out-of-order payments only to the same invoice',()=>{
  const fail=(object,created)=>({object,created,type:'invoice.payment_failed',customer:'cus_a'})
  const pay=(id,time)=>({...fail(id,time),type:'invoice.paid'})
  const rows=[pay('in_A',30),fail('in_B',20),fail('in_A',20),fail('in_A',10),pay('in_C',40),
    pay('in_B',15),fail('in_B',10),fail(undefined,15),fail('in_../',5)]
  assert.deepEqual(invoiceFollowUp(rows),new Map([['in_A',30],['in_B',null]]))
  assert.deepEqual(invoiceFollowUp([...rows].reverse()),invoiceFollowUp(rows))
})
const now=Date.now()
const sub=(id,status='active',year=false)=>({id,livemode:true,status,metadata:{ochecrew_uid:id},customer:'cus_'+id,
  items:{data:[{quantity:1,current_period_end:Math.floor(now/1000)+3600,price:{
    id:year?'price_1Up2cTQEQNsMCUzr9oSM623y':'price_1Up2akQEQNsMCUzr0Lk7SVct',
    product:'prod_Vqk4PbR5zMqKwT',currency:'gbp',unit_amount:year?4999:499,
    recurring:{interval:year?'year':'month',interval_count:1}}}]}})
test('billing report separates scheduled cancellations, failed renewals and expired access',()=>{
  const first=sub('a')
  const data=report([first,first,sub('b','active',true),{...sub('c'),cancel_at_period_end:true},
    sub('d','canceled'),sub('e','past_due'),sub('f','unpaid'),{...sub('g'),livemode:false},
    {...sub('h'),metadata:{}},{...sub('i'),items:{data:[]}}],now)
  assert.deepEqual([data.active,data.mrr,data.review,data.rows.length],[3,916,1,6])
  assert.equal(data.rows.find(r=>r.uid==='c').status,'ending')
  assert.equal(report([first],now+3700000).active,0)
})
test('admin sees overlapping live plans across customers without flagging repeated rows or old cancellations',()=>{
  const first=sub('a')
  const samePlayer=s=>({...s,metadata:first.metadata})
  const rows=report([first,sub('other'),samePlayer(sub('old','canceled')),samePlayer(sub('late','past_due'))],now).rows
  assert.deepEqual(overlappingPlans([...rows,...rows]),[])
  const second=samePlayer({...sub('year','active',true),cancel_at_period_end:true})
  const plans=report([first,second,sub('other')],now)
  assert.equal(plans.active,2)
  assert.deepEqual(overlappingPlans(plans.rows).map(group=>group.map(r=>r.id)),[['a','year']])
})
test('paginated subscriptions use read-only requests',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(opts.method,undefined)
    calls.push(url)
    return Response.json({data:[sub('a'+calls.length)],has_more:calls.length===1})
  })
  assert.equal((await subscriptions('example')).length,2)
  assert.match(calls[1],/starting_after=a1/)
})
test('webhooks need a fresh signature and durable storage, ignore test mode, and omit personal fields',async t=>{
  const env=process.env,secret='whsec_example'
  process.env={...env,VERCEL_ENV:'production',OCHECREW_STRIPE_WEBHOOK_SECRET:secret}
  t.after(()=>{process.env=env})
  const event={id:'evt_A1',livemode:true,type:'invoice.payment_failed',created:Math.floor(now/1000),
    data:{object:{id:'in_01',customer:'cus_a',currency:'gbp',amount_remaining:499,customer_email:'private',status:'open'}}}
  const saved=new Map()
  const call=async(data,extra='',age=0,save=async row=>saved.set(row.id,row))=>{
    const payload=JSON.stringify(data)
    const signature=Stripe.webhooks.generateTestHeaderString({payload,secret,timestamp:Math.floor(Date.now()/1000)-age})
    return (await receive(new Request('https://example.com',{method:'POST',headers:{'stripe-signature':signature},body:payload+extra}),save)).status
  }
  assert.equal(await call(event,' '),400)
  assert.equal(await call(event,'',600),400)
  assert.equal(await call({...event,livemode:false}),204)
  assert.equal(await call({...event,type:'unsupported'}),204)
  assert.equal(saved.size,0)
  assert.equal(await call(event,'',0,async()=>{throw Error()}),503)
  assert.equal(await call(event),204)
  assert.equal(await call(event),204)
  assert.equal(saved.size,1)
  assert.equal(saved.get('evt_A1').amount,499)
  assert.ok(!JSON.stringify([...saved]).includes('private'))
  for(const type of ['refund.created','charge.dispute.closed','customer.subscription.deleted']){
    assert.equal(await call({...event,type,id:'evt_B',data:{object:{id:'sub_01',metadata:{ochecrew_uid:'a'},amount:123,currency:'gbp'}}}),204)
    assert.equal(saved.get('evt_B').type,type)
  }
})
test('financial report checks verified owner and Firestore admin before reading Stripe',async t=>{
  const env=process.env
  process.env={VERCEL_ENV:'production',OCHECREW_STRIPE_LIVE_KEY:'rk_live_example'}
  t.after(()=>{process.env=env})
  const user={localId:'a',email:'someone@example.org',emailVerified:true}
  let admin=false,reads=0
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('accounts:lookup'))return Response.json({users:[user]})
    if(url.endsWith('/admins/a'))return new Response(null,{status:admin?200:403})
    reads++
    return Response.json({data:[sub('a')]})
  })
  const request=async(authorization='Bearer example')=>{
    const res={setHeader(){},status(code){this.code=code;return this},end(){return this.code},json(value){return value}}
    return proReport({method:'POST',headers:{authorization}},res)
  }
  assert.equal(await request(''),401)
  assert.equal(await request(),403)
  user.email='info@ochecrew.com'
  assert.equal(await request(),403)
  admin=true
  user.emailVerified=false
  assert.equal(await request(),403)
  assert.equal(reads,0)
  user.emailVerified=true
  const result=await request()
  assert.equal(result.plans.active,1)
  assert.equal(result.connected,false)
})
