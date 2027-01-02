import {replayLeg,invalidConfirmations} from './score.mjs'

export function quickStart(now){
  return Math.ceil((now+3*60000)/60000)*60000
}
// A reminder to ask for help, never evidence of presence or absence.
export function reviewAfter(m){
  if(!m.weeklyId||m.status!=='accepted'||m.visits.length||m.confirmed?.length!==0)return null
  return m.at.toMillis()+15*60000
}
export function overlaps(reserved,at){
  for(const start of reserved)if(Math.abs(start-at)<3600000)return true
  return false
}

const startLabel=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'})
export const fixtureClock={format(at){
  const label=startLabel.format(at)
  return label.replace(/\b00:00\b/,'00:00 (midnight)').replace(/\b12:00\b/,'12:00 (noon)')
}}
export function closedOffer(m,now){
  return !!m.weeklyId&&!!m.weekOf&&m.status==='invited'&&now>=weekBounds(m.weekOf)[1]
}
// New offers use whole hours with a minute of lead time. Existing offers can
// still be accepted until their start, even after the last new slot disappears.
export function lastWeeklyOffer(weekOf){
  return weekBounds(weekOf)[1]-3600000-60000
}
export function noWeeklySlotsLeft(m,now){
  return !!m.weeklyId&&now>lastWeeklyOffer(m.weekOf)
}
export function missedStart(m,now){
  return !!m.weeklyId&&!!m.weekOf&&m.status==='accepted'&&!m.visits?.length&&
    m.confirmed?.length===0&&now>=weekBounds(m.weekOf)[1]
}
// Undoing the only visit after midnight would archive a started match as unplayed.
export function protectsOpeningVisit(m,now){
  return m.visits?.length===1&&missedStart({...m,visits:[]},now)
}
// Booking evidence for the private report lookup. Never infer attendance from scores.
export function bookingReview(m,now,format){
  const lines=[]
  const player=i=>m.names[i]+' (P'+(i+1)+')'
  const offered=t=>format(t.toMillis())+(t.toMillis()<=now?' · passed':'')
  if(m.status==='invited'){
    lines.push(closedOffer(m,now)?'Week closed · No time agreed. No forfeit applies.':
      times(m,now).length?'Waiting for '+player(1)+' to choose a time.':'All offers have passed. No time agreed.')
    for(const t of [m.at,...(m.alternatives||[])])lines.push('Offered by '+player(0)+' · '+offered(t))
    return lines
  }
  for(const t of m.prior||[])lines.push('Previously booked · '+format(t.toMillis()))
  if(m.status!=='accepted')return [...lines,'Fixture time · '+format(m.at.toMillis())]
  lines.push('Booked · '+format(m.at.toMillis()))
  if(m.move&&!m.visits.length){
    const by=m.players.indexOf(m.move.by)
    lines.push('Unconfirmed alternatives'+(by<0?'':' from '+player(by))+'. The agreed booking has not changed.')
    for(const t of m.move.options)lines.push(offered(t))
  }
  const reviewAt=reviewAfter(m)
  if(protectsOpeningVisit(m,now))lines.push('One visit remains after the weekly deadline. Removing it would close scoring. Check the opening score with both players before resolving a dispute.')
  if(missedStart(m,now))lines.push('Week closed · No visits recorded. Check with both players before deciding what happened. No automatic forfeit applies.')
  else if(reviewAt!==null&&now>=reviewAt)lines.push('No visits recorded after 15 minutes. Check both accounts of what happened, including connection problems. This does not establish a no-show.')
  return lines
}
export function fixtureSummary(matches,uid,now){
  return fixtureActions(matches,uid,now).map(item=>item.text)
}
export function fixtureActions(matches,uid,now){
  const mine=matches.filter(m=>m.players.includes(uid))
  const received=mine.filter(m=>m.status==='invited'&&m.players[1]===uid&&!closedOffer(m,now)&&times(m,now).length)
  const accepted=[]
  const badVisits=new Map(),badConfirmations=new Map()
  for(const m of mine){
    if(m.status!=='accepted')continue
    // Two entries alone cannot close a match. Keep legacy summaries without
    // visit history readable, but check scored legs before hiding them.
    if(Array.isArray(m.visits)&&replayLeg(m).error){badVisits.set(m.fixtureId,m);continue}
    if(!Array.isArray(m.confirmed)||Array.isArray(m.visits)&&invalidConfirmations(m)){
      badConfirmations.set(m.fixtureId,m)
      continue
    }
    if(m.confirmed.length<2&&!missedStart(m,now))accepted.push(m)
  }
  const results=accepted.filter(m=>m.left.includes(0)&&!m.confirmed.includes(uid))
  const open=accepted.filter(m=>!m.left.includes(0)&&m.at.toMillis()<=now)
  const next=accepted.filter(m=>m.at.toMillis()>now).sort((a,b)=>a.at.toMillis()-b.at.toMillis())[0]
  const lines=[]
  function add(text,group=[]){
    const m=group.length===1?group[0]:null
    const id=m?.fixtureId
    const exact=typeof id==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(id)&&
      (m.weeklyId?id==='wk_'+m.weeklyId:!id.startsWith('wk_'))
    lines.push({text,href:exact?'matches.html#fixture='+id:'matches.html#active'})
  }
  // A disputed result can already be in history. Link each affected fixture
  // separately so another active game cannot be mistaken for the one to review.
  function issues(group,message){
    for(const m of group.values()){
      const opponent=m.names?.[1-m.players.indexOf(uid)]
      const at=m.at?.toMillis?.()
      const detail=m.fixtureId&&opponent&&Number.isFinite(at)?' · '+opponent+' · '+startLabel.format(at):''
      add(message+detail,[m])
    }
  }
  issues(badVisits,'Scoring paused. Check the recorded visits in My fixtures.')
  issues(badConfirmations,'Check result confirmations in My fixtures and ask an admin to review them.')
  const requests=accepted.filter(m=>!m.visits?.length&&m.move?.by===m.players[1-m.players.indexOf(uid)]&&moveTimes(m,now).length)
  if(requests.length)add(requests.length===1?'One rearrangement request needs a reply.':requests.length+' rearrangement requests need a reply.',requests)
  if(open.length)add(open.length===1?'Scoring is open for one match.':'Scoring is open for '+open.length+' matches.',open)
  if(results.length)add(results.length===1?'One result needs your confirmation.':results.length+' results need your confirmation.',results)
  if(received.length)add(received.length===1?'One invitation needs a reply.':received.length+' invitations need a reply.',received)
  if(next)add('Next match against '+next.names[1-next.players.indexOf(uid)]+' · '+startLabel.format(next.at.toMillis()),[next])
  return lines
}

