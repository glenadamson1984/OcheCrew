export function alertFailure(error){
  return ['unavailable','deadline-exceeded','aborted','internal'].includes(error?.code)?'retryable':'failed'
}

export const seenKey=(uid,kind,room)=>['ochecrew-seen',uid,kind,room].join(':')
export const lifetime=14*86400000
export function messageDeadline(sent,closes){
  const expiry=sent+lifetime
  return closes&&closes<expiry?{label:'Chat closes',at:closes}:{label:'Expires',at:expiry}
}
export const messageLimit=500
export function draftLength(value){
  const used=value.trim().length
  const excess=used-messageLimit
  return {tooLong:excess>0,label:excess>0?
    'Remove '+excess+' more character'+(excess===1?'':'s')+' to send.':
    used+' of '+messageLimit+' characters'}
}
export function messageBody(value){
  const body=value.trim()
  if(!body||body.length>messageLimit)throw Error('Enter a message of up to '+messageLimit+' characters.')
  return body
}
export function timeline(entries,uid,seen,now){
  const active=[],expired=[]
  for(const row of entries){
    if(!Number.isFinite(row.sent))continue
    if(row.sent+lifetime<=now)expired.push(row.id)
    else active.push(row)
  }
  active.sort((a,b)=>a.sent-b.sent||a.id.localeCompare(b.id))
  return {active,expired,unread:active.filter(r=>r.sender!==uid&&r.sent>seen).length,
    next:active.length?active[0].sent+lifetime:null}
}
export function reportLink(id){
  return 'mailto:info@ochecrew.com?subject=Message%20report&body='+encodeURIComponent(
    'Message reference '+id+'\nPlease describe what happened. Include only the relevant text you want the admin to see.\n')
}
export function earlierUnread(active,count,uid,seen){
  return active.slice(0,Math.max(0,active.length-count))
    .filter(row=>row.sender!==uid&&row.sent>seen).length
}

// Stop at the first unread reply when it fits in one more page.
export function historyPage(active,count,uid,seen){
  const first=active.findIndex(row=>row.sender!==uid&&row.sent>seen)
  const needed=active.length-first
  if(first>=0&&needed>count&&needed<=count+20)return {count:needed,firstUnread:true}
  return {count:Math.min(active.length,count+20),firstUnread:false}
}

// Keep the first loaded row while the reader is above the latest reply.
// Expired entries are already absent from the active timeline.
export function readingWindow(active,count,firstId){
  if(!firstId||active.length<=count)return count
  const index=active.findIndex(row=>row.id===firstId)
  return index<0?count:Math.max(count,active.length-index)
}

// Welcome rooms use the applicant's UID. All other participants are league admins.
export function senderLabel(sender,uid,other,welcomePlayer){
  if(sender===uid)return 'You'
  if(!welcomePlayer)return other
  if(sender===welcomePlayer)return 'Player · '+other
  return uid===welcomePlayer?'League admin':'Another admin'
}

// Share reads across overlapping renders of one conversation. A stale failure
// must not evict a newer request started after a refresh or reopen.
export function readMessage(cache,store,id){
  if(cache.has(id))return cache.get(id)
  const request=store.read(id)
  cache.set(id,request)
  request.catch(()=>{
    if(cache.get(id)===request)cache.delete(id)
  })
  return request
}
