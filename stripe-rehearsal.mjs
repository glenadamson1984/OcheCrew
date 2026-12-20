export function setupTestCheckout(user){
  const get=id=>document.getElementById(id)
  const panel=get('stripeTest'),button=get('testCheckout'),retry=get('retryStripe')
  const status=get('checkoutStatus'),plan=get('testPlan')
  const returned=location.hash.startsWith('#stripeTest=')?location.hash.slice('#stripeTest='.length):''
  async function request(check){
    if(button.disabled)return
    button.disabled=plan.disabled=retry.disabled=true
    retry.hidden=!check
    status.textContent=check?'Checking with Stripe…':'Opening test checkout…'
    try{
      const response=await fetch('/api/stripe-test',{method:'POST',headers:{
        Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
        body:JSON.stringify(check?{sessionId:returned}:{interval:plan.value})})
      if(response.status===503){status.textContent='Stripe test mode is not connected. Payments remain disabled.';return}
      if(response.status===502){
        const {issue}=await response.json()
        if(issue==='test-key'){status.textContent='Stripe rejected the sandbox key. Check the test key in Vercel.';return}
        if(issue==='test-permissions'){status.textContent='Stripe denied sandbox access. Check Checkout Sessions write and Subscriptions read permissions.';return}
      }
      if(!response.ok)throw Error()
      const result=await response.json()
      if(check){
        if(result.verified!==true){status.textContent='Stripe has not confirmed an active paid test subscription. Check again shortly.';return}
        plan.value=result.interval
        retry.hidden=true
        status.textContent='Stripe confirmed the '+(result.interval==='month'?'monthly':'annual')+' test subscription. No real payment or player access changes.'
        return
      }
      if(new URL(result.url).origin!=='https://checkout.stripe.com')throw Error()
      location.assign(result.url)
    }catch{
      status.textContent=check?'Could not verify this test subscription. No membership changes made.':'Test checkout unavailable. No membership changes made.'
    }finally{button.disabled=plan.disabled=retry.disabled=false}
  }
  button.onclick=()=>request(false)
  retry.onclick=()=>request(true)
  if(!returned)return
  panel.open=true
  history.replaceState(null,'',location.pathname+'#stripeTest')
  panel.scrollIntoView()
  if(returned==='cancelled'){status.textContent='Test checkout cancelled. No membership changes made.';return}
  if(!/^cs_test_[a-zA-Z0-9]{1,200}$/.test(returned)){status.textContent='Invalid test checkout reference.';return}
  return request(true)
}