const irishDate=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',dateStyle:'short'})
const dateKey=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Dublin'})
export function weekBounds(monday){
  const base=Date.parse(monday+'T00:00:00Z')
  if(new Date(base).getUTCDay()!==1||new Date(base).toISOString().slice(0,10)!==monday)
    throw Error('Expected an Irish Monday.')
  const midnight=utc=>dateKey.format(utc-3600000)===dateKey.format(utc)?utc-3600000:utc
  return [midnight(base),midnight(base+7*86400000)]
}
export function inWeek(monday,at){
  const [start,end]=weekBounds(monday)
  return at>=start&&at<end
}
export function pairingPrompts(pairs,uid,hours,matches,now,highlightedFixture){
  return pairingCards(pairs,uid,hours,matches,now,highlightedFixture).map(card=>card.text)
}
export function pairingLink(id){
  return typeof id==='string'&&/^[a-zA-Z0-9_-]{1,45}$/.test(id)?'matches.html#pair='+id:null
}
export function pairingCards(pairs,uid,hours,matches,now,highlightedFixture){
  const today=Date.parse(dateKey.format(now))
  return pairs.filter(pair=>pair.players.includes(uid)&&Date.parse(pair.weekOf)+7*86400000>today)
    .sort((a,b)=>a.weekOf.localeCompare(b.weekOf)).map(pair=>{
    const booking=weeklyBooking(pair,uid,matches,-Infinity)
    const id='wk_'+pair.id
    const href=booking?.fixtureId===id&&/^[a-zA-Z0-9_-]{1,48}$/.test(id)?'matches.html#fixture='+id:null
      const pairHref=booking?null:pairingLink(pair.id)
      return {href,pairHref,text:pairingText(pair,booking,uid,hours,matches,now,highlightedFixture)}
  })
}
function pairingText(pair,booking,uid,hours,matches,now,highlightedFixture){
    const opponent=pair.names[1-pair.players.indexOf(uid)]
    // The published group stays fixed even when a player edits their experience.
    const label=(pair.group?pair.group+' · ':'')+'Week of '+pair.weekOf+' · '+opponent+' · '
    const deadline=lastWeeklyOffer(pair.weekOf)
    const reminder=now<=deadline&&deadline-now<=86400000?
      ' · Send new offers by '+startLabel.format(deadline):''
    // An expired invitation still occupies the weekly fixture until closed
    // or countered. Don't suggest a second booking that cannot be submitted.
    if(booking){
      if(booking.status==='invited'){
        const {options:offers,clashes}=invitationOptions(booking,uid,matches,now)
        if(!offers.length&&clashes)return label+'All offered times clash · '+
          (now>deadline?'Review the booking with an admin':'Suggest another time')+reminder
        if(offers.length){
          const first=Math.min(...offers),last=Math.max(...offers)
          const reply=booking.players[1]===uid&&last-now<=86400000?
            ' · '+(last===first?'Accept before this time':'Last option expires at '+startLabel.format(last)):''
          return label+(clashes?'Earliest free offer ':'Earliest offer ')+startLabel.format(first)+' · '+weeklyAction(booking,uid,now)+reply
        }
        if(now>deadline)return label+'Invitation expired · No new start times remain this week'
        return label+(booking.players[1]===uid?'Invitation expired · Suggest another time':
          'Invitation expired · Withdraw it before offering a new time')+reminder
      }
      const time=booking.status==='accepted'?startLabel.format(booking.at.toMillis())+' · ':''
      const reviewAt=booking.visits?.length===0?reviewAfter(booking):null
      const review=reviewAt!==null&&now>=reviewAt&&highlightedFixture!=='wk_'+pair.id?
        ' · No score yet? You can still play or request an admin review. No automatic forfeit applies.':''
      if(booking.status==='accepted'&&booking.visits?.length===0&&booking.confirmed?.length===0&&
        booking.players.includes(booking.move?.by)&&Array.isArray(booking.move.options)){
        const {options:proposed,clashes}=invitationOptions(booking,uid,matches,now)
        if(clashes&&!proposed.length)return label+'Still booked for '+time+'All proposed changes clash · Review times'+review
        if(proposed.length)return label+'Still booked for '+time+(clashes?'Earliest free change ':'Earliest proposed change ')+
          startLabel.format(Math.min(...proposed))+' · '+(booking.move.by===uid?'Waiting for a reply':'Review new times')+review
      }
      return label+time+weeklyAction(booking,uid,now)+review
    }
    if(now>deadline)return label+'No new start times remain this week'
    const [first]=weeklySlots(pair,hours,matches,now,uid)
    return label+(first?'Suggested '+startLabel.format(first):'Choose a time together')+reminder
}
export function weeklySlots(pair,hours,matches,now,uid){
  const reserved=matches.flatMap(m=>reservedTimes(m,now,uid))
  const slots=new Set()
  for(const item of [pair.at,...(pair.alternatives||[])]){
    const at=item?.toMillis?.()
    if(!Number.isFinite(at)||at<now+60000||at%3600000!==0||repeatedIrishHour(at))continue
    const elapsed=Date.parse(dateKey.format(at))-Date.parse(pair.weekOf)
    if(elapsed>=0&&elapsed<7*86400000&&available(hours,at)&&!overlaps(reserved,at))slots.add(at)
  }
  return [...slots].slice(0,3)
}
export function weeklyBooked(pair,uid,matches,now){
  return !!weeklyBooking(pair,uid,matches,now)
}
function weeklyBooking(pair,uid,matches,now){
  if(!pair.id||!pair.players.includes(uid))return
  const other=pair.players[1-pair.players.indexOf(uid)]
  return matches.find(m=>{
    if(m.weeklyId!==pair.id||m.weekOf!==pair.weekOf||m.players.length!==2||
      !m.players.includes(uid)||!m.players.includes(other))return false
    const starts=m.status==='accepted'?[m.at.toMillis()]:times(m,now)
    return starts.some(at=>{
      const elapsed=Date.parse(dateKey.format(at))-Date.parse(pair.weekOf)
      return elapsed>=0&&elapsed<7*86400000
    })
  })
}
export function weeklyOffers(m,uid,now){
  if(!m?.weeklyId||!m.weekOf||!m.players.includes(uid))return []
  const options=m.status==='invited'?times(m,now):
    m.status==='accepted'&&m.visits?.length===0&&m.confirmed?.length===0&&
    m.players.includes(m.move?.by)&&Array.isArray(m.move?.options)?moveTimes(m,now):[]
  return [...new Set(options)].sort((a,b)=>a-b)
}
export function weeklyAction(m,uid,now){
  if(!m?.weeklyId||!m.players.includes(uid)||m.status==='cancelled')return null
  if(m.status==='invited'){
    if(!times(m,now).length)return 'View expired invitation'
    return m.players[1]===uid?'Reply to invitation':'View sent invitation'
  }
  if(m.status!=='accepted')return null
  if(missedStart(m,now))return 'Review missed start'
  if(Array.isArray(m.visits)&&replayLeg(m).error)return 'Check recorded visits'
  if(invalidConfirmations(m))return 'Check result confirmations'
  if(m.confirmed.length===2)return 'View confirmed result'
  if(m.left.includes(0))return m.confirmed.includes(uid)?'View pending result':'Review score'
  if(!m.visits?.length&&m.move&&m.players.includes(m.move.by)&&m.move.by!==uid&&moveTimes(m,now).length)return 'Review new times'
  return m.at.toMillis()>now?'View booking':'Go to scoring'
}
// Draft only. Both players must still agree to the invitation.
export function sharedWelcomeTimes(hostHours,guestHours,fixtures,now,participants=[]){
  const hour=3600000,first=Math.ceil((now+60000)/hour)*hour
  const busy=fixtures.flatMap(m=>reservedTimes(m,now,participants.includes(m.move?.by)?m.move.by:null))
  const choices=[]
  for(let i=0;i<14*24;i++){
    const at=first+i*hour
    if(available(hostHours,at)&&available(guestHours,at)&&!overlaps(busy,at)&&!repeatedIrishHour(at))choices.push(at)
  }
  return choices
}

