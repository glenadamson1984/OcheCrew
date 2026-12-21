import {subscriptions,report} from '../server/pro-report.mjs'
import {recentEvents} from '../server/pro-events.mjs'

export default async function proReport(req,res){
  res.setHeader('Cache-Control','private, no-store')
  const end=status=>res.status(status).end()
  if(req.method!=='POST')return end(405)
  const authorization=req.headers.authorization||''
  if(!/^Bearer [\w.-]+$/.test(authorization))return end(401)
  const key=process.env.OCHECREW_STRIPE_LIVE_KEY
  if(process.env.VERCEL_ENV!=='production'||!key?.startsWith('rk_live_'))return end(503)
  try{
    const auth=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:authorization.slice(7)})})
    if(!auth.ok)return end(401)
    const user=(await auth.json()).users?.[0]
    if(!user?.emailVerified||user.disabled||user.email?.toLowerCase()!=='info@ochecrew.com'||
      !/^[-\w]{1,128}$/.test(user.localId||''))return end(403)
    const admin=await fetch('https://firestore.googleapis.com/v1/projects/ochecrew/databases/(default)/documents/admins/'+user.localId,
      {headers:{authorization},cache:'no-store'})
    if(!admin.ok)return end(403)
    const now=Date.now()
    const connected=!!(process.env.BLOB_READ_WRITE_TOKEN&&process.env.OCHECREW_STRIPE_WEBHOOK_SECRET)
    const [plans,history]=await Promise.all([subscriptions(key).then(data=>report(data,now)).catch(()=>null),
      connected?recentEvents(now).catch(()=>null):null])
    return res.status(200).json({now,plans,history,connected})
  }catch{return end(503)}
}
