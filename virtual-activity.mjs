// No scores, opponent names, saved games, device IDs or page views.
export const activities=Object.freeze({
  quick:'Quick Match completed',career:'Career match completed',cup:'Tournament match completed',
  league:'Virtual League match completed',practice501:'501 practice completed',
  drill:'Guided practice completed',checkout:'Checkout practice completed',
  training:'Guided career training completed',reported:'Career training self-reported'
})
export function activityLines(data){
  const dates=Object.keys(activities).filter(key=>/^\d{4}-\d\d-\d\d$/.test(data?.[key]))
  const day=new Intl.DateTimeFormat('en-IE',{dateStyle:'medium',timeZone:'UTC'})
  return dates.sort((a,b)=>data[b].localeCompare(data[a])).map(key=>activities[key]+' · '+day.format(new Date(data[key])))
}
export async function loadActivity(user,uid){
  const response=await fetch('/api/virtual-activity',{method:'POST',cache:'no-store',
    headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
    body:JSON.stringify({action:'read',uid}),signal:AbortSignal.timeout(6000)})
  if(!response.ok)throw Error('Activity unavailable')
  return activityLines(await response.json())
}
export function activityReporter(watch){
  let owner,changed=false
  watch(user=>{
    if(owner!==undefined&&owner!==user)changed=true
    owner=user
  })
  const recorded=new Map()
  return async kind=>{
    const user=owner
    if(!user?.emailVerified||changed||!Object.hasOwn(activities,kind))return
    const today=new Date().toLocaleDateString('en-IE',{timeZone:'Europe/Dublin'})
    if(recorded.get(kind)===today)return
    try{
      const token=await user.getIdToken()
      if(changed||owner!==user)return
      const response=await fetch('/api/virtual-activity',{method:'POST',keepalive:true,
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({action:'record',kind}),signal:AbortSignal.timeout(8000)})
      if(response.ok)recorded.set(kind,today)
    }catch{} // Never block play, retry later or associate offline events with another user.
  }
}
