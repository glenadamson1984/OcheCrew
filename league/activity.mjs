import {confirmedLeg,replayLeg,visitStats,invalidConfirmations} from '../score.mjs'
import {weekBounds,moveTimes,missedStart,times,reviewAfter,noWeeklySlotsLeft,lastWeeklyOffer,pairingLink,invitationOptions} from '../availability.mjs'

const bookingClock=new Intl.DateTimeFormat('en-GB',{
  timeZone:'Europe/Dublin',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'
})

function weeklyEnd(record,m){
  if(!m?.weeklyId||record.id!=='wk_'+m.weeklyId)return null
  const at=m.at?.toMillis?.()
  if(!Number.isFinite(at))return null
  try{
    const [start,end]=weekBounds(m.weekOf)
    return at>=start&&at<end?end:null
  }catch{return null}
}

// Counteroffers can reverse the player order but cannot change the assigned opponents.
function assignedWeekly(records,assignments,uid){
  const pairs=new Map(assignments.filter(p=>p.id&&p.players?.length===2&&p.players.includes(uid))
    .map(p=>[p.id,p]))
  return records.filter(record=>{
    const m=record.data(),pair=pairs.get(m.weeklyId)
    return pair&&pair.weekOf===m.weekOf&&m.players?.length===2&&m.players[0]!==m.players[1]&&
      m.players.every(id=>pair.players.includes(id))
  })
}

