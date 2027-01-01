import test from 'node:test'
import assert from 'node:assert/strict'
import {invitationAccess} from './invitations.mjs'
import {activityHandler} from '../api/virtual-activity.js'
import {activityReporter,activityLines} from '../virtual-activity.mjs'

test('only approved players and hosts can start invitations, failing closed on unavailable status',async()=>{
  for(const [group,access] of [['admins','admin'],['approvals','approved'],['','pending']])
    assert.equal(await invitationAccess(async name=>name===group),access)
  assert.equal(await invitationAccess(async()=>{throw Error()}),'unknown')
})
test('only own activity dates are recorded, reads restricted to admins and no raw data accepted',async t=>{
  const rows=new Map()
  let admin=false,verified=true
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('accounts:lookup'))return Response.json({users:[{localId:'self',emailVerified:verified}]})
    assert.match(url,/\/(players|admins)\/self\?/)
    return new Response(null,{status:url.includes('/admins/')&&!admin?403:200})
  })
  const handler=activityHandler({
    async get(path){if(rows.has(path))return {stream:rows.get(path),blob:{etag:'revision'},statusCode:200}},
    async put(path,body,opts){
      assert.equal(opts.access,'private')
      assert.equal(opts.ifMatch,rows.has(path)?'revision':undefined)
      rows.set(path,body)
    }
  })
  const run=body=>handler({method:'POST',headers:{authorization:'Bearer mock'},body},
    {setHeader(){},status:code=>({end:()=>code,json:data=>data})})
  assert.equal(await run({action:'record',kind:'constructor'}),400)
  assert.equal(await run({action:'read',uid:'self'}),403)
  assert.equal(rows.size,0)
  for(const kind of ['quick','training','quick'])
    assert.equal(await run({action:'record',kind,uid:'other',score:33,date:'2000-01-01'}),204)
  assert.deepEqual([...rows.keys()],['virtual-activity/self.json'])
  admin=true
  const data=await run({action:'read',uid:'self'})
  assert.deepEqual(Object.keys(data),['quick','training'])
  assert.equal(activityLines(data).length,2)
  assert.notEqual(data.quick,'2000-01-01')
  verified=false
  assert.equal(await run({action:'read',uid:'self'}),403)
})
test('guest play, account changes and repeated completions do not leak activity',async t=>{
  let watch
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true}})
  const user={emailVerified:true,getIdToken:async()=>'mock'}
  const guest=activityReporter(fn=>watch=fn)
  watch(null)
  await guest('drill')
  watch(user)
  await guest('drill')
  const report=activityReporter(fn=>watch=fn)
  watch(user)
  await report('drill')
  await report('drill')
  const pending=report('quick')
  watch(null)
  await pending
  assert.deepEqual(calls,[{action:'record',kind:'drill'}])
})

test('county and pool discovery require approved listings except for admins',async()=>{
  const {directoryFilters,directoryPeople}=await import('./invitations.mjs')
  const where=(...args)=>args
  const county=['county','==',0],listed=['listed','==',true]
  assert.deepEqual(directoryFilters(where,0),[county,listed])
  assert.deepEqual(directoryFilters(where,null),[listed])
  assert.deepEqual(directoryFilters(where,0,true),[county])
  assert.deepEqual(directoryFilters(where,null,true),[])
  const entries=[true,false,undefined,'true'].map((listed,id)=>({id,data:()=>({listed})}))
  assert.deepEqual([...directoryPeople(entries).keys()],[0])
  assert.equal(directoryPeople(entries,true).size,4)
})
