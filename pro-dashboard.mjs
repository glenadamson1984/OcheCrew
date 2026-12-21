const money=pence=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(pence/100)
const when=time=>time?new Intl.DateTimeFormat('en-IE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Dublin'}).format(time):'Date unavailable'
const add=(parent,tag,text='')=>{
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
function stripeLink(parent,path,id){
  const a=add(parent,'a','Check in Stripe ↗')
  a.href='https://dashboard.stripe.com/acct_1Up2FTQEQNsMCUzr/'+path+'/'+encodeURIComponent(id)
  a.target='_blank'
  a.rel='noopener noreferrer'
}
export function overlappingPlans(rows){
  const active=new Map()
  for(const row of rows){
    if(!['renewing','ending'].includes(row.status))continue
    if(!active.has(row.uid))active.set(row.uid,new Map())
    active.get(row.uid).set(row.id,row)
  }
  return [...active.values()].filter(group=>group.size>1).map(group=>[...group.values()])
}
export function invoiceFollowUp(events){
  const failed=new Map(),paid=new Map()
  for(const e of events){
    if(!/^in_[A-Za-z0-9]+$/.test(e.object)||!Number.isSafeInteger(e.created))continue
    const target=e.type==='invoice.payment_failed'?failed:e.type==='invoice.paid'?paid:null
    if(target&&(!target.has(e.object)||target.get(e.object)<e.created))target.set(e.object,e.created)
  }
  return new Map([...failed].map(([id,time])=>[id,paid.get(id)>=time?paid.get(id):null]))
}
export function displayReport(box,{plans,history,connected,now},names){
  box.replaceChildren()
  const namesByCustomer=new Map()
  if(!plans)add(box,'p','Stripe subscriptions unavailable. Refresh to retry.')
  else{
    const groups=[
      ['Upcoming renewals','renewing'],['Ending at period close','ending'],['Cancelled subscriptions','canceled'],
      ['Payment overdue or unpaid','past_due','unpaid'],['Other subscriptions to check','incomplete','paused','trialing','review']]
    const totals=add(box,'div')
    totals.className='proTotals'
    for(const [title,value] of [['Active paying members',plans.active],['Estimated MRR',money(plans.mrr)],
      ['Renewals in 30 days',plans.rows.filter(r=>r.status==='renewing'&&r.end<=now+30*86400000).length],
      ['Due to end',plans.rows.filter(r=>r.status==='ending').length]]){
      const tile=add(totals,'div')
      add(tile,'strong',value)
      add(tile,'span',title)
    }
    add(box,'p','Monthly recurring revenue uses list prices including tax and one twelfth of annual plans. It excludes scheduled cancellations and overdue plans. Fees, discounts and refunds are not deducted.')
    if(plans.review)add(box,'p',plans.review+' unexpected plans excluded. Check Stripe.')
    for(const group of overlappingPlans(plans.rows)){
      const alert=add(box,'article')
      add(alert,'h3','Check overlapping plans · '+(names.get(group[0].uid)||'Former or unknown player'))
      add(alert,'p','This player has '+group.length+' active subscriptions. Review each in Stripe for possible duplicate billing. No plans have been changed.')
      for(const plan of group){
        const line=add(alert,'p',(plan.interval==='month'?'Monthly':'Annual')+
          (plan.status==='ending'?' access ends ':' renews ')+when(plan.end)+' · ')
        stripeLink(line,'subscriptions',plan.id)
      }
    }
    for(const [title,...states] of groups){
      const rows=plans.rows.filter(r=>states.includes(r.status))
      if(states.includes('canceled'))rows.reverse()
      const group=add(box,'details')
      add(group,'summary',title+' ('+rows.length+')')
      for(const r of rows){
        const name=names.get(r.uid)||'Former or unknown player'
        namesByCustomer.set(r.customer,name)
        const row=add(group,'article')
        add(row,'h3',name+' · '+(r.interval==='month'?'Monthly':'Annual'))
        const label={renewing:'Renews',ending:'Access ends',canceled:'Ended'}[r.status]
        add(row,'p',(label||r.status.replaceAll('_',' ')+' · Period end')+' · '+when(r.end))
        stripeLink(row,'subscriptions',r.id)
      }
    }
  }
  add(box,'h3','Recent payment activity')
  if(!connected)return add(box,'p','Webhook setup pending. The subscription report checks Stripe directly.')
  if(!history)return add(box,'p','Payment activity unavailable. Refresh to retry.')
  add(box,'p','Up to 50 latest deliveries from the past 30 days, starting when the webhook was connected. Events can include several updates for one payment.')
  if(history.limited)add(box,'p','Older deliveries may be missing. Check Stripe for the full invoice history.')
  if(history.unavailable)add(box,'p','Incomplete history · '+history.unavailable+' unreadable event'+
    (history.unavailable===1?'':'s')+'. Refresh or check Stripe before following up.')
  const invoices=invoiceFollowUp(history.events)
  if(invoices.size){
    const paid=[...invoices.values()].filter(time=>time!==null).length
    add(box,'p','Invoices with failed attempts · '+invoices.size+' distinct · '+paid+' later marked paid · '+(invoices.size-paid)+' to check in Stripe.')
  }
  if(!history.events.length&&!history.unavailable)add(box,'p','No recent events recorded. Delivery has not been confirmed in this view.')
  for(const [title,prefix] of [['Failed payments','invoice.payment_failed'],['Refunds','refund.'],['Disputes','charge.dispute.'],['Paid invoices','invoice.paid'],['Subscription changes','customer.subscription.']]){
    const rows=history.events.filter(e=>e.type.startsWith(prefix))
    const group=add(box,'details')
    add(group,'summary',title+' ('+rows.length+(rows.length===1?' event)':' events)'))
    for(const e of rows){
      const row=add(group,'article')
      add(row,'h3',e.label+(e.amount===null?'':' · '+money(e.amount)))
      add(row,'p',[namesByCustomer.get(e.customer),when(e.created*1000),e.status?.replaceAll('_',' ')].filter(Boolean).join(' · '))
      if(e.type==='invoice.payment_failed'&&invoices.has(e.object)){
        const paid=invoices.get(e.object)
        add(row,'p',paid===null?'No later payment shown here. Check the invoice before contacting the player.':'Invoice marked paid · '+when(paid*1000))
        stripeLink(row,'invoices',e.object)
      }else stripeLink(row,'events',e.id)
    }
  }
}
export function mountReport(user,members,current){
  const panel=document.getElementById('proReport'),button=document.getElementById('refreshPro')
  const box=document.getElementById('proData'),status=document.getElementById('proStatus')
  const names=new Map(members.map(m=>[m.id,m.data().alias]))
  let request
  function clearReport(){
    request?.abort()
    request=null
    box.replaceChildren()
    status.textContent=''
    button.disabled=false
  }
  panel.hidden=false
  panel.ontoggle=()=>{
    if(!panel.open)clearReport()
    else if(!button.disabled)button.click()
  }
  window.addEventListener('pagehide',()=>{
    panel.open=false
    clearReport()
  })
  button.onclick=async()=>{
    if(!panel.open||button.disabled||!current())return
    const controller=request=new AbortController()
    const valid=()=>request===controller&&panel.open&&current()
    button.disabled=true
    status.textContent='Checking Stripe…'
    box.replaceChildren()
    try{
      const token=await user.getIdToken()
      if(!valid())return
      const response=await fetch('/api/pro-report',{method:'POST',cache:'no-store',signal:controller.signal,
        headers:{Authorization:'Bearer '+token}})
      if(!response.ok)throw Error()
      const data=await response.json()
      if(!valid())return
      displayReport(box,data,names)
      status.textContent='Checked '+when(data.now)+' · Irish time'
    }catch{
      if(valid())status.textContent='Report unavailable. Check your admin account and try again.'
    }finally{
      if(request===controller){
        request=null
        button.disabled=false
      }
    }
  }
}
