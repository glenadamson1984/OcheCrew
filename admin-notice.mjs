// Chat is already committed. Notification errors must never prompt another send.
export async function notifyPlayer(user,messageId){
  try{
    const token=await user.getIdToken()
    const response=await fetch('/api/admin-message',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({messageId}),keepalive:true,signal:AbortSignal.timeout(15000)
    })
    if(response.status===204)return 'Message sent. Email alert accepted by the mail server. Inbox delivery is unconfirmed.'
    if(response.status===424)return 'Message sent in OcheCrew only. Email alerts can start after the player next opens their verified Player area.'
    if(response.status===503)return 'Message sent in OcheCrew only. Email alerts need server setup.'
  }catch{}
  return 'Message sent in OcheCrew. Email alert unconfirmed. Do not resend the chat.'
}
