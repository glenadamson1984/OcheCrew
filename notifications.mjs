import {readMarker} from './chat-seen.mjs'
import {closedOffer,fixtureClock,invitationOptions,lastWeeklyOffer,pairingLink,missedStart,moveTimes,reviewAfter,times,weekBounds} from './availability.mjs'
import {fixtureFromHash} from './calendar.mjs'
import {timeline,seenKey} from './chat-model.mjs'

const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})

export function playerAlerts(fixtures,pairs,uid,now,expireAt=()=>{},fixturesReady=true){
  const starts=[],offers=[],results=[],arrange=[],rooms=[],linked=new Map(),finished=new Set()
  for(const m of fixtures){
    const side=m.players.indexOf(uid)
    if(side<0)continue
    // Even an expired offer occupies the pairing until it is cancelled.
    if(m.weeklyId&&m.status!=='cancelled')linked.set(m.weeklyId,m)
    if(m.confirmed?.length===2){
      if(m.weeklyId)finished.add(m.weeklyId)
      continue
    }
    // Outgoing offers reserve slots until their start times.
    // Recheck incoming clashes as each temporary reservation expires.
    if(m.status==='invited'&&side===0)times(m,now).forEach(expireAt)
    if(m.status==='accepted'&&m.move?.by===uid&&!m.visits?.length)moveTimes(m,now).forEach(expireAt)
    const name=m.names[1-side],id=m.id
    const href=fixtureFromHash('#fixture='+id)?'matches.html#fixture='+id:'matches.html#active'
    function offer(title){
      const {offered,options}=invitationOptions(m,uid,fixtures,now)
      if(!offered.length)return
      expireAt(offered[0])
      const lines=offered.map(at=>fixtureClock.format(at)+(options.includes(at)?'':' · Clashes with another fixture'))
      if(m.status==='accepted')lines.unshift('Still booked for '+fixtureClock.format(m.at.toMillis()))
      const summary=options.length===offered.length?'':options.length?
        ' · '+options.length+' of '+offered.length+' free':' · All times clash'
      offers.push({
        free:options.length>0,at:options[0]??offered[0],
        action:{title:title+' · '+name+summary,detail:lines.join('\n'),href}
      })
    }
    if(m.status==='invited'&&side===1&&!closedOffer(m,now))offer('Match invitation')
    if(m.status!=='accepted'||missedStart(m,now))continue
    if(!m.weeklyId)rooms.push({kind:'fixture',id,title:'Match chat · '+name,href})
    if(m.left.includes(0)&&!m.confirmed.includes(uid)){
      results.push({title:'Confirm result · '+name,detail:fixtureClock.format(m.at.toMillis()),href})
    }else if(!m.visits?.length&&m.move?.by===m.players[1-side]&&moveTimes(m,now).length){
      // The request already shows the agreed start. Avoid counting it twice.
      offer('Time change request')
    }else if(m.weeklyId&&m.weekOf&&m.visits?.length===0&&!m.left.includes(0)){
      const review=reviewAfter(m)
      if(review===null)continue
      const at=m.at.toMillis(),remind=at-15*60000
      if(now<remind){expireAt(remind);continue}
      const waiting=now>=review
      const title=waiting?'No score recorded':now>=at?'Scheduled start reached':'Starting soon'
      const detail='Weekly match · '+fixtureClock.format(at)+
        (waiting?' · Open the match to play or request an admin review. No automatic forfeit applies.':'')
      starts.push({at,action:{title:title+' · '+name,detail,href}})
      expireAt(weekBounds(m.weekOf)[1])
      if(!waiting)expireAt(now<at?at:review)
    }
  }
  for(const pair of pairs){
    const side=pair.players.indexOf(uid),href=pairingLink(pair.id)
    if(side<0||!href||finished.has(pair.id)||!(pair.closes?.toMillis()>now))continue
    expireAt(pair.closes.toMillis())
    const opponent=pair.names[1-side]
    rooms.push({kind:'weekly',id:pair.id,title:'Weekly chat · '+opponent,href})
    if(!fixturesReady||!pair.opens)continue
    const booking=linked.get(pair.id)
    if(booking&&(booking.status!=='invited'||booking.weekOf!==pair.weekOf||
      !booking.players.includes(pair.players[1-side])))continue
    let deadline
    try{deadline=lastWeeklyOffer(pair.weekOf)}catch{continue}
    if(now>deadline)continue
    const due='Offer a time by '+fixtureClock.format(deadline)
    if(booking){
      // A live alternative still allows acceptance. Only prompt for recovery
      // after the final valid start passes, and link to the existing invitation.
      if(times(booking,now).length||!times(booking).length||!fixtureFromHash('#fixture='+booking.id))continue
      const guidance=booking.players[0]===uid?'Withdraw the invitation before offering new times.':'Suggest another time or decline the invitation.'
      arrange.push({deadline,action:{title:'Weekly invitation expired · '+opponent,
        detail:guidance+' '+due,href:'matches.html#fixture='+booking.id}})
    }else{
      arrange.push({deadline,action:{title:'Arrange weekly match · '+opponent,
        detail:'Week of '+pair.weekOf+' · '+due,href}})
    }
    expireAt(deadline+1)
  }
  // A clashing first choice must not hide an earlier usable time in another offer.
  offers.sort((a,b)=>Number(b.free)-Number(a.free)||a.at-b.at||a.action.href.localeCompare(b.action.href))
  starts.sort((a,b)=>a.at-b.at)
  arrange.sort((a,b)=>a.deadline-b.deadline)
  return {actions:[...starts.map(item=>item.action),...offers.map(offer=>offer.action),...results,...arrange.map(item=>item.action)],rooms}
}

