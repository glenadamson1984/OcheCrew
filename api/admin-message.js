import {JWT} from 'google-auth-library'
import {put} from '@vercel/blob'
import nodemailer from 'nodemailer'
import {validRecipient} from '../welcome-email.mjs'

const project='ochecrew'
const root='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/'
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)

// Use only a dedicated Firebase Auth reader. Never use a browser-supplied
// recipient, message body, service account endpoint or reply address.
async function recipient(uid){
  const {client_email,private_key}=JSON.parse(process.env.OCHECREW_AUTH_READER_JSON)
  if(!client_email||!private_key)throw Error('Missing reader')
  const client=new JWT({email:client_email,key:private_key,scopes:['https://www.googleapis.com/auth/identitytoolkit']})
  const {data}=await client.request({
    url:'https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup',
    method:'POST',data:{localId:[uid]},timeout:6000
  })
  return data.users?.find(user=>user.localId===uid)
}

async function claim(id){
  // Opaque, single-use marker only. No text, player ID or address.
  await put('admin-message-receipts/'+id+'.json','{}',{
    access:'private',allowOverwrite:false,addRandomSuffix:false
  })
}

async function deliver(to){
  const from='info@ochecrew.com'
  const mail=nodemailer.createTransport({host:'smtp.ionos.co.uk',port:465,secure:true,
    auth:{user:from,pass:process.env.MEMBER_SMTP_PASSWORD},connectionTimeout:8000,socketTimeout:10000})
  const result=await mail.sendMail({
    from:'OcheCrew <'+from+'>',to,
    subject:'You have unread messages in OcheCrew',
    text:'You have unread messages in OcheCrew.\n\nSign in to your Player area to read it and reply under “Message the league admin”.\nhttps://ochecrew.com/player.html\n\nMessages expire after 14 days. Please reply in OcheCrew to keep the conversation together.'
  })
  return result.accepted?.length===1
}

export function notificationHandler({lookup=recipient,reserve=claim,send=deliver,
  configured=()=>!!(process.env.OCHECREW_AUTH_READER_JSON&&process.env.MEMBER_SMTP_PASSWORD&&process.env.BLOB_READ_WRITE_TOKEN)}={}){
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
      if(fields?.kind?.stringValue!=='welcome'||!validId(sender)||!validId(room)||sender===room||
        !Number.isFinite(age)||age < -30000||age>300000)return end(403)
      if(!(await read('admins/'+sender)).ok)return end(403)
      if(!configured())return end(503)
      const user=await lookup(room)
      if(user?.localId!==room||user.disabled||user.emailVerified!==true||!validRecipient(user.email))return end(403)
      await reserve(id)
      return end(await send(user.email)?204:502)
    }catch{return end(502)}
  }
}
export default notificationHandler()
