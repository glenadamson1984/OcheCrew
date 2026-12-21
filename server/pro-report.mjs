const rates={
  price_1Up2akQEQNsMCUzr0Lk7SVct:['month',499],
  price_1Up2cTQEQNsMCUzr9oSM623y:['year',4999]
}
export function report(subscriptions,now){
  const rows=[],active=new Set(),seen=new Set()
  let monthly=0,annual=0,review=0
  for(const s of subscriptions){
    const uid=s.metadata?.ochecrew_uid
    if(!uid||s.livemode!==true||seen.has(s.id)||s.status==='incomplete_expired')continue
    seen.add(s.id)
    const item=s.items?.data?.[0],price=item?.price,rate=rates[price?.id]
    if(!Array.isArray(rate)||s.items.data.length!==1||item.quantity!==1||
       price.product!=='prod_Vqk4PbR5zMqKwT'||price.currency!=='gbp'||price.unit_amount!==rate[1]||
       price.recurring?.interval!==rate[0]||price.recurring.interval_count!==1){review++;continue}
    const ending=!!(s.cancel_at_period_end||s.cancel_at)
    const end=(s.status==='canceled'?s.ended_at||s.canceled_at:s.cancel_at||item.current_period_end)*1000
    const status=s.status==='active'?(end<=now||!Number.isFinite(end)?'review':ending?'ending':'renewing'):s.status
    if(['ending','renewing'].includes(status))active.add(uid)
    if(status==='renewing'){
      if(rate[0]==='month')monthly+=rate[1]
      else annual+=rate[1]
    }
    rows.push({uid,id:s.id,customer:s.customer,interval:rate[0],status,end:end||null})
  }
  return {rows:rows.sort((a,b)=>a.end-b.end),active:active.size,mrr:Math.round(monthly+annual/12),review}
}

export async function subscriptions(key){
  const rows=[]
  for(let page=0;page<20;page++){
    const query=new URLSearchParams({status:'all',limit:'100'})
    if(rows.length)query.set('starting_after',rows.at(-1).id)
    const r=await fetch('https://api.stripe.com/v1/subscriptions?'+query,{
      headers:{Authorization:'Bearer '+key,'Stripe-Version':'2025-06-30.basil'},
      cache:'no-store',signal:AbortSignal.timeout(7000)})
    if(!r.ok)throw Error('Subscriptions unavailable')
    const data=await r.json()
    rows.push(...data.data)
    if(!data.has_more)return rows
  }
  throw Error('Report too large')
}