export function welcomeSlots(...args){
  const choices=sharedWelcomeTimes(...args)
  return choices.length?[choices[0],...suggestExtras(choices[0],choices)]:[]
}

export function suggestExtras(first,candidates,existing=[]){
  const remaining=2-existing.length
  if(remaining<=0)return []
  const days=new Set([first,...existing].map(at=>irishDate.format(at)))
  const preferred=[],fallback=[]
  for(const time of new Set(candidates)){
    if(time===first||existing.includes(time))continue
    const day=irishDate.format(time)
    if(days.has(day))fallback.push(time)
    else preferred.push(time)
    days.add(day)
    if(preferred.length===remaining)break
  }
  return preferred.concat(fallback).slice(0,remaining)
}

const localSlot=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',weekday:'short',hour:'2-digit',hourCycle:'h23'})
// Skip both occurrences when offering hourly slots during the autumn clock
// change. Existing bookings keep their original absolute timestamps.
export function repeatedIrishHour(at){
  const slot=localSlot.format(at)
  return localSlot.format(at-3600000)===slot||localSlot.format(at+3600000)===slot
}
export function available(hours,at){
  const parts=localSlot.formatToParts(at)
  const day=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.find(p=>p.type==='weekday').value)
  const hour=Number(parts.find(p=>p.type==='hour').value)
  return hours?.[day*24+hour]==='1'
}

