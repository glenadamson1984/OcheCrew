import test from 'node:test'
import assert from 'node:assert/strict'
import billing from '../api/billing.js'

function setup(t){
  const env=process.env
  process.env={...env,VERCEL_ENV:'production',OCHECREW_BILLING_ENABLED:'true',OCHECREW_STRIPE_LIVE_KEY:'rk_live_fake'}
  t.after(()=>{process.env=env})
  const customer={id:'cus_a',livemode:true,metadata:{ochecrew_uid:'abc'}}
  const state={customers:[],open:[],subs:[],writes:[],verified:true,founder:false}
  const price={id:'price_1Up2akQEQNsMCUzr0Lk7SVct',livemode:true,active:true,currency:'gbp',unit_amount:499,
    recurring:{interval:'month',interval_count:1},tax_behavior:'inclusive',product:'prod_Vqk4PbR5zMqKwT'}
  const session={livemode:true,customer:'cus_a',mode:'subscription',status:'open',client_reference_id:'abc',
    metadata:{interval:'month'},url:'https://checkout.stripe.com/pay',currency:'gbp',amount_total:499}
  const sub={customer:'cus_a',livemode:true,metadata:customer.metadata,status:'active',
    items:{data:[{price,quantity:1,current_period_end:Date.now()/1000+3600}]}}
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const json=data=>Response.json(data)
    if(url.includes('accounts:lookup'))return json({users:[{email:'test@example.org',emailVerified:state.verified,localId:'abc'}]})
    if(url.endsWith('members/abc'))return json({})
    if(url.endsWith('founders/abc'))return new Response(null,{status:state.founder?200:404})
    const path=new URL(url).pathname
    if(opts.method==='POST'){
      state.writes.push(Object.fromEntries(opts.body))
      if(path==='/v1/customers')return json(customer)
      if(path==='/v1/checkout/sessions')return json(session)
      if(path==='/v1/billing_portal/sessions')return json({customer:'cus_a',livemode:true,url:'https://billing.stripe.com/session'})
    }
    if(path.startsWith('/v1/customers'))return json({data:state.customers})
    if(path==='/v1/billing_portal/configurations')return json({data:[{active:true,livemode:true,is_default:true,
      features:{subscription_cancel:{enabled:true,mode:'at_period_end'}}}]})
    if(path==='/v1/prices/price_1Up2cTQEQNsMCUzr9oSM623y')return json({...price,id:path.split('/').pop(),
      unit_amount:4999,recurring:{interval:'year',interval_count:1}})
    if(path.startsWith('/v1/prices/'))return json(price)
    if(path==='/v1/subscriptions')return json({data:state.subs})
    if(path==='/v1/checkout/sessions')return json({data:state.open})
    throw Error('Unexpected request')
  })
  const call=(action,interval='month',authorization='Bearer fake')=>billing({method:'POST',headers:{authorization},
    body:{action,interval,amount:1,customer:'cus_other',success_url:'https://example.org'}},
    {setHeader(){},status:code=>({json:data=>({code,...data})})})
  return {call,state,customer,session,sub,price}
}
test('billing fails closed for missing authority, test keys, disabled checkout and founding grants',async t=>{
  const {call,state}=setup(t)
  assert.equal((await call('subscribe','month','')).code,401)
  assert.equal((await call('subscribe','toString')).code,400)
  state.verified=false
  assert.equal((await call('subscribe')).code,403)
  state.verified=true
  state.founder=true
  assert.equal((await call('subscribe')).code,403)
  process.env.OCHECREW_BILLING_ENABLED='false'
  assert.equal((await call('subscribe')).code,503)
  process.env.OCHECREW_BILLING_ENABLED='true'
  process.env.OCHECREW_STRIPE_LIVE_KEY='rk_test_fake'
  assert.equal((await call('subscribe')).code,503)
  assert.equal(state.writes.length,0)
})
test('checkout uses the approved price, owner and fixed return route and reuses open sessions',async t=>{
  const {call,state,customer,session,price}=setup(t)
  state.customers=[{...customer,metadata:{ochecrew_uid:'other'}}]
  assert.equal((await call('subscribe')).url,session.url)
  const [record,checkout]=state.writes
  assert.equal(record['metadata[ochecrew_uid]'],'abc')
  assert.equal(checkout.customer,'cus_a')
  assert.equal(checkout['line_items[0][price]'],price.id)
  assert.equal(checkout.success_url,'https://ochecrew.ie/player.html?billing=return#membership')
  state.customers=[customer]
  state.open=[session]
  assert.equal((await call('subscribe')).url,session.url)
  price.id='price_1Up2cTQEQNsMCUzr9oSM623y'
  price.unit_amount=4999
  price.recurring.interval='year'
  assert.equal((await call('subscribe','year')).code,409)
  assert.equal(state.writes.length,2)
  state.open=[]
  session.metadata.interval='year'
  session.amount_total=4999
  assert.equal((await call('subscribe','year')).code,200)
  session.url='https://example.org'
  assert.equal((await call('subscribe','year')).code,502)
})
test('subscription management remains available with sales off and entitlement requires the paid live plan',async t=>{
  const {call,state,sub,customer,price}=setup(t)
  state.customers=[customer]
  state.subs=[sub]
  assert.equal((await call('subscribe')).code,409)
  process.env.OCHECREW_BILLING_ENABLED='false'
  assert.equal((await call('status')).active,true)
  sub.cancel_at_period_end=true
  assert.equal((await call('status')).ending,true)
  price.unit_amount=1
  assert.equal((await call('status')).active,false)
  price.unit_amount=499
  sub.status='past_due'
  assert.equal((await call('status')).active,false)
  assert.equal((await call('manage')).url,'https://billing.stripe.com/session')
  assert.equal(state.writes[0].customer,'cus_a')
})
