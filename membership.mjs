export const founderLimit=30
export const freeWeeks=10
export const plans=Object.freeze({month:499,year:4999})
// Payments and access restrictions remain off throughout the pilot.
export const pilot=true
// The paid plan is a preview. Live enforcement requires a trusted billing backend.
export function planAccess({pro,remaining},playedThisWeek=false){
  return {weekly:!playedThisWeek&&(pro||remaining>0),friendly:pro,statistics:pro,
    rankings:pro,tournaments:false,history:true,welcome:true}
}
export function sixMonths(start){
  const date=new Date(start),day=date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth()+6,1)
  const last=new Date(date)
  last.setUTCMonth(last.getUTCMonth()+1,0)
  date.setUTCDate(Math.min(day,last.getUTCDate()))
  return date.getTime()
}
export function membership(stats,grant,now){
  const reserved=grant?.started?.toMillis?.()
  const founder=Number.isFinite(reserved)&&/^(?:[1-9]|[12][0-9]|30)$/.test(grant.place)
  const start=founder&&Number.isFinite(stats.firstStart)?Math.max(reserved,stats.firstStart):null
  const end=start===null?null:sixMonths(start)
  const pro=founder&&(end===null||now<end)
  const used=Math.min(freeWeeks,stats.weeks)
  return {founder,pro,start,end,used,remaining:freeWeeks-used}
}
export function nextPlace(grants){
  const taken=new Set(grants.map(g=>g.place))
  for(let i=1;i<=founderLimit;i++)if(!taken.has(String(i)))return String(i)
  return null
}
// Firebase's web snapshots omit createTime. Use the same admin-only list permission
// to read document creation dates without adding editable dates to player profiles.
export async function registrationOrder(token,selected){
  const url=new URL('https://firestore.googleapis.com/v1/projects/ochecrew/databases/(default)/documents/members')
  url.searchParams.set('pageSize','100')
  const dates=new Map()
  do{
    const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'})
    if(!response.ok)throw Error('Registration dates unavailable')
    const page=await response.json()
    for(const doc of page.documents||[]){
      const id=doc.name.split('/').at(-1)
      if(selected.has(id)&&Number.isFinite(Date.parse(doc.createTime)))dates.set(id,Date.parse(doc.createTime))
    }
    if(!page.nextPageToken)break
    url.searchParams.set('pageToken',page.nextPageToken)
  }while(dates.size<selected.size)
  if(dates.size!==selected.size)throw Error('Roster changed')
  return dates
}
export async function reservePlace(tx,member,slot,uid,place,stamp){
  const grant=await tx.get(member)
  if(grant.exists())throw Error('Already reserved')
  if((await tx.get(slot)).exists())throw Error('Place taken')
  tx.set(member,{place,started:stamp})
  tx.set(slot,{uid})
}
export function founderSnapshot(doc){
  if(doc.metadata?.fromCache||doc.metadata?.hasPendingWrites)return undefined
  return doc.exists()?doc.data():null
}
export function showMembership(box,stats,grant,now,available=false){
  box.replaceChildren()
  const add=(tag,text)=>{
    const el=document.createElement(tag)
    el.textContent=text
    box.append(el)
    return el
  }
  if(!stats||grant===undefined){
    if(stats)add('p','Founding status unavailable. Choose Refresh player area to check again.')
    add('a','Free pilot · Membership options ↗').href='membership.html'
    return
  }
  const state=membership(stats,grant,now)
  const date=t=>new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',dateStyle:'long'}).format(t)
  add('small',state.pro?'Founding member · Pro':'Free pilot')
  if(state.pro){
    add('h2',state.end===null?'Your six months are reserved':'Pro until '+date(state.end))
    add('p',state.end===null?'Your six months start with your first confirmed weekly match. Waiting for an opponent costs you no time.':'Your complimentary membership ends automatically. No payment is due.')
  }else{
    add('h2',state.used+' of '+freeWeeks+' weekly matches')
    const bar=add('progress','')
    bar.max=freeWeeks
    bar.value=state.used
    bar.setAttribute('aria-label','Confirmed weekly matches towards the free allowance')
    add('p',state.remaining?'One match per week counts when both players confirm. Welcome legs and friendlies stay separate.':'You’ve reached the planned free allowance. Keep playing while the pilot is free.')
  }
  add('p','Friendlies and personal stats are open to everyone during the pilot.')
  const preview=planAccess(state)
  add('p',preview.rankings?'Pro includes county rankings when published.':'County rankings · Planned Pro feature. Rankings haven’t opened yet.')
  if(state.pro)add('a','Compare Free and Pro ↗').href='membership.html'
  else{
    if(!available)add('p','Pro checkout isn’t available right now. You can keep playing for free.')
    add('a','View Pro details ↗').href='membership.html#pro'
  }
}
