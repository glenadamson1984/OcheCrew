import nodemailer from 'nodemailer'
import {welcomeEmail,validRecipient} from '../welcome-email.mjs'
const project='ochecrew'
const root='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/'
const key='AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY'
export default async function notify(req,res){
  res.setHeader('Cache-Control','no-store')
  const finish=status=>res.status(status).end()
  const {MEMBER_SMTP_PASSWORD:pass,MEMBER_ALERT_TO:to}=process.env
  if(req.method==='HEAD')return finish(pass&&to?204:503)
  if(req.method!=='POST')return finish(405)
  const authorization=req.headers.authorization||''
  if(!/^Bearer [\w.-]+$/.test(authorization))return finish(401)
  if(!pass||!to)return finish(503)
  try{
    const lookup=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+key,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:authorization.slice(7)})
    })
    if(!lookup.ok)return finish(lookup.status>=500||lookup.status===429?502:401)
    const user=(await lookup.json()).users?.[0]
    if(!user?.emailVerified||user.disabled||!/^[-\w]{1,128}$/.test(user.localId))return finish(403)
    const headers={authorization,'Content-Type':'application/json'}
    const check=req.headers['x-ochecrew-check']
    if(check&&!['smtp','welcome'].includes(check))return finish(400)
    const checking=!!check
    if(check!=='smtp'&&!validRecipient(user.email))return finish(403)
    const profile=await fetch(root+(checking?'admins/':'members/')+user.localId,{headers})
    if(!profile.ok)return finish(profile.status>=500||profile.status===429?502:403)
    if(!checking){
      const member=await profile.json()
      const joined=Date.parse(member.createTime)
      if(!Number.isFinite(joined)||Date.now()-joined>86400000)return finish(204)
    }
    const from='info@ochecrew.com'
    const mail=nodemailer.createTransport({host:'smtp.ionos.co.uk',port:465,secure:true,
      auth:{user:from,pass},connectionTimeout:8000,socketTimeout:10000})
    // Check credentials before spending the one-time claim.
    await mail.verify()
    if(check==='smtp')return finish(204)
    if(check==='welcome'){
      await mail.sendMail(welcomeEmail(user.email))
      console.info('ochecrew_email',{kind:'welcome_test',outcome:'smtp_accepted'})
      return finish(204)
    }
    // Only the first request can claim this UID. Never use a client-supplied recipient or body.
    const claim=await fetch(root+'joinAlerts?documentId='+user.localId,{
      method:'POST',headers,body:JSON.stringify({fields:{claimed:{booleanValue:true}}})
    })
    if(claim.status===409)return finish(204)
    if(!claim.ok)return finish(claim.status>=500||claim.status===429?502:403)
    const messages=[
      {kind:'admin_alert',message:{from,to,subject:'OcheCrew · New verified player',
        text:'A new verified player joined OcheCrew. Review your welcome matches at https://ochecrew.com/admin.html'}},
      {kind:'player_welcome',message:welcomeEmail(user.email)}
    ]
    // Attempt both independently; one delivery failure must not suppress the other.
    const deliveries=await Promise.allSettled(messages.map(({message})=>Promise.resolve().then(()=>mail.sendMail(message))))
    deliveries.forEach((delivery,i)=>{
      const result={kind:messages[i].kind,outcome:delivery.status==='fulfilled'?'smtp_accepted':'smtp_failed'}
      if(delivery.status==='fulfilled')console.info('ochecrew_email',result)
      else console.error('ochecrew_email',result)
    })
    return finish(deliveries.every(d=>d.status==='fulfilled')?204:502)
  }catch{
    console.error('ochecrew_email',{outcome:'request_failed'})
    return finish(502)
  }
}
