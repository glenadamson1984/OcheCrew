const key='AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY'
import {get,put,del} from '@vercel/blob'
import {validRecipient} from './welcome-email.mjs'

const day=86400000
const path=uid=>'admin-message-addresses/'+uid+'.json'
const privateRead={access:'private',useCache:false}

export function addressBook(store={get,put,del}){
  async function read(uid){
    const result=await store.get(path(uid),privateRead)
    if(!result)return
    if(result.statusCode!==200)throw Error('Address unavailable')
    return new Response(result.stream).json()
  }
  return {
    async lookup(uid){
      const saved=await read(uid)
      if(!saved||!Number.isFinite(saved.checked)||Date.now()-saved.checked>30*day)return
      return {localId:uid,emailVerified:true,email:saved.email}
    },
    async sync(req,res){
      res.setHeader('Cache-Control','private, no-store')
      const end=status=>res.status(status).end()
      if(req.method!=='POST')return end(405)
      const authorization=req.headers.authorization||''
      if(!/^Bearer [\w.-]+$/.test(authorization))return end(401)
      try{
        // Only the signed-in account can bind or clear its own address.
        const auth=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+key,{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({idToken:authorization.slice(7)}),signal:AbortSignal.timeout(6000)
        })
        if(!auth.ok)return end(auth.status>=500?502:401)
        const user=(await auth.json()).users?.[0]
        const uid=user?.localId
        if(!uid||!/^[-\w]{1,128}$/.test(uid)||user.disabled)return end(403)
        if(req.body?.action==='remove'||!user.emailVerified||!validRecipient(user.email)){
          if(req.body?.action==='remove')await store.del('virtual-activity/'+uid+'.json')
          await store.del(path(uid))
          return end(req.body?.action==='remove'?204:403)
        }
        const profile=()=>fetch('https://firestore.googleapis.com/v1/projects/ochecrew/databases/(default)/documents/players/'+uid+'?mask.fieldPaths=county',
          {headers:{authorization},cache:'no-store',signal:AbortSignal.timeout(6000)})
        if(!(await profile()).ok)return end(403)
        const old=await read(uid)
        if(old?.email===user.email&&Date.now()-old.checked<day)return end(204)
        await store.put(path(uid),JSON.stringify({email:user.email,checked:Date.now()}),{
          access:'private',allowOverwrite:true,addRandomSuffix:false,contentType:'application/json'
        })
        // A concurrent account deletion may have removed the profile during the write.
        if((await profile()).status===404)await store.del(path(uid))
        return end(204)
      }catch{return end(502)}
    }
  }
}