export function firstMatchStep(records,uid,approved,assignments,now){
  if(!approved)return [1,'Complete your welcome leg','Arrange one short leg with an admin. If you’ve already played, check both confirmations and wait for approval.','Welcome options','#welcomeStatus']
  const weekly=assignedWeekly(records,assignments,uid).map(record=>{
    const m=record.data()
    const end=weeklyEnd(record,m)
    if(!end||!m.players?.includes(uid))return null
    if(m.status==='invited'&&now<end&&!m.visits.length&&!m.confirmed.length)return m
    if(m.status!=='accepted')return null
    return m
  }).filter(Boolean).sort((a,b)=>a.at.toMillis()-b.at.toMillis())
  const played=new Set(weekly.filter(m=>m.at.toMillis()<=now&&confirmedLeg(m)).map(m=>m.weekOf))
  if(played.size>1)return null
  const firstWeek=played.values().next().value
  const upcoming=assignments.filter(pair=>pair.players.includes(uid)&&
    (!firstWeek||pair.weekOf>firstWeek)&&weekBounds(pair.weekOf)[1]>now)
  const assigned=upcoming.length>0
  // Keep a final Sunday offer actionable until its start, even after new slots close.
  const candidates=weekly.filter(m=>(!firstWeek||m.weekOf>firstWeek)&&!missedStart(m,now))
  const waitingOnly=m=>m.status==='invited'?
    noWeeklySlotsLeft(m,now)&&!times(m,now).length:
    m.left.includes(0)&&m.confirmed?.includes(uid)&&!invalidConfirmations(m)
  const latest=candidates.at(-1)
  const newerPair=latest&&upcoming.some(pair=>pair.weekOf>latest.weekOf)
  const match=candidates.find(m=>!waitingOnly(m))??(newerPair?null:latest)
  // A booking for next week must not hide this week's unarranged fixture.
  const unbooked=upcoming.filter(pair=>now<=lastWeeklyOffer(pair.weekOf)&&
    !candidates.some(game=>game.weeklyId===pair.id)).sort((a,b)=>a.weekOf.localeCompare(b.weekOf))[0]
  const target=pairingLink(unbooked?.id)||'matches.html#weekly'
  if(match&&unbooked&&unbooked.weekOf<match.weekOf)
    return [firstWeek?5:2,'Arrange your earlier weekly match','Offer a time for the week of '+unbooked.weekOf+'. Your later fixture stays separate.','Open weekly pairing',target]
  if(!match&&assigned&&upcoming.every(pair=>now>lastWeeklyOffer(pair.weekOf)))
    return [firstWeek?5:2,'No new start times remain','The last booking slot has passed. Open your weekly pairing for details. No automatic forfeit applies.','Open weekly fixtures','matches.html#weekly']
  if(match?.status==='invited'){
    const step=firstWeek?5:2
    const incoming=match.players[1]===uid
    const href=fixtureLink(match)
    const {options,clashes}=invitationOptions(match,uid,records.map(r=>r.data()),now)
    if(!options.length&&clashes)return [step,'All offered times clash',
      noWeeklySlotsLeft(match,now)?'No new times remain this week. Ask the league admin for help.':
        'Your other bookings or proposals overlap every remaining option. Suggest another time in the same week.',
      'Review invitation',href]
    if(!options.length){
      const detail=noWeeklySlotsLeft(match,now)?
        'No new start times remain this week. Contact the league admin if you need help. No automatic forfeit applies.':
        incoming?'Suggest another time within the same week. Your opponent still needs to accept.':
        'Withdraw the expired invitation before offering a new time for this weekly fixture.'
      return [step,'The offered times have passed',detail,'Review invitation',href]
    }
    const offer=(clashes?'Earliest free option · ':options.length===1?'One time offered · ':options.length+' times offered · Earliest ')+
      bookingClock.format(options[0])+' (Irish time). '
    return incoming?
      [step,'Reply to your weekly invitation',offer+'Accept a time or suggest up to three alternatives. Agreeing in chat alone won’t book the match.','Review times',href]:
      [step,'Waiting for a reply',offer+'Your opponent needs to accept a time before this weekly match is booked.','View sent invitation',href]
  }
  if(firstWeek){
    if(match)return [5,...bookingStep(match)]
    if(assigned)return [5,'Arrange your next weekly match','Your next opponent is ready. Open the weekly pairing to offer a time or respond to their invitation.','Open weekly pairing',target]
    return [4,'First weekly match complete','Both players confirmed the result. Check your usual hours so your next opponent can find a time that suits you.','Check my hours','#edit']
  }
  if(!match)return assigned?
    [2,'Agree a match time','Open your weekly pairing and send or accept an invitation. A chat message alone doesn’t book the match.','Open weekly pairing',target]:
    [2,'Ready for the weekly draw','Your welcome leg is approved. Waiting for an opponent uses no free matches or founding time. Check your hours and look here for your pairing.','Check my hours','#edit']
  return [3,...bookingStep(match)]

  function fixtureLink(game){
    return 'matches.html#fixture='+encodeURIComponent('wk_'+game.weeklyId)
  }
  function bookingStep(game){
    const href=fixtureLink(game)
    if(replayLeg(game).error)return ['Check the recorded visits','The scores need review before this result can count. Open the match to review or report it.','Review my match',href]
    if(invalidConfirmations(game))return ['Check result confirmations','The confirmations don’t match a completed leg signed by its players. Ask a league admin to review the match.','Review my match',href]
    const booked=bookingClock.format(game.at.toMillis())+' (Irish time). '
    const reviewAt=reviewAfter(game)
    const changing=!game.visits.length&&game.players.includes(game.move?.by)&&
      moveTimes(game,now).length
    if(reviewAt!==null&&now>=reviewAt){
      const reminder=changing?'The time change is still pending. Your original booking stands. ':''
      return ['No score recorded yet',booked+reminder+'You can still play before the weekly deadline. If you’re waiting, open the booking to request an admin review. No automatic forfeit applies.','Open my booking',href]
    }
    if(changing){
      if(game.move.by===uid)return ['Time change requested',booked+'Your original booking stands until your opponent accepts a new time.','View my request',href]
      const others=records.filter(r=>r.id!=='wk_'+game.weeklyId).map(r=>r.data())
      if(!invitationOptions(game,uid,others,now).options.length)
        return ['All proposed changes clash',booked+'Your original booking stands. Review your other bookings before replying.','Review times',href]
      return ['Review a time change',booked+'This is your agreed time. Review your opponent’s proposed alternatives before changing it.','Review times',href]
    }
    if(game.at.toMillis()>now)return ['Weekly match booked',booked+'Scoring opens then. Save the booking to your calendar or request a change if you can’t make it.','Open my booking',href]
    if(!game.left.includes(0)&&game.visits.length&&now>=weekBounds(game.weekOf)[1]){
      const side=game.players.indexOf(uid)
      return ['Finish an earlier weekly match','Week of '+game.weekOf+' · You have '+game.left[side]+
        ' left · Opponent has '+game.left[1-side]+' left. Check the visit history together before resuming. This week’s pairing stays separate.',
        'Resume original match',href]
    }
    if(!game.left.includes(0))return ['Play your weekly match','Use the weekly booking for scoring. After the winning double, both players need to confirm the result.','Open my booking',href]
    const result='Week of '+game.weekOf+' · '+(game.left[game.players.indexOf(uid)]===0?'You finished first. ':'Your opponent finished first. ')
    if(game.confirmed.includes(uid))return ['Waiting for your opponent',result+'You’ve confirmed the result. The match counts when your opponent confirms too.','View result',href]
    return ['Confirm your result',result+'Check the visit history and confirm the final score if it is correct.','Review score',href]
  }
}

