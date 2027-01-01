import {readMarker} from './chat-seen.mjs'
import {closedOffer,fixtureClock,invitationOptions,pairingLink,missedStart} from './availability.mjs'
import {fixtureFromHash} from './calendar.mjs'
import {timeline,seenKey} from './chat-model.mjs'

const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})

export function playerAlerts(fixtures,pairs,uid,now){
  const actions=[],rooms=[],finished=new Set()
  for(const m of fixtures){
    const side=m.players.indexOf(uid)
    if(side<0)continue
    if(m.confirmed?.length===2){
      if(m.weeklyId)finished.add(m.weeklyId)
      continue
    }
    const name=m.names[1-side],id=m.id
    const href=fixtureFromHash('#fixture='+id)?'matches.html#fixture='+id:'matches.html#active'
    function offer(title){
      const {offered,options}=invitationOptions(m,uid,fixtures,now)
      if(!offered.length)return
      const lines=offered.map(at=>fixtureClock.format(at)+(options.includes(at)?'':' · Clashes with another fixture'))
      if(m.status==='accepted')lines.unshift('Still booked for '+fixtureClock.format(m.at.toMillis()))
      actions.push({title:title+' · '+name,detail:lines.join('\n'),href})
    }
    if(m.status==='invited'&&side===1&&!closedOffer(m,now))offer('Match invitation')
    if(m.status!=='accepted'||missedStart(m,now))continue
    if(!m.weeklyId)rooms.push({kind:'fixture',id,title:'Match chat · '+name,href})
    if(m.left.includes(0)&&!m.confirmed.includes(uid)){
      actions.push({title:'Confirm result · '+name,detail:fixtureClock.format(m.at.toMillis()),href})
    }else if(!m.visits?.length&&m.move?.by===m.players[1-side]){
      offer('Time change request')
    }
  }
  for(const pair of pairs){
    const side=pair.players.indexOf(uid),href=pairingLink(pair.id)
    if(side<0||!href||finished.has(pair.id)||!(pair.closes?.toMillis()>now))continue
    rooms.push({kind:'weekly',id:pair.id,title:'Weekly chat · '+pair.names[1-side],href})
  }
  return {actions,rooms}
}

// Only subscribe to message indexes for conversations this player can open.
export function watchAlerts(uid,listen,watch,update){
  const subscriptions=new Map(),data={fixtures:[],weekly:[]}
  const status={fixtures:'waiting',weekly:'waiting'}
  let stopped=false,previous
  function refresh(){
    if(stopped)return
    const now=Date.now()
    const {actions,rooms}=playerAlerts(data.fixtures,data.weekly,uid,now)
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
      const {active,unread}=timeline(item.rows,uid,item.marker.value,now)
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
      checking:states.includes('waiting'),failed:states.includes('failed')}
    const signature=JSON.stringify(feed)
    if(signature!==previous){previous=signature;update(feed)}
  }
  const stops=Object.keys(data).map(source=>listen(source,(state,rows=[])=>{
    status[source]=state
    data[source]=rows
    refresh()
  }))
  const timer=setInterval(refresh,30000)
  window.addEventListener('pageshow',refresh)
  return ()=>{
    stopped=true
    clearInterval(timer)
    window.removeEventListener('pageshow',refresh)
    for(const stop of stops)stop()
    for(const item of subscriptions.values()){
      item.marker.close()
      item.stop()
    }
  }
}
