import test from 'node:test'
import assert from 'node:assert/strict'
import checkout from '../api/stripe-test.js'

test('only a matching verified admin can confirm a paid OcheCrew test subscription',async t=>{
 const env=process.env
 process.env={...env,OCHECREW_STRIPE_TEST_KEY:'sk_test_mock'}
 t.after(()=>{process.env=env})
 let session,body,admin=true,denied
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
   if(url.includes('accounts:lookup'))return Response.json({users:[{localId:'tester',emailVerified:true}]})
   if(url.endsWith('/admins/tester'))return new Response(null,{status:admin?200:403})
   if(denied)return new Response('sensitive upstream error',{status:denied})
   if(opts.method==='POST'){
     body=opts.body
     return Response.json({id:'cs_test_ref',livemode:false,url:'https://checkout.stripe.com/test'})
   }
   assert.equal(url,'https://api.stripe.com/v1/checkout/sessions/cs_test_ref?expand[]=subscription')
   return Response.json(session)
 })
 const run=body=>checkout({method:'POST',headers:{authorization:'Bearer token'},body},
   {setHeader(){},status:code=>({end:()=>code,json:data=>data})})
 const verify=()=>run({sessionId:'cs_test_ref'})
 assert.equal(await run({sessionId:'cs_live_bad'}),400)
 for(const [interval,amount] of [['month',499],['year',4999]]){
   await run({interval})
   assert.equal(body.get('client_reference_id'),'tester')
   assert.equal(body.get('metadata[product]'),'ochecrew-test')
   assert.equal(body.get('metadata[interval]'),interval)
   assert.equal(body.get('success_url'),'https://ochecrew.ie/admin.html#stripeTest={CHECKOUT_SESSION_ID}')
   assert.match(body.get('cancel_url'),/#stripeTest=cancelled$/)
   const price={recurring:{interval,interval_count:1},currency:'gbp',unit_amount:amount}
   const subscription={livemode:false,status:'active',items:{data:[{quantity:1,price}]}}
   const data={id:'cs_test_ref',metadata:{product:'ochecrew-test',interval},livemode:false,mode:'subscription',client_reference_id:'tester',status:'complete',payment_status:'paid',currency:'gbp',amount_total:amount,subscription}
   session=data
   assert.deepEqual(await verify(),{verified:true,interval})
   for(const patch of [{livemode:true},{client_reference_id:'other'},{metadata:{}},{id:'cs_test_other'}]){
     session={...data,...patch}
     assert.equal(await verify(),403)
   }
   for(const patch of [{subscription:null},{payment_status:'unpaid'},{currency:'usd'},{amount_total:1},{subscription:{...subscription,status:'canceled'}},{subscription:{...subscription,livemode:true}}]){
     session={...data,...patch}
     assert.deepEqual(await verify(),{verified:false,interval})
   }
   session=data
   price.unit_amount=1
   assert.equal((await verify()).verified,false)
 }
 for(const [code,issue] of [[401,'test-key'],[403,'test-permissions']]){
   denied=code
   assert.deepEqual(await run({interval:'month'}),{issue})
   assert.deepEqual(await verify(),{issue})
 }
 admin=false
 assert.equal(await verify(),403)
})