// Friendly and welcome legs share a booking type. Only show the reviewing
// admin's own open single legs, without treating them as proof of approval.
export function welcomeBookings(records,admin,now){
  const byPlayer=new Map()
  for(const record of records){
    const m=record.data()
    if(m.weeklyId!=null||m.weekOf!=null||!/^[A-Za-z0-9]{20}$/.test(record.id)||
      !Array.isArray(m.players)||m.players.length!==2||m.players[0]===m.players[1]||
      !m.players.includes(admin)||confirmedLeg(m))continue
    const other=m.players.find(id=>id!==admin)
    let at=m.at?.toMillis?.(),label,proposed,needsReply=false,needsCheck=false
    if(!Number.isFinite(at))continue
    if(m.status==='invited'){
      const options=times(m,now)
      if(!options.length)continue
      at=Math.min(...options)
      needsReply=m.players[1]===admin
      label=needsReply?'Your reply needed · Earliest offer':'Waiting for player reply · Earliest offer'
    }else if(m.status==='accepted'){
      if(replayLeg(m).error){label='Check the recorded scores';needsCheck=true}
      else if(invalidConfirmations(m)){label='Check result confirmations';needsCheck=true}
      else if(m.left.includes(0)){
        needsReply=!m.confirmed.includes(admin)
        label=needsReply?'Your result confirmation needed':'Waiting for player confirmation'
      }
      else if(m.visits.length)label='Scoring started'
      else{
        const changes=m.players.includes(m.move?.by)&&Array.isArray(m.move?.options)?moveTimes(m,now):[]
        if(changes.length){
          proposed=Math.min(...changes)
          needsReply=m.move.by!==admin
          label=needsReply?'Review new times · Still booked':'Time change requested · Still booked'
        }else if(now<at)label='Booked'
        else if(now<at+4*3600000)label='Start time reached'
        else continue
      }
    }else continue
    if(!byPlayer.has(other))byPlayer.set(other,[])
    byPlayer.get(other).push({at,label,id:record.id,proposed,needsReply,needsCheck})
  }
  for(const rows of byPlayer.values())rows.sort((a,b)=>a.at-b.at)
  return byPlayer
}

function pendingWeeklyMove(m,now,end){
  if(now>=end||m.status!=='accepted'||m.visits?.length!==0||m.confirmed?.length!==0||
    !m.players.includes(m.move?.by)||!Array.isArray(m.move.options))return null
  const options=moveTimes(m,now)
  return options.length?{replyBy:m.players.find(id=>id!==m.move.by),earliest:Math.min(...options)}:null
}