export function alertFailure(error){
  return ['unavailable','deadline-exceeded','aborted','internal'].includes(error?.code)?'retryable':'failed'
}

// Only subscribe to message indexes for conversations this player can open.
export function watchAlerts(uid,listen,watch,update){
  const subscriptions=new Map(),data={fixtures:[],weekly:[]}
  const status={fixtures:'waiting',weekly:'waiting'}
  let stopped=false,previous,timer
  function refresh(){
    if(stopped)return
    const now=Date.now()
    // Keep the periodic clock check, but never wait for it to drop a stale option.
    let wake=now+30000
    function expireAt(at){
      if(at>now&&at<wake)wake=at
    }
    const {actions,rooms}=playerAlerts(data.fixtures,data.weekly,uid,now,expireAt,status.fixtures==='ready')
    const keys=new Set(),messages=[],states=Object.values(status)
    for(const room of rooms){
      const key=seenKey(uid,room.kind,room.id)
      keys.add(key)
      if(!subscriptions.has(key)){
        const item={state:'waiting',rows:[],marker:readMarker(key,refresh)}
        subscriptions.set(key,item)
        item.stop=watch(room,(state,rows=[])=>{
          if(stopped||subscriptions.get(key)!==item)return
          Object.assign(item,{state,rows})
          queueMicrotask(refresh)
        })
      }
      const item=subscriptions.get(key)
      states.push(item.state)
      const {active,unread,next}=timeline(item.rows,uid,item.marker.value,now)
      expireAt(next)
      if(unread){
        const recent=active.findLast(row=>row.sender!==uid).sent
        messages.push({title:room.title,detail:unread+' unread · '+clock.format(recent)+' Ireland',
          unread,recent,href:room.href.replace('#','?chat=1#')})
      }
    }
    for(const [key,item] of subscriptions)if(!keys.has(key)){
      subscriptions.delete(key)
      item.marker.close()
      item.stop()
    }
    const feed={actions,messages:messages.sort((a,b)=>b.recent-a.recent),
      checking:states.includes('waiting'),failed:states.includes('failed'),retryable:states.includes('retryable')}
    clearTimeout(timer)
    timer=setTimeout(refresh,Math.max(1,wake-Date.now()))
    const signature=JSON.stringify(feed)
    if(signature!==previous){previous=signature;update({...feed,retry:feed.retryable?retry:null})}
  }
  const sources=new Map()
  function connect(source){
    const item={}
    sources.set(source,item)
    status[source]='waiting'
    item.stop=listen(source,(state,rows=[])=>{
      if(stopped||sources.get(source)!==item)return
      status[source]=state
      data[source]=rows
      refresh()
    })
  }
  function retry(){
    if(stopped)return
    for(const [key,item] of subscriptions)if(item.state==='retryable'){
      subscriptions.delete(key)
      item.marker.close()
      item.stop()
    }
    for(const source of Object.keys(data))if(status[source]==='retryable'){
      sources.get(source).stop()
      connect(source)
    }
    refresh()
  }
  Object.keys(data).forEach(connect)
  function resume(){
    if(!window.document.hidden)refresh()
  }
  window.document?.addEventListener('visibilitychange',resume)
  window.addEventListener('pageshow',refresh)
  return ()=>{
    stopped=true
    clearTimeout(timer)
    window.document?.removeEventListener('visibilitychange',resume)
    window.removeEventListener('pageshow',refresh)
    for(const item of sources.values())item.stop()
    for(const item of subscriptions.values()){
      item.marker.close()
      item.stop()
    }
  }
}
