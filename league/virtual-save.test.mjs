import test from 'node:test'
import assert from 'node:assert/strict'
import {handler} from '../api/virtual-save.js'

const data=new Map()
const store={
  async get(path,opts){
    assert.equal(opts.useCache,false)
    const entry=data.get(path)
    return entry?{blob:entry,statusCode:200,stream:entry.body}:null
  },
  async put(path,body,opts){
    assert.equal(opts.access,'private')
    assert.equal(opts.addRandomSuffix,false)
    if(data.has(path)?opts.ifMatch!==data.get(path).etag:opts.allowOverwrite!==false)throw Error('Already exists')
    const value={body,etag:'version-'+(data.get(path)?.etag||'first')}
    data.set(path,value)
    return value
  },
  async del(path){data.delete(path)}
}
const api=handler(async token=>({localId:token,emailVerified:token!=='unverified',disabled:token==='disabled'}),store)
async function send(token,action='read',revision=null,season=1){
  let status
  return api({method:'POST',headers:{authorization:token?'Bearer '+token:''},
    body:{action,revision,uid:'alice',state:{season,results:[]}}},
    {setHeader:(k,v)=>assert.match(v,/no-store/),status(code){status=code;return this},json(body){return {status,...body}}})
}
test('career access requires a verified active identity',async()=>{
  assert.equal((await send(null)).status,401)
  for(const token of ['unverified','disabled','../alice'])assert.equal((await send(token,'write')).status,403)
})
test('private saves reject stale writes, duplicate creation and wildcard revisions',async()=>{
  const first=await send('alice','write')
  assert.equal(first.status,200)
  assert.equal((await send('bob')).state,null)
  assert.equal((await send('alice','write')).status,409)
  assert.equal((await send('alice','write','*')).status,400)
  assert.equal((await send('alice','write',first.revision,2)).status,200)
  assert.equal((await send('alice','write',first.revision,3)).status,409)
  await send('bob','delete')
  assert.equal((await send('alice')).state.season,2)
  await send('alice','delete')
  assert.equal((await send('alice')).state,null)
})