// A stray alternative outside the assigned Irish week must not reserve another
// week's slot or surface as an actionable invitation. Keep agreed starts intact.
function futureOptions(match,choices,now){
  const starts=choices.map(t=>t?.toMillis?.()).filter(at=>Number.isFinite(at)&&at>now)
  if(!match.weeklyId||!match.weekOf)return starts
  const [start,end]=weekBounds(match.weekOf)
  return starts.filter(at=>at>=start&&at<end)
}
export function moveTimes(match,now){
  return futureOptions(match,match.move?.options||[],now)
}
export function times(match,now=-Infinity){
  if(match.status==='cancelled'||match.confirmed?.length===2)return []
  if(match.status==='invited')return futureOptions(match,[match.at,...(match.alternatives||[])],now)
  // An accepted match still reserves its hour after kickoff. An expired offer cannot be accepted.
  return [match.at.toMillis()]
}

// Only the proposer has committed to keeping the alternative times free.
// Keep proposed times out of calendars and the list of agreed start times.
export function reservedTimes(match,now,uid){
  const starts=times(match,now)
  if(!uid||match.status!=='accepted'||match.visits?.length||match.confirmed?.length||match.move?.by!==uid)return starts
  return starts.concat(moveTimes(match,now))
}

// Re-run against the newest fixture snapshot after asynchronous access checks.
export function invitationTimeIssue(proposed,matches,uid,now){
  if(proposed.some(at=>!Number.isFinite(at)||at<=now))return 'A proposed time has passed. Choose future start times.'
  if(new Set(proposed).size!==proposed.length)return 'Choose a different time for each option.'
  for(const match of matches){
    const reserved=reservedTimes(match,now,uid)
    if(proposed.some(at=>overlaps(reserved,at)))
      return 'Another match, invitation or time change overlaps one of these times.'
  }
  return ''
}

