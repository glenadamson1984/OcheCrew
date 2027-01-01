import {recordLine,visitStats,confirmedLeg} from '../score.mjs'
import {resultRecords,seriesRecord,seriesTable} from '../series.mjs'
import {progress} from '../progress.mjs'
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
    if(f.status==='accepted')booked.push({at:f.at.toMillis(),name,done:confirmedLeg(f)})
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

export function playerHistory(uid,fixtures,now){
  const records=fixtures.filter(f=>f.players.includes(uid)).map(f=>({id:f.fixtureId,data:()=>f}))
  const table=seriesTable(records)
  const results=new Set(resultRecords(records,table))
  const games=[...results].map(r=>r.data())
  const summary=games.length?[recordLine(games,uid),seriesRecord(records,uid,table)].filter(Boolean):['No confirmed legs yet.']
  const {latest,previous}=progress(games,uid)
  if(latest.legs===5){
    const form=stats=>stats.wins+' wins · '+stats.average.toFixed(1)+' points per visit'
    summary.push('Last 5 confirmed legs · '+form(latest))
    if(previous)summary.push('Previous 5 · '+form(previous))
  }
  const entries=records.sort((a,b)=>b.data().at.toMillis()-a.data().at.toMillis()).map(record=>{
    const f=record.data(),side=f.players.indexOf(uid),at=f.at.toMillis()
    const round=table.get(record.id)
    let outcome
    if(results.has(record)){
      const stats=visitStats(f.visits,side)
      outcome=(f.left[side]===0?'Won':'Lost')+' · '+stats.average+' points per visit'
      if(round)outcome+=' · Best of '+round.bestOf+', leg '+round.number
    }else if(f.status==='cancelled')outcome='Cancelled'
    else if(f.status==='invited')outcome=side===0?'Invitation sent':'Invitation received'
    else if(f.confirmed?.length===2)outcome='Excluded from record · Check result'
    else outcome=at>now?'Booked':'Result unconfirmed'
    return clock.format(at)+' · '+outcome+' vs '+f.names[1-side]
  })
  return {summary,entries}
}

export function signupReview({list,sort,status,loadDates,loadProfile,loadFixtures,loadActivity,current}){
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
    const summary=add(details,'summary','Player details, first match and history')
    profile.setAttribute('aria-expanded','false')
    profile.onclick=()=>{
      details.open=!details.open
      if(details.open)summary.focus()
    }
    add(details,'p','Times in Ireland · Welcome email delivery is not recorded.')
    add(details,'p','Firebase user ID · '+id).style.overflowWrap='anywhere'
    const body=add(details,'div','')
    body.setAttribute('role','status')
    const refresh=add(details,'button','Refresh details')
    refresh.type='button'
    refresh.onclick=async()=>{
      refresh.disabled=true
      body.textContent='Checking profile and fixtures…'
      const activity=loadActivity?.(id).catch(()=>null)
      const [joined,profile,fixtures]=await Promise.allSettled([registrations(),loadProfile(id),loadFixtures(id)])
      if(!current())return
      body.replaceChildren()
      if(joined.status==='rejected')add(body,'p','Registration date unavailable.')
      for(const line of profileLines(profile.value))add(body,'p',line)
      const lines=fixtures.status==='fulfilled'?bookingLines(id,fixtures.value,Date.now()):['Fixtures unavailable. Try again.']
      for(const line of lines)add(body,'p',line)
      if(fixtures.status==='fulfilled'){
        const {summary,entries}=playerHistory(id,fixtures.value,Date.now())
        add(body,'h4','League and friendly history')
        for(const line of summary)add(body,'p',line)
        if(entries.length){
          const log=add(body,'details','')
          add(log,'summary','Fixture history ('+entries.length+')')
          add(log,'p','Newest first by fixture time in Ireland. Only confirmed results count towards the record.')
          const items=add(log,'ol','')
          for(const entry of entries)add(items,'li',entry)
        }else add(body,'p','No fixtures on record.')
      }
      if(activity){
        add(body,'h4','Virtual activity')
        const panel=add(body,'div','Checking activity…')
        activity.then(lines=>{
          if(!current()||!panel.isConnected)return
          panel.replaceChildren()
          if(!lines)add(panel,'p','Virtual activity unavailable. Refresh to retry.')
          else{
            add(panel,'p',lines.length?'Last reported completion by mode · Ireland':'No signed-in completions recorded yet.')
            for(const line of lines)add(panel,'p',line)
            add(panel,'small','Website only. Earlier, guest and offline play may be missing.')
          }
        })
      }
      refresh.disabled=false
    }
    details.ontoggle=()=>{
      profile.setAttribute('aria-expanded',String(details.open))
      if(details.open&&!refresh.disabled)refresh.click()
    }
  }
}
