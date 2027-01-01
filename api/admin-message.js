import {addressBook} from '../alert-address.mjs'
import {put} from '@vercel/blob'
import nodemailer from 'nodemailer'
import {validRecipient} from '../welcome-email.mjs'

const project='ochecrew'
const root='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/'
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)

async function claim(id){
  // Opaque, single-use marker only. No text, player ID or address.
  await put('admin-message-receipts/'+id+'.json','{}',{
    access:'private',allowOverwrite:false,addRandomSuffix:false
  })
}

async function deliver(to,toAdmin,id){
  const from='info@ochecrew.com'
  const mail=nodemailer.createTransport({host:'smtp.ionos.co.uk',port:465,secure:true,
    auth:{user:from,pass:process.env.MEMBER_SMTP_PASSWORD},connectionTimeout:8000,socketTimeout:10000})
  const result=await mail.sendMail({
    from:'OcheCrew <'+from+'>',to,
    subject:toAdmin?'New player message in OcheCrew admin chat':'You have unread messages in OcheCrew',
    text:toAdmin?
      'A player sent a message in welcome chat. Sign in as a league admin to open the conversation and reply.\n\nhttps://ochecrew.com/admin.html#welcome-'+id+'\n\nMessages expire after 14 days.':
      'You have unread messages in OcheCrew.\n\nSign in to your Player area to read them and reply under “Message the league admin”.\nhttps://ochecrew.com/player.html#welcomeChat\n\nMessages expire after 14 days. Please reply in OcheCrew to keep the conversation together.'
  })
  return result.accepted?.length===1
}

export function notificationHandler({lookup=addressBook().lookup,reserve=claim,send=deliver,
  configured=()=>!!(process.env.MEMBER_SMTP_PASSWORD&&process.env.BLOB_READ_WRITE_TOKEN)}={}){
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    const end=status=>res.status(status).end()
    if(req.method!=='POST')return end(405)
    const authorization=req.headers.authorization||''
    if(!/^Bearer [\w.-]+$/.test(authorization))return end(401)
    const id=req.body?.messageId
    if(typeof id!=='string'||!/^\w{20}$/.test(id))return end(400)
    const read=path=>fetch(root+path,{headers:{authorization},cache:'no-store',signal:AbortSignal.timeout(6000)})
    try{
      // Firestore permits reading this index only in an accessible room.
      // The admin document can be read only by its own verified account.
      const entry=await read('chatIndex/'+id)
      if(!entry.ok)return end(403)
      const {fields}=await entry.json()
      const sender=fields?.sender?.stringValue,room=fields?.room?.stringValue
      const age=Date.now()-Date.parse(fields?.sent?.timestampValue)
      if(fields?.kind?.stringValue!=='welcome'||!validId(sender)||!validId(room)||
        !Number.isFinite(age)||age < -30000||age>300000)return end(403)
      // The room owner writes as the player. Direct profile reads are owner-only,
      // even though admins may list profiles. Mask out the profile contents.
      const toAdmin=sender===room
      const identity=toAdmin?'players/'+sender+'?mask.fieldPaths=county':'admins/'+sender
      if(!(await read(identity)).ok)return end(403)
      if(!configured())return end(503)
      let to
      if(toAdmin){
        to=process.env.MEMBER_ALERT_TO
        if(!validRecipient(to))return end(503)
      }else{
        const user=await lookup(room)
        if(!user)return end(424)
        if(user.localId!==room||user.disabled||user.emailVerified!==true||!validRecipient(user.email))return end(403)
        to=user.email
      }
      await reserve(id)
      return end(await send(to,toAdmin,id)?204:502)
    }catch{return end(502)}
  }
}
export default notificationHandler()