// Two opponents can invite the same player for the same time. The recipient
// chooses one, then that accepted booking blocks the overlapping invitation.
export function blocksAcceptance(match,uid){
  return match.status==='accepted'||match.players?.[0]===uid
}

export function invitationOptions(match,uid,matches,now){
  const moving=match.status==='accepted'
  const offered=[...new Set(moving?moveTimes(match,now):times(match,now))].sort((a,b)=>a-b)
  const incoming=moving?match.move?.by!==uid:match.players[1]===uid
  if(!incoming||!offered.length)return {offered,options:offered,clashes:0}
  // The replacement can overlap the booking it would replace.
  const busy=matches.filter(m=>m!==match&&m.players?.includes(uid)&&blocksAcceptance(m,uid))
    .flatMap(m=>reservedTimes(m,now,uid))
  const options=offered.filter(at=>!overlaps(busy,at))
  return {offered,options,clashes:offered.length-options.length}
}

export function rankTimes(match,hours,booked,now){
  return times(match,now).filter(t=>t>now).map(at=>({
    at, fits:available(hours,at)&&available(hours,at+3599999), busy:overlaps(booked,at)
  })).sort((a,b)=>Number(a.busy)-Number(b.busy)||Number(b.fits)-Number(a.fits)||a.at-b.at)
}
