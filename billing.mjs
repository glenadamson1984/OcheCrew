export async function accountBilling(user,action='status',interval){
  const res=await fetch('/api/billing',{method:'POST',headers:{'Content-Type':'application/json',
    Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify({action,interval})})
  if(!res.ok)throw Error(res.status===409?'Refresh your membership or finish your existing checkout before changing plan.':
    'Billing unavailable. Try again later or contact info@ochecrew.com.')
  return res.json()
}

export function renderBilling(box,status,stats,founder,user,current){
  const add=(tag,label)=>{
    const el=document.createElement(tag)
    el.textContent=label
    box.append(el)
    return el
  }
  if(status.active||founder){
    if(status.active){
      box.replaceChildren()
      add('small','OcheCrew Pro · '+(status.interval==='month'?'Monthly':'Annual'))
      add('h2',status.ending?'Active until your paid period ends':'Your subscription is active')
    }
    if(stats.recent.length){
      const rows=stats.recent.map(g=>[g.week,g.won?'Win':'Loss',g.visits,g.average,g.highest,g.checkout||''])
      const csv=['Week,Result,Visits,Average,High,Checkout',...rows.map(row=>row.join(','))].join('\r\n')
      const link=add('a','Download recent weekly stats (CSV)')
      link.download='ochecrew-weekly.csv'
      link.href='data:text/csv;charset=utf-8,'+encodeURIComponent(csv)
    }
  }
  const message=add('p','')
  message.setAttribute('role','status')
  const controls=add('div','')
  controls.className='billing-actions'
  function button(label,action,interval){
    const btn=document.createElement('button')
    btn.type='button'
    btn.textContent=label
    controls.append(btn)
    btn.onclick=async()=>{
      if(!current())return
      for(const el of controls.children)el.disabled=true
      message.textContent='Opening Stripe…'
      try{
        const {url}=await accountBilling(user,action,interval)
        if(!current())return
        if(new URL(url).origin!==(action==='manage'?'https://billing.stripe.com':'https://checkout.stripe.com'))throw Error()
        location.assign(url)
      }catch(error){
        message.textContent=error.message||'Unable to open Stripe. Please try again.'
        for(const el of controls.children)el.disabled=false
      }
    }
  }
  if(status.manage){
    if(!status.active)message.textContent='We couldn’t confirm active Pro access. Check your payment or contact info@ochecrew.com.'
    button('Manage subscription or cancel','manage')
    return
  }
  if(founder||!status.available)return
  if(new URLSearchParams(location.search).get('billing')==='return'){
    message.textContent='Waiting for Stripe confirmation. Refresh the player area in a moment. Please don’t subscribe again.'
    add('a','Check again').href='player.html#membership'
    return
  }
  if(status.pending)message.textContent='You have an unfinished checkout. Resume the same plan or wait up to 50 minutes to switch.'
  add('h3','Optional Pro membership')
  add('p','Weekly play and friendlies are still free. Pro adds a CSV download of your last five confirmed weekly results. County rankings are planned. No tournament entries or prizes.')
  add('p','Modern Software Limited · GBP including applicable tax. Starts today and renews automatically until cancelled. Manage or cancel here through Stripe before renewal.')
  add('a','Privacy and membership terms').href='play.html'
  button('£4.99 monthly','subscribe','month')
  button('£49.99 annually','subscribe','year')
  box.append(controls)
}
