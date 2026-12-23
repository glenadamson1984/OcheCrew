import {get,put,del,BlobPreconditionFailedError} from '@vercel/blob'

const lookup='https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY'

async function identify(token){
  const result=await fetch(lookup,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({idToken:token})
  })
  if(result.status>=500)throw Error('Authentication unavailable')
  if(result.ok)return (await result.json()).users?.[0]
}

// Only a verified Firebase identity can select the storage path.
export function handler(authenticate,store){
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    const reply=(code,data={})=>res.status(code).json(data)
    if(req.method!=='POST')return reply(405)
    const token=req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
    if(!token)return reply(401)
    try{
      const user=await authenticate(token)
      if(!user||user.disabled||!user.emailVerified||!user.localId||!/^[\w-]{1,128}$/.test(user.localId))return reply(403)
      const path='careers/'+user.localId+'.json'
      const {action,state,revision}=req.body||{}
      if(action==='read'){
        const saved=await store.get(path,{access:'private',useCache:false})
        if(!saved)return reply(200,{state:null,revision:null})
        if(saved.statusCode!==200||!saved.blob.etag)return reply(503)
        return reply(200,{state:await new Response(saved.stream).json(),revision:saved.blob.etag})
      }
      if(action==='delete'){
        await store.del(path)
        return reply(200)
      }
      if(action!=='write'||!Array.isArray(state?.results)||!Number.isInteger(state.season)||
        (revision!==null&&(typeof revision!=='string'||!/^"?[\w.-]{1,200}"?$/.test(revision))))return reply(400)
      const body=JSON.stringify(state)
      if(Buffer.byteLength(body)>1000000)return reply(413)
      if(body.includes('<'))return reply(400)
      try{
        const saved=await store.put(path,body,{
          access:'private',contentType:'application/json',addRandomSuffix:false,
          ...(revision===null?{allowOverwrite:false}:{ifMatch:revision})
        })
        return reply(200,{revision:saved.etag})
      }catch(error){
        if(error instanceof BlobPreconditionFailedError||/already exists/i.test(error.message))return reply(409)
        throw error
      }
    }catch{return reply(503)}
  }
}
export default handler(identify,{get,put,del})
