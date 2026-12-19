// Only a short-lived retry marker is stored. Never persist a token or an email.
const key='ochecrew:pending-join'
const running=new Set()
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function read(){
  try{return JSON.parse(localStorage.getItem(key))}catch{return null}
}
function clear(uid){
  if(read()?.uid===uid)try{localStorage.removeItem(key)}catch{}
}
export async function notifyJoin(auth,first=false,wait=pause){
  const user=auth.currentUser
  if(!user?.emailVerified||running.has(user.uid))return
  const uid=user.uid
  const marker=read()
  if(marker&&!(marker.until>Date.now()))clear(marker.uid)
  if(first){
    try{localStorage.setItem(key,JSON.stringify({uid,until:Date.now()+86400000}))}catch{}
  }else if(marker?.uid!==uid||!(marker.until>Date.now()))return
  running.add(uid)
  try{
    let refresh=false,refreshed=false
    for(const ms of [0,8000,30000]){
      if(ms)await wait(ms)
      if(auth.currentUser!==user||!user.emailVerified)return
      try{
        const token=await user.getIdToken(refresh)
        if(refresh){refreshed=true;refresh=false}
        if(auth.currentUser!==user||!user.emailVerified)return
        const response=await fetch('/api/new-member',{method:'POST',headers:{Authorization:'Bearer '+token},keepalive:true})
        if(response.status===204){clear(uid);return}
        // A cached sign-in token may predate email verification. Refresh once
        // within the existing retry budget and leave the one-time claim intact.
        if(!refreshed&&(response.status===401||response.status===403)){
          refresh=true
          continue
        }
        if(response.status===503||response.status<500)return
      }catch{}
    }
  }finally{running.delete(uid)}
}