// Only report booking evidence. A draw may exist before either player sends an invitation.
export function waitingProgress(records,included,waiting,now,firstWeeks=new Map()){
  const result=new Map(waiting.map(id=>[id,{label:firstWeeks.has(id)?'No later booking recorded':'No weekly booking recorded'}]))
  for(const record of records){
    const m=record.data(),end=weeklyEnd(record,m)
    if(!end||!['accepted','invited'].includes(m.status)||m.players?.length!==2||
      !m.players.every(id=>included.has(id)))continue
    const invited=m.status==='invited'
    const options=invited?times(m,now):[]
    const changing=pendingWeeklyMove(m,now,end)
    const reviewAt=m.visits?.length===0?reviewAfter(m):null
    const at=options.length?Math.min(...options):m.at.toMillis()
    for(const id of m.players){
      const previous=result.get(id)
      if(!previous||firstWeeks.has(id)&&m.weekOf<=firstWeeks.get(id))continue
      let label,priority=2
      if(invited){
        if(!options.length){label='Invitation expired';priority=0}
        else label=m.players[1]===id?'Needs to reply to invitation':'Waiting for opponent to reply'
      }else if(replayLeg(m).error){
        priority=4
        label='Score needs review'
      }else if(invalidConfirmations(m)){
        priority=4
        label='Check result confirmations'
      }else if(m.left.includes(0)){
        priority=4
        label=m.confirmed.includes(id)?'Awaiting opponent confirmation':'Needs to confirm result'
      }else if(m.visits.length){
        label='Scoring started';priority=3
      }else if(now>=end){
        label='Week closed without a score';priority=0
      }else if(reviewAt!==null&&now>=reviewAt){
        label='No score after 15 minutes · Check with both players'+(changing?' · Time change pending':'')
        priority=3
      }else if(changing){
        label=m.move.by===id?'Waiting for a new time to be accepted':'Needs to review a time change'
      }else if(now>=at){
        label='Start time reached'
        priority=3
      }else{
        label='Booked';priority=1
      }
      // Show the nearest booking or open offer first, but the latest expired record.
      const nearest=priority===1||priority===2
      if(previous.priority>priority||previous.priority===priority&&(nearest?previous.at<=at:previous.at>=at))continue
      result.set(id,{label,ref:record.id,at,priority,week:m.weekOf,invited,...(changing?{pending:changing}:{})})
    }
  }
  return result
}

// Only the agreed start matters. A proposed move never resets the timer.
export function unstartedBookings(records,included,now){
  const rows=new Map()
  for(const record of records){
    const m=record.data(),end=weeklyEnd(record,m)
    if(!end||m.status!=='accepted'||m.visits?.length!==0||m.confirmed?.length!==0||
      m.players?.length!==2||m.players[0]===m.players[1]||!m.players.every(id=>included.has(id)))continue
    if(now<end&&now<reviewAfter(m))continue
    const at=m.at.toMillis()
    const pending=pendingWeeklyMove(m,now,end)
    rows.set(record.id,{ref:record.id,week:m.weekOf,at,players:m.players,closed:now>=end,pending})
  }
  return [...rows.values()].sort((a,b)=>Number(a.closed)-Number(b.closed)||b.at-a.at)
}

// An unfinished leg can continue after the cutoff. Never infer a forfeit.
export function unfinishedWeeks(records,included,now){
  const rows=new Map()
  for(const record of records){
    const m=record.data(),end=weeklyEnd(record,m)
    if(!end||now<end||m.status!=='accepted'||!m.visits?.length||m.confirmed?.length!==0||
      !Array.isArray(m.players)||!m.players.every(id=>included.has(id)))continue
    const score=replayLeg(m)
    if(score.error||score.winner!==-1)continue
    rows.set(record.id,{ref:record.id,week:m.weekOf,players:m.players,left:m.left,visits:m.visits.length})
  }
  return [...rows.values()].sort((a,b)=>a.week.localeCompare(b.week))
}

// Review individual results even after both players have returned for later weeks.
export function resultFollowUps(records,included,now){
  const rows=new Map()
  for(const record of records){
    const m=record.data()
    if(!weeklyEnd(record,m)||m.status!=='accepted'||m.at.toMillis()>now||
      m.players?.length!==2||!m.players.every(id=>included.has(id))||confirmedLeg(m))continue
    const {error:scoreError,winner}=replayLeg(m)
    const error=scoreError||(invalidConfirmations(m)?'Check result confirmations':undefined)
    if(!error&&winner<0)continue
    const missing=error?[]:m.players.filter(id=>!m.confirmed?.includes(id))
    rows.set(record.id,{ref:record.id,weeklyId:m.weeklyId,week:m.weekOf,at:m.at.toMillis(),players:m.players,names:m.names,error,missing})
  }
  return [...rows.values()].sort((a,b)=>a.at-b.at)
}

