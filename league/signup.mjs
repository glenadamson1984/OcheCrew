import {times} from '../availability.mjs'

const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',dateStyle:'medium',timeStyle:'short'})

export function profileLines(profile){
  if(!profile)return ['Player profile unavailable.']
  const lines=[profile.level+' · Age '+profile.ageBand]
  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
  if(!/^[01]{168}$/.test(profile.hours))return [...lines,'Playing hours unavailable.']
  const hour=n=>String(n).padStart(2,'0')+':00'
  for(const [i,day] of days.entries()){
    const slots=profile.hours.slice(i*24,i*24+24)
    const ranges=Array.from(slots.matchAll(/1+/g),m=>hour(m.index)+'–'+hour(m.index+m[0].length))
    if(ranges.length)lines.push(day+' · '+ranges.join(', '))
  }
  if(lines.length===1)lines.push('No playing hours selected.')
  return lines
}

export function bookingLines(uid,fixtures,now){
  const booked=[],offers=[]
  for(const f of fixtures){
    const side=f.players.indexOf(uid)
    if(side<0)continue
    const name=f.names[1-side]
    if(f.status==='accepted')booked.push({at:f.at.toMillis(),name,done:f.confirmed?.length===2})
    if(f.status==='invited')for(const at of times(f,now))offers.push({at,name})
  }
  const byDate=(a,b)=>a.at-b.at
  booked.sort(byDate)
  const first=booked[0],next=booked.find(b=>!b.done&&b.at>now)
  const offer=offers.sort(byDate)[0]
  const describe=b=>clock.format(b.at)+' vs '+b.name
  const lines=[first?'First accepted fixture · '+describe(first)+(first.done?' · Result confirmed':''):'No accepted fixture on record.']
  if(next!==first)lines.push(next?'Next booking · '+describe(next):'No upcoming accepted booking.')
  if(offer)lines.push('Earliest pending invitation · '+describe(offer)+' · Not booked')
  return lines
}

export function signupReview({list,sort,status,loadDates,loadProfile,loadFixtures,current}){
  const cards=new Map()
  let dates
  async function registrations(){
    if(!dates)dates=loadDates().then(joined=>{
      if(current())for(const [id,{date}] of cards)date.textContent='Registered · '+clock.format(joined.get(id))+' · Ireland'
      return joined
    }).catch(error=>{dates=null;throw error})
    return dates
  }
  sort.onclick=async()=>{
    sort.disabled=true
    status.textContent='Checking registration dates…'
    try{
      const joined=await registrations()
      if(!current())return
      const ordered=[...cards.keys()].sort((a,b)=>joined.get(b)-joined.get(a))
      for(const id of ordered)list.append(cards.get(id).card)
      status.textContent='Newest registrations first. Your search and filters still apply.'
    }catch{status.textContent='Dates unavailable. Refresh the dashboard and try again.'}
    finally{sort.disabled=false}
  }
  return (card,id,add,profile)=>{
    const date=add(card,'p','')
    cards.set(id,{card,date})
    const details=add(card,'details','')
    const summary=add(details,'summary','Player details and first match')
    profile.setAttribute('aria-expanded','false')
    profile.onclick=()=>{
      details.open=!details.open
      if(details.open)summary.focus()
    }
    add(details,'p','Times in Ireland · Welcome email delivery is not recorded.')
    const body=add(details,'div','')
    body.setAttribute('role','status')
    const refresh=add(details,'button','Refresh details')
    refresh.type='button'
    refresh.onclick=async()=>{
      refresh.disabled=true
      body.textContent='Checking profile and fixtures…'
      const [joined,profile,fixtures]=await Promise.allSettled([registrations(),loadProfile(id),loadFixtures(id)])
      if(!current())return
      body.replaceChildren()
      if(joined.status==='rejected')add(body,'p','Registration date unavailable.')
      for(const line of profileLines(profile.value))add(body,'p',line)
      const lines=fixtures.status==='fulfilled'?bookingLines(id,fixtures.value,Date.now()):['Fixtures unavailable. Try again.']
      for(const line of lines)add(body,'p',line)
      refresh.disabled=false
    }
    details.ontoggle=()=>{
      profile.setAttribute('aria-expanded',String(details.open))
      if(details.open&&!refresh.disabled)refresh.click()
    }
  }
}
