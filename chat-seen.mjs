// Share only a read timestamp between open tabs for the same account and room.
// Keep the existing tab-scoped marker when the browser blocks cross-tab messaging.
export function readMarker(key,changed){
  let seen=0,channel,closed=false
  function advance(at){
    if(closed||!Number.isSafeInteger(at)||at<=seen)return false
    seen=at
    try{sessionStorage.setItem(key,String(at))}catch{}
    return true
  }
  function send(value){
    try{channel?.postMessage(value)}catch{}
  }
  function sync(){
    if(closed)return
    let stored
    try{stored=Number(sessionStorage.getItem(key))}catch{}
    if(advance(stored))changed(seen)
    send(null)
  }
  try{
    const stored=Number(sessionStorage.getItem(key))
    if(Number.isSafeInteger(stored)&&stored>0)seen=stored
  }catch{}
  try{
    channel=new window.BroadcastChannel(key)
    channel.onmessage=({data})=>{
      if(closed)return
      if(data===null){
        if(seen)send(seen)
      }else if(advance(data))changed(seen)
    }
    send(null)
  }catch{}
  window.addEventListener('pageshow',sync)
  return {
    get value(){return seen},
    mark(at){if(advance(at))send(seen)},
    close(){
      closed=true
      window.removeEventListener('pageshow',sync)
      channel?.close()
    }
  }
}