export function* completedWeekly(records,included,now){
  const seen=new Set()
  for(const record of records){
    const m=record.data()
    const end=weeklyEnd(record,m)
    if(!end||seen.has(record.id)||
      !confirmedLeg(m)||!m.players.every(id=>included.has(id)))continue
    if(m.at.toMillis()>now)continue
    seen.add(record.id)
    yield {m,end}
  }
}

// Pairing order can change when the invited player proposes another time.
export function personalWeekly(records,assignments,uid,now){
  const assigned=assignedWeekly(records,assignments,uid)
  const players=new Set(assigned.flatMap(record=>record.data().players))
  const unfinished=unfinishedWeeks(assigned,players,now).map(row=>{
    const side=row.players.indexOf(uid)
    return {week:row.week,remaining:row.left[side],other:row.left[1-side],
      href:'matches.html#fixture='+encodeURIComponent(row.ref)}
  })
  const pending=resultFollowUps(assigned,players,now)
    .map(row=>({
      week:row.week,opponent:row.names?.[1-row.players.indexOf(uid)]||'Opponent',
      action:row.error==='Check result confirmations'?row.error:row.error?'Check recorded visits':row.missing.includes(uid)?'Review your score':
        row.missing.length?'Waiting for opponent confirmation':'Check confirmations',
      href:'matches.html#fixture='+encodeURIComponent(row.ref)
    }))
  const games=[]
  let points=0,visits=0,maximums=0,bestFinish=0,highest=0,tons=0,bigTons=0
  for(const {m} of completedWeekly(assigned,players,now)){
    const side=m.players.indexOf(uid)
    const stats=visitStats(m.visits,side)
    points+=501-m.left[side]
    visits+=stats.count
    maximums+=stats.maximums
    highest=Math.max(highest,stats.high)
    for(let i=side;i<m.visits.length;i+=2){
      const score=m.visits[i]
      if(score>=140&&score<180)bigTons++
      else if(score>=100&&score<140)tons++
    }
    const checkout=m.left[side]===0?m.visits.at(-1):null
    const other=visitStats(m.visits,1-side)
    if(checkout!==null)bestFinish=Math.max(bestFinish,checkout)
    games.push({week:m.weekOf,at:m.at.toMillis(),won:m.left[side]===0,
      average:stats.average,visits:stats.count,highest:stats.high,checkout,remaining:m.left[side],
      opponentStats:{average:other.average,visits:other.count,highest:other.high,
        checkout:m.left[1-side]===0?m.visits.at(-1):null,remaining:m.left[1-side]},
      opponent:m.names?.[1-side]||'Opponent',href:'matches.html#fixture='+encodeURIComponent('wk_'+m.weeklyId)})
  }
  games.sort((a,b)=>b.at-a.at)
  const won=games.filter(game=>game.won).length
  let winStreak=0,bestStreak=0,fewestVisits=null
  for(const game of [...games].reverse()){
    winStreak=game.won?winStreak+1:0
    bestStreak=Math.max(bestStreak,winStreak)
    // Count the player's own visits. A checkout does not record individual darts.
    if(game.won&&(!fewestVisits||game.visits<=fewestVisits.visits)){
      const count=game.visits===fewestVisits?.visits?fewestVisits.count+1:1
      fewestVisits={visits:game.visits,count,week:game.week,href:game.href}
    }
  }
  return {played:games.length,won,lost:games.length-won,recent:games.slice(0,5),pending,
    winRate:games.length?Math.round(100*won/games.length):null,
    visitChange:games.length>1&&games[0].visits&&games[1].visits?
      Number((games[0].average-games[1].average).toFixed(1)):null,
    winStreak,bestStreak,fewestVisits,unfinished,
    weeks:new Set(games.map(game=>game.week)).size,firstStart:games.at(-1)?.at,
    visits,average:visits?(points/visits).toFixed(1):'—',maximums,bestFinish,highest,tons,bigTons}
}

