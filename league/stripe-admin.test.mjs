import test from 'node:test'
import assert from 'node:assert/strict'
import {setupTestCheckout} from '../stripe-rehearsal.mjs'

test('admin checkout opens both plans, handles cancellation and retries verification safely',async t=>{
  const fields={stripeTest:{scrollIntoView(){}},testCheckout:{},retryStripe:{},checkoutStatus:{},testPlan:{}}
  const redirects=[],calls=[]
  let reply
  const page={hash:'#stripeTest',pathname:'/admin.html',assign:url=>redirects.push(url)}
  const bindings={document:{getElementById:id=>fields[id]},location:page,
    history:{replaceState:(_,__,url)=>{page.hash=new URL(url,'https://ochecrew.ie').hash}}}
  for(const [name,value] of Object.entries(bindings)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{configurable:true,value})
    t.after(()=>prior?Object.defineProperty(globalThis,name,prior):delete globalThis[name])
  }
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push([url,opts.headers.Authorization,JSON.parse(opts.body)])
    return Response.json(reply)
  })
  const open=hash=>{
    page.hash=hash
    return setupTestCheckout({getIdToken:async()=>'mock'})
  }
  for(const interval of ['month','year']){
    await open('#stripeTest')
    fields.testPlan.value=interval
    reply={url:'https://checkout.stripe.com/test/'+interval}
    await Promise.all([fields.testCheckout.onclick(),fields.testCheckout.onclick()])
    assert.deepEqual(calls.pop(),['/api/stripe-test','Bearer mock',{interval}])
    assert.equal(calls.length,0)
    assert.deepEqual(redirects.splice(0),[reply.url])
    reply={verified:false,interval}
    await open('#stripeTest=cs_test_example')
    assert.equal(page.hash,'#stripeTest')
    assert.match(fields.checkoutStatus.textContent,/not confirmed/)
    assert.equal(fields.retryStripe.hidden,false)
    reply={verified:true,interval}
    await fields.retryStripe.onclick()
    assert.equal(fields.retryStripe.hidden,true)
    assert.match(fields.checkoutStatus.textContent,/No real payment/)
    assert.deepEqual(calls.splice(0),Array(2).fill(['/api/stripe-test','Bearer mock',{sessionId:'cs_test_example'}]))
  }
  await open('#stripeTest=cancelled')
  assert.match(fields.checkoutStatus.textContent,/cancelled/)
  await open('#stripeTest=cs_live_example')
  assert.match(fields.checkoutStatus.textContent,/Invalid/)
  assert.equal(calls.length,0)
  reply={url:'https://checkout.stripe.com.example.org/'}
  await fields.testCheckout.onclick()
  assert.equal(redirects.length,0)
  assert.match(fields.checkoutStatus.textContent,/unavailable/)
})
