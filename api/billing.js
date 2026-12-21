import {plans} from '../membership.mjs'

const prices={month:'price_1Up2akQEQNsMCUzr0Lk7SVct',year:'price_1Up2cTQEQNsMCUzr9oSM623y'}
const back='https://ochecrew.ie/player.html'
const docs='https://firestore.googleapis.com/v1/projects/ochecrew/databases/(default)/documents/'
const lookup='https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY'

function validPrice(price,interval){
  return price?.livemode===true&&price.id===prices[interval]&&price.product==='prod_Vqk4PbR5zMqKwT'&&
    price.currency==='gbp'&&price.unit_amount===plans[interval]&&price.tax_behavior==='inclusive'&&
    price.recurring?.interval===interval&&price.recurring.interval_count===1
}

// Never advertise a plan until Stripe confirms the live catalogue and cancellation policy.
let checkedUntil=0
async function ready(stripe){
  if(Date.now()<checkedUntil)return true
  const [monthly,annual,portals]=await Promise.all([
    stripe('prices/'+prices.month),stripe('prices/'+prices.year),
    stripe('billing_portal/configurations?active=true&is_default=true')
  ])
  const portal=portals.data.find(p=>p.is_default&&p.active&&p.livemode)
  const cancel=portal?.features?.subscription_cancel
  if(!monthly.active||!annual.active||!validPrice(monthly,'month')||!validPrice(annual,'year')||
    !cancel?.enabled||cancel.mode!=='at_period_end')return false
  checkedUntil=Date.now()+60000
  return true
}
export default async function billing(req,res){
  res.setHeader('Cache-Control','private, no-store')
  const reply=(data,code=200)=>res.status(code).json(data)
  const fail=code=>reply({available:false},code)
  const key=process.env.OCHECREW_STRIPE_LIVE_KEY
  const configured=/^rk_live_[a-zA-Z0-9]+$/.test(key||'')&&process.env.VERCEL_ENV==='production'
  const enabled=configured&&process.env.OCHECREW_BILLING_ENABLED==='true'
  const request=(url,options)=>fetch(url,{...options,cache:'no-store',signal:AbortSignal.timeout(6500)})
  if(req.method==='GET'){
    res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=30')
    try{return reply({available:enabled&&await ready(stripe)})}catch{return fail(503)}
  }
  if(req.method!=='POST')return fail(405)
  const {action,interval}=req.body||{}
  if(!['status','subscribe','manage'].includes(action)||
    (action==='subscribe'&&(typeof interval!=='string'||!Object.hasOwn(prices,interval))))return fail(400)
  if(!configured)return action==='status'&&!key?reply({available:false}):fail(503)
  if(!enabled&&action==='subscribe')return fail(503)
  const authorization=req.headers.authorization||''
  if(!/^Bearer [\w.-]+$/.test(authorization))return fail(401)
  async function stripe(path,form,idempotency){
    const headers={Authorization:'Bearer '+key,'Stripe-Version':'2025-06-30.basil'}
    if(idempotency)headers['Idempotency-Key']=idempotency
    const response=await request('https://api.stripe.com/v1/'+path,{
      headers,...(form?{method:'POST',body:new URLSearchParams(form)}:{})})
    if(!response.ok)throw Error('Billing unavailable')
    const data=await response.json()
    if(data.has_more)throw Error('Review required')
    return data
  }
  try{
    const auth=await request(lookup,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({idToken:authorization.slice(7)})})
    if(!auth.ok)return fail(401)
    const user=(await auth.json()).users?.[0], uid=user?.localId
    if(!user?.emailVerified||!user.email||user.disabled||!/^[-\w]{1,128}$/.test(uid||''))return fail(403)
    const available=enabled&&action!=='manage'&&await ready(stripe).catch(()=>false)
    if(!available&&action==='subscribe')return fail(503)
    const doc=path=>request(docs+path+'/'+uid,{headers:{authorization}})
    // Search by immutable identity. Also list by email for recent writes before search indexing.
    const [search,list]=await Promise.all([
      stripe('customers/search?query='+encodeURIComponent("metadata['ochecrew_uid']:'"+uid+"'")),
      stripe('customers?limit=100&email='+encodeURIComponent(user.email))])
    const matches=new Set([...search.data,...list.data].filter(c=>c.livemode===true&&
      c.metadata?.ochecrew_uid===uid).map(c=>c.id))
    if(matches.size>1)return fail(409)
    let [customer]=matches
    if(action==='subscribe'){
      const [member,founder]=await Promise.all([doc('members'),doc('founders')])
      if(!member.ok||founder.status!==404)return fail(403)
      if(!customer){
        const created=await stripe('customers',{email:user.email,'metadata[ochecrew_uid]':uid},'oche-customer-'+uid)
        if(created.livemode!==true||created.metadata?.ochecrew_uid!==uid)return fail(502)
        customer=created.id
      }
    }
    if(!customer)return action==='status'?reply({available}):fail(403)
    if(!/^cus_[a-zA-Z0-9]+$/.test(customer))return fail(502)
    if(action==='manage'){
      const portal=await stripe('billing_portal/sessions',{customer,return_url:back+'#membership'})
      if(portal.customer!==customer||portal.livemode!==true||new URL(portal.url).origin!=='https://billing.stripe.com')return fail(502)
      return reply({url:portal.url})
    }
    // Read open sessions before subscriptions to catch checkouts completing during this request.
    const open=(await stripe('checkout/sessions?status=open&customer='+customer)).data
    const subscriptions=(await stripe('subscriptions?status=all&limit=100&customer='+customer)).data
    const current=subscriptions.filter(s=>!['canceled','incomplete_expired'].includes(s.status))
    if(current.length){
      if(action!=='status'||current.length!==1)return fail(409)
      const [sub]=current,item=sub.items?.data?.[0],plan=item?.price?.recurring?.interval
      const active=sub.status==='active'&&sub.livemode===true&&sub.customer===customer&&
        sub.metadata?.ochecrew_uid===uid&&sub.items.data.length===1&&item?.quantity===1&&
        Object.hasOwn(prices,plan)&&validPrice(item.price,plan)&&item.current_period_end>Date.now()/1000
      return reply({available,manage:true,active,interval:active?plan:null,ending:!!(sub.cancel_at_period_end||sub.cancel_at)})
    }
    if(action==='status')return reply({available,pending:open.length>0})
    const price=await stripe('prices/'+prices[interval])
    if(!price.active||!validPrice(price,interval))return fail(502)
    if(open.length>1)return fail(409)
    // Both intervals share a key so concurrent clicks cannot start two subscriptions.
    const bucket=Math.floor(Date.now()/600000)
    const session=open[0]||await stripe('checkout/sessions',{
      mode:'subscription',customer,client_reference_id:uid,'subscription_data[metadata][ochecrew_uid]':uid,
      'metadata[interval]':interval,'line_items[0][price]':price.id,'line_items[0][quantity]':'1',
      'payment_method_types[0]':'card',success_url:back+'?billing=return#membership',
      cancel_url:back+'?billing=cancel#membership',expires_at:String((bucket+5)*600)
    },'oche-checkout-'+uid+'-'+bucket)
    if(session.metadata?.interval!==interval)return fail(409)
    if(session.livemode!==true||session.mode!=='subscription'||session.status!=='open'||
      session.customer!==customer||session.client_reference_id!==uid||session.currency!=='gbp'||
      session.amount_total!==plans[interval]||new URL(session.url).origin!=='https://checkout.stripe.com')return fail(502)
    return reply({url:session.url})
  }catch{return fail(502)}
}
