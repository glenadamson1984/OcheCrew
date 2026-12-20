import {plans} from '../membership.mjs'

// Admin rehearsal only. Never accept a client-supplied amount, user ID or URL.
export default async function checkout(req,res){
  res.setHeader('Cache-Control','no-store')
  const end=code=>res.status(code).end()
  if(req.method!=='POST')return end(405)
  const key=process.env.OCHECREW_STRIPE_TEST_KEY
  if(!/^(?:rk|sk)_test_[a-zA-Z0-9]+$/.test(key||''))return end(503)
  const {interval,sessionId}=req.body||{}
  if(sessionId!==undefined){
    if(typeof sessionId!=='string'||!/^cs_test_[a-zA-Z0-9]{1,200}$/.test(sessionId))return end(400)
  }else if(typeof interval!=='string'||!Object.hasOwn(plans,interval))return end(400)
  const authorization=req.headers.authorization||''
  if(!/^Bearer [\w.-]+$/.test(authorization))return end(401)
  try{
    const lookup=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:authorization.slice(7)})})
    if(!lookup.ok)return end(401)
    const user=(await lookup.json()).users?.[0]
    if(!user?.emailVerified||user.disabled||!/^[-\w]{1,128}$/.test(user.localId))return end(403)
    const admin=await fetch('https://firestore.googleapis.com/v1/projects/ochecrew/databases/(default)/documents/admins/'+user.localId,{headers:{authorization}})
    if(!admin.ok)return end(403)
    const headers={Authorization:'Bearer '+key}
    // Return only a fixed diagnostic after admin verification, never Stripe's raw error.
    const failed=response=>{
      if(response.status===401||response.status===403)
        return res.status(502).json({issue:response.status===401?'test-key':'test-permissions'})
      return end(502)
    }
    if(sessionId){
      const result=await fetch('https://api.stripe.com/v1/checkout/sessions/'+sessionId+'?expand[]=subscription',{headers,cache:'no-store'})
      if(!result.ok)return failed(result)
      const session=await result.json()
      if(session.livemode!==false||session.id!==sessionId||session.mode!=='subscription'||
        session.client_reference_id!==user.localId||session.metadata?.product!=='ochecrew-test')return end(403)
      const plan=session.metadata.interval
      if(!Object.hasOwn(plans,plan))return end(403)
      const sub=session.subscription
      const item=sub?.items?.data?.[0]
      const verified=session.status==='complete'&&session.payment_status==='paid'&&
        session.currency==='gbp'&&session.amount_total===plans[plan]&&
        sub?.livemode===false&&sub.status==='active'&&sub.items?.data?.length===1&&
        item?.quantity===1&&item.price?.currency==='gbp'&&item.price.unit_amount===plans[plan]&&
        item.price.recurring?.interval===plan&&item.price.recurring.interval_count===1
      return res.status(200).json({verified,interval:plan})
    }
    const back='https://ochecrew.ie/admin.html#stripeTest='
    const body=new URLSearchParams({mode:'subscription',success_url:back+'{CHECKOUT_SESSION_ID}',cancel_url:back+'cancelled',
      client_reference_id:user.localId,'metadata[product]':'ochecrew-test','metadata[interval]':interval,
      'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'gbp',
      'line_items[0][price_data][unit_amount]':String(plans[interval]),
      'line_items[0][price_data][recurring][interval]':interval,
      'line_items[0][price_data][product_data][name]':'OcheCrew Pro (test)'})
    const response=await fetch('https://api.stripe.com/v1/checkout/sessions',{
      method:'POST',headers,body})
    if(!response.ok)return failed(response)
    const session=await response.json()
    if(session.livemode!==false||!session.id?.startsWith('cs_test_')||
      new URL(session.url).origin!=='https://checkout.stripe.com')return end(502)
    return res.status(200).json({url:session.url})
  }catch{return end(502)}
}
