import {get,put,del,BlobPreconditionFailedError} from '@vercel/blob'
import {activities} from '../virtual-activity.mjs'
const lookup='https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY'
const root='https://firestore.googleapis.com/v1/projects/ochecrew/databases/(default)/documents/'
const valid=uid=>typeof uid==='string'&&/^[\w-]{1,128}$/.test(uid)
const path=uid=>'virtual-activity/'+uid+'.json'
const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Dublin'})

export function activityHandler(store){
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    const end=status=>res.status(status).end()
    if(req.method!=='POST')return end(405)
    const authorization=req.headers.authorization||''
    if(!/^Bearer [\w.-]+$/.test(authorization))return end(401)
    const {action,kind,uid}=req.body||{}
    if(action==='read'?!valid(uid):action!=='record'||typeof kind!=='string'||!Object.hasOwn(activities,kind))return end(400)
    try{
      const auth=await fetch(lookup,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({idToken:authorization.slice(7)}),signal:AbortSignal.timeout(5000)})
      if(!auth.ok)return end(401)
      const user=(await auth.json()).users?.[0]
      if(!user?.emailVerified||user.disabled||!valid(user.localId))return end(403)
      const check=()=>fetch(root+(action==='read'?'admins/':'players/')+user.localId+'?mask.fieldPaths=county',
        {headers:{authorization},cache:'no-store',signal:AbortSignal.timeout(5000)})
      if(!(await check()).ok)return end(403)
      const key=path(action==='read'?uid:user.localId)
      for(let attempt=0;attempt<3;attempt++){
        const saved=await store.get(key,{access:'private',useCache:false})
        if(saved&&(saved.statusCode!==200||!saved.blob.etag))return end(503)
        const data=saved?await new Response(saved.stream).json():{}
        if(action==='read')return res.status(200).json(data)
        const today=date.format(new Date())
        if(data[kind]===today)return end(204)
        try{
          await store.put(key,JSON.stringify({...data,[kind]:today}),{access:'private',addRandomSuffix:false,
            contentType:'application/json',...(saved?{ifMatch:saved.blob.etag}:{allowOverwrite:false})})
        }catch(error){
          if(error instanceof BlobPreconditionFailedError||!saved)continue
          throw error
        }
        if((await check()).status===404)await store.del(key)
        return end(204)
      }
      return end(503)
    }catch{return end(503)}
  }
}
export default activityHandler({get,put,del})
