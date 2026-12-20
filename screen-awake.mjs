// One explicit request per tap. The browser may release it when the tab hides.
export function screenAwake(panel,api){
  const button=panel.querySelector('button'),status=panel.querySelector('span')
  if(!api?.request)return ()=>{}
  panel.hidden=false
  let closed=false,lock
  function reset(message){
    lock=null
    button.textContent='Keep screen awake'
    button.setAttribute('aria-pressed','false')
    status.textContent=message
  }
  reset('Optional during your call. Uses more battery.')
  button.onclick=async()=>{
    if(closed||button.disabled)return
    button.disabled=true
    try{
      if(lock){
        await lock.release()
        if(!closed)reset('Normal screen timeout restored.')
        return
      }
      const next=await api.request('screen')
      if(closed)return await next.release()
      if(next.released)return reset('Screen may dim. Try again while this tab is visible.')
      lock=next
      next.addEventListener('release',()=>{
        if(!closed&&lock===next)reset('Screen may dim. Tap again to keep it awake.')
      },{once:true})
      button.textContent='Allow screen to dim'
      button.setAttribute('aria-pressed','true')
      status.textContent='Screen stays awake while this tab is visible.'
    }catch{
      if(!closed)status.textContent=lock?'Try again to allow dimming.':'Screen may dim. Check battery saver or keep the screen awake manually.'
    }finally{
      if(!closed)button.disabled=false
    }
  }
  return ()=>{
    closed=true
    panel.hidden=true
    button.onclick=null
    button.disabled=false
    lock?.release().catch(()=>{})
  }
}
