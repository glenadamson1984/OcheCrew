import Stripe from 'stripe'
import {put,list,get} from '@vercel/blob'

export const types={
  'customer.subscription.created':'Subscription created',
  'customer.subscription.updated':'Subscription updated',
  'customer.subscription.deleted':'Subscription ended',
  'invoice.payment_failed':'Payment failed',
  'invoice.paid':'Invoice paid',
  'refund.created':'Refund created',
  'refund.updated':'Refund updated',
  'refund.failed':'Refund failed',
  'charge.dispute.created':'Dispute opened',
  'charge.dispute.updated':'Dispute updated',
  'charge.dispute.closed':'Dispute closed'
}
const ref=value=>typeof value==='string'&&/^[a-z]+_[A-Za-z0-9]{1,100}$/.test(value)?value:null
const month=seconds=>new Date(seconds*1000).toISOString().slice(0,7)
function eventLabel(type,status,renewalRestored){
  if(type==='customer.subscription.updated'){
    if(status==='ending')return 'Cancellation scheduled'
    if(status==='active'&&renewalRestored===true)return 'Scheduled cancellation reversed'
  }
  return types[type]
}
export function eventSummary(event){
  if(event.livemode!==true||event.account||!Object.hasOwn(types,event.type))return null
  const obj=event.data.object
  if(!ref(event.id)||!ref(obj.id)||!Number.isSafeInteger(event.created))throw Error('Invalid event')
  const sub=event.type.startsWith('customer.subscription.')
  if(sub&&!obj.metadata?.ochecrew_uid)return null
  const previous=event.data.previous_attributes
  const renewalRestored=event.type==='customer.subscription.updated'&&obj.status==='active'&&
    obj.cancel_at_period_end===false&&obj.cancel_at===null&&
    (previous?.cancel_at_period_end===true||Number.isSafeInteger(previous?.cancel_at))
  const amount=event.type==='invoice.payment_failed'?obj.amount_remaining:
    event.type==='invoice.paid'?obj.amount_paid:obj.amount
  return {id:event.id,type:event.type,created:event.created,object:obj.id,
    ...(renewalRestored?{renewalRestored:true}:{}),
    customer:ref(obj.customer),amount:Number.isSafeInteger(amount)&&obj.currency==='gbp'?amount:null,
    status:sub&&(obj.cancel_at_period_end||obj.cancel_at)&&obj.status==='active'?'ending':
      /^[a-z_]{1,48}$/.test(obj.status||'')?obj.status:null}
}

export async function saveEvent(row){
  // One immutable Stripe event per path. Retries replace only the same summary.
  await put('pro/'+month(row.created)+'/'+row.id+'.json',JSON.stringify(row),{
    access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'
  })
}
export async function recentEvents(now,storage={list,get}){
  const cutoff=now-30*86400000
  const months=new Set([0,15,30].map(days=>month((now-days*86400000)/1000)))
  const pages=await Promise.all([...months].map(prefix=>storage.list({prefix:'pro/'+prefix+'/',limit:1000})))
  if(pages.some(page=>page.hasMore))throw Error('Event volume')
  const files=pages.flatMap(page=>page.blobs).sort((a,b)=>b.uploadedAt-a.uploadedAt)
  const rows=[]
  let unavailable=0
  for(let i=0;i<Math.min(files.length,50);i+=10){
    const batch=await Promise.allSettled(files.slice(i,Math.min(i+10,50)).map(async file=>{
      const result=await storage.get(file.pathname,{access:'private'})
      if(result?.statusCode!==200)throw Error('Event unavailable')
      const {id,type,created,object,customer,amount,status,renewalRestored}=await new Response(result.stream).json()
      if(!ref(id)||!id.startsWith('evt_')||!ref(object)||typeof type!=='string'||!Object.hasOwn(types,type)||
        !Number.isSafeInteger(created)||file.pathname!=='pro/'+month(created)+'/'+id+'.json')
        throw Error('Invalid event summary')
      return {id,type,created,object,customer:ref(customer),label:eventLabel(type,status,renewalRestored),
        amount:Number.isSafeInteger(amount)?amount:null,
        status:typeof status==='string'&&/^[a-z_]{1,48}$/.test(status)?status:null}
    }))
    for(const result of batch){
      if(result.status==='rejected')unavailable++
      else if(result.value.created*1000>=cutoff)rows.push(result.value)
    }
  }
  return {events:rows.sort((a,b)=>b.created-a.created),limited:files.length>50,unavailable}
}

export async function receive(request,save=saveEvent){
  const end=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})
  if(request.method!=='POST')return end(405)
  const signature=request.headers.get('stripe-signature')
  if(!signature)return end(400)
  const secret=process.env.OCHECREW_STRIPE_WEBHOOK_SECRET
  if(process.env.VERCEL_ENV!=='production'||!secret?.startsWith('whsec_'))return end(503)
  if(Number(request.headers.get('content-length'))>1048576)return end(413)
  let event
  try{
    const raw=await request.text()
    if(raw.length>1048576)return end(413)
    event=Stripe.webhooks.constructEvent(raw,signature,secret,300)
  }catch{return end(400)}
  try{
    const row=eventSummary(event)
    if(row)await save(row)
    return end(204)
  }catch{return end(503)}
}
