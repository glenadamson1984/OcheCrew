import {plans} from '../membership.mjs'

// Admin rehearsal only. Never accept a client-supplied amount, user ID or URL.
export default async function checkout(req,res){
  res.setHeader('Cache-Control','no-store')
  const end=code=>res.status(code).end()
  if(req.method!=='POST')return end(405)
  const key=process.env.OCHECREW_STRIPE_TEST_KEY
  if(!/^sk_test_[a-zA-Z0-9]+$/.test(key||''))return end(503)
  const interval=req.body?.interval
  if(typeof interval!=='string'||!Object.hasOwn(plans,interval))return end(400)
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
    const back='https://ochecrew.ie/admin.html#stripeTest'
    const body=new URLSearchParams({mode:'subscription',success_url:back,cancel_url:back,
      'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'gbp',
      'line_items[0][price_data][unit_amount]':String(plans[interval]),
      'line_items[0][price_data][recurring][interval]':interval,
      'line_items[0][price_data][product_data][name]':'OcheCrew Pro (test)'})
    const response=await fetch('https://api.stripe.com/v1/checkout/sessions',{
      method:'POST',headers:{Authorization:'Bearer '+key},body})
    if(!response.ok)return end(502)
    const session=await response.json()
    if(session.livemode!==false||!session.id?.startsWith('cs_test_')||
      new URL(session.url).origin!=='https://checkout.stripe.com')return end(502)
    return res.status(200).json({url:session.url})
  }catch{return end(502)}
}