// Filter the table after counting both sides of cross-county matches.
export function weeklyRecords(records,included,now){
  const rows=new Map([...included].map(id=>[id,{played:0,won:0,lost:0}]))
  for(const {m} of completedWeekly(records,included,now)){
    m.players.forEach((id,i)=>{
      const row=rows.get(id)
      row.played++
      if(m.left[i]===0)row.won++
      else row.lost++
    })
  }
  return rows
}

export function currentIrishWeek(now){
  const day=new Date(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Dublin'}).format(now)+'T00:00Z')
  day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7)
  return day.toISOString().slice(0,10)
}

// Only an explicit admin draw establishes the opponents and bye for a week.
export function drawFollowUp(draw,records,included,now){
  const week=currentIrishWeek(now)
  if(draw?.mode!=='intro'||draw.weekOf!==week||!Array.isArray(draw.games)||
    draw.games.length!==draw.count||!Array.isArray(draw.byes))return null
  const docs=new Map(records.map(record=>[record.id,record]))
  const waiting=[],offers=[],seen=new Set(draw.byes)
  if(seen.size!==draw.byes.length)return null
  for(const [i,game] of draw.games.entries()){
    const players=game?.players
    if(!Array.isArray(players)||players.length!==2)return null
    for(const id of players){
      if(!id||seen.has(id))return null
      seen.add(id)
    }
    if(!players.every(id=>included.has(id)))continue
    const key='island_'+week+'_'+i
    const booking=docs.get('wk_'+key)?.data()
    if(booking&&(booking.weeklyId!==key||booking.weekOf!==week||
      booking.players?.length!==2||!players.every(id=>booking.players.includes(id))))return null
    if(!booking||booking.status==='cancelled')waiting.push({players,cancelled:!!booking})
    else if(booking.status==='invited'){
      if(!weeklyEnd({id:'wk_'+key},booking))return null
      const options=times(booking,now)
      offers.push({players,ref:'wk_'+key,reply:booking.players[1],
        earliest:options.length?Math.min(...options):null})
    }else if(booking.status!=='accepted')return null
  }
  offers.sort((a,b)=>(a.earliest??0)-(b.earliest??0))
  return {week,waiting,offers,byes:draw.byes.filter(id=>included.has(id))}
}

// Count distinct weeks, including history outside the four weeks displayed.
export function participationTrend(records,included,now){
  const day=new Date(currentIrishWeek(now)+'T00:00Z')
  const weeks=new Map(),history=new Map()
  for(let i=0;i<4;i++){
    const week=day.toISOString().slice(0,10)
    weeks.set(week,{week,matches:0,first:0,second:0,regular:0})
    day.setUTCDate(day.getUTCDate()-7)
  }
  for(const {m} of completedWeekly(records,included,now)){
    if(weeks.has(m.weekOf))weeks.get(m.weekOf).matches++
    for(const uid of m.players){
      if(!history.has(uid))history.set(uid,new Set())
      history.get(uid).add(m.weekOf)
    }
  }
  for(const played of history.values()){
    for(const [index,week] of [...played].sort().entries()){
      if(weeks.has(week))weeks.get(week)[index===0?'first':index===1?'second':'regular']++
    }
  }
  return [...weeks.values()]
}

// An engagement measure by scheduled week, never a points or attendance decision.
export function weeklyActivity(records,included,now){
  const weeks=new Map(),current=new Set()
  let matches=0
  for(const {m,end} of completedWeekly(records,included,now)){
    if(now<end)matches++
    for(const id of m.players){
      if(now<end)current.add(id)
      if(!weeks.has(id))weeks.set(id,new Set())
      weeks.get(id).add(m.weekOf)
    }
  }
  const singleWeek=new Map()
  for(const [id,played] of weeks)if(played.size===1)singleWeek.set(id,played.values().next().value)
  return {first:weeks.size,returning:weeks.size-singleWeek.size,singleWeek,
    current:current.size,
    matches,waiting:[...included].filter(id=>!weeks.has(id))}
}
