// Run against a fresh local emulator loaded with firestore.rules only.
import assert from 'node:assert/strict'
const host=process.env.FIRESTORE_EMULATOR_HOST
assert.match(host||'',/^127\.0\.0\.1:\d+$/)
const base='http://'+host+'/v1/projects/demo-ochecrew/databases/(default)/documents/'
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
function field(value){
  if(value instanceof Date)return {timestampValue:value.toISOString()}
  if(Array.isArray(value))return {arrayValue:{values:value.map(field)}}
  return typeof value==='number'?{integerValue:String(value)}:{stringValue:value}
}
async function write(path,data,uid,status=200){
  const token=uid?encode({alg:'none',typ:'JWT'})+'.'+encode({sub:uid,user_id:uid,email_verified:true,aud:'demo-ochecrew',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})+'.':'owner'
  const fields=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,field(v)]))
  const result=await fetch(base+path,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields})})
  assert.equal(result.status,status,path+' '+await result.text())
}
for(const id of ['host','new','one','two'])await write('members/'+id,{county:1,alias:id})
await write('admins/host',{role:'admin'})
for(const id of ['one','two'])await write('approvals/'+id,{reviewer:'host'})
const invite=(a,b)=>({players:[a,b],names:[a,b],at:new Date(Date.now()+3600000),alternatives:[],left:[501,501],status:'invited',visits:[],confirmed:[]})
await write('fixtures/early',invite('new','one'),'new',403)
await write('fixtures/earlyHost',invite('new','host'),'new',403)
await write('fixtures/reverse',invite('one','new'),'one',403)
await write('fixtures/bo3_abcdefghijklmnopqrst_1',invite('host','new'),'host',403)
await write('fixtures/friendly',invite('one','two'),'one')
const welcome=invite('host','new')
await write('fixtures/welcome',welcome,'host')
await write('fixtures/welcome',{...welcome,status:'accepted'},'new')
for(const target of ['one','host']){
  const old=invite('new',target)
  await write('fixtures/old'+target,old)
  await write('fixtures/old'+target,{...old,status:'accepted'},target,target==='host'?200:403)
  await write('fixtures/old'+target,{...old,status:'cancelled'},'new')
}
console.log('Invitation checks passed')
