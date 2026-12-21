// Trusted publisher preparation only. No client endpoint or live writes.
// Commit the entire array in ONE Firestore commit. Never split it into batches.
// Future competitive results must come from a dedicated collection, not fixtures.
import {randomBytes} from 'node:crypto'
import {competitionPlan,reviewCompetition} from '../league/competition.mjs'

function value(x){
  if(x===null)return {nullValue:null}
  if(Array.isArray(x))return {arrayValue:{values:x.map(value)}}
  if(Number.isInteger(x))return {integerValue:String(x)}
  if(typeof x==='string')return {stringValue:x}
  throw Error('Invalid reservation field.')
}

function checkedPlan(project,snapshot){
  const {seasonId,firstMonday,event}=snapshot
  if(typeof project!=='string'||!/^[-a-z0-9]+$/.test(project)||
    typeof seasonId!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(seasonId)||/^__.*__$/.test(seasonId))
    throw Error('Invalid project or season ID.')
  if(!firstMonday||!Array.isArray(snapshot.ids)||snapshot.ids.length>30)
    throw Error('Choose a dated division of up to 30 players.')
  if(event!==undefined&&event!=='league'&&event!=='county-qualifier')throw Error('Unknown event.')
  const plan=competitionPlan(snapshot)
  if(event==='county-qualifier'&&plan.county===null)throw Error('Choose a qualifying county.')
  return plan
}

export function prepareSeason(project,snapshot){
  const {seasonId,firstMonday,bestOf,event}=snapshot
  const plan=checkedPlan(project,snapshot)
  const root='projects/'+project+'/databases/(default)/documents/'
  function create(path,data){
    const fields=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,value(v)]))
    return {update:{name:root+path,fields},currentDocument:{exists:false}}
  }
  const season={seasonId,phase:plan.phase,ids:plan.ids,county:plan.county,
    firstMonday,bestOf,event:event??'league',slots:plan.fixtures.length}
  const writes=[create('competitiveSeasons/'+seasonId,season)]
  for(const {slot,players,monday} of plan.fixtures){
    const resultId=(bestOf===1?'':'bo'+bestOf+'_')+randomBytes(10).toString('hex')
    writes.push(create('competitiveReservations/'+resultId,{seasonId,slot,players,monday,bestOf,resultId}))
  }
  if(new Set(writes.map(w=>w.update.name)).size!==writes.length)throw Error('Duplicate reservation.')
  return {writes}
}

// Consume trusted Firestore REST documents only. A scored leg cannot supply
// its own start evidence. The publisher must stamp the reservation at first visit.
function decode(field){
  if('stringValue' in field)return field.stringValue
  if('integerValue' in field)return Number(field.integerValue)
  if('nullValue' in field)return null
  if('arrayValue' in field)return (field.arrayValue.values??[]).map(decode)
  if('timestampValue' in field)return Date.parse(field.timestampValue)
  if('booleanValue' in field)return field.booleanValue
  throw Error('Unsupported competition field.')
}

export function reviewReservedSeason(project,seasonId,seasonDoc,reservations,results){
  const root='projects/'+project+'/databases/(default)/documents/'
  function read(doc,collection,id){
    if(typeof id!=='string'||!id||id.includes('/')||doc.name!==root+collection+'/'+id)
      throw Error('Unexpected competition document.')
    return Object.fromEntries(Object.entries(doc.fields).map(([key,field])=>[key,decode(field)]))
  }
  const snapshot=read(seasonDoc,'competitiveSeasons',seasonId)
  const plan=checkedPlan(project,snapshot)
  if(snapshot.seasonId!==seasonId||snapshot.slots!==plan.fixtures.length||reservations.length!==snapshot.slots)
    throw Error('Incomplete or mismatched season.')
  const links=reservations.map(doc=>{
    const link=read(doc,'competitiveReservations',doc.fields.resultId?.stringValue)
    if(!doc.fields.startedAt?.timestampValue)delete link.startedAt
    return link
  })
  const allowed=new Set(links.map(link=>link.resultId))
  const seen=new Set()
  const records=results.map(doc=>{
    const id=doc.name.split('/').at(-1)
    const data=read(doc,'competitiveResults',id)
    let key=id
    if(snapshot.bestOf!==1){
      const leg=/^(bo[357]_[A-Za-z0-9]{20})_([1-7])(?:_r[1-9]\d{0,3})?$/.exec(id)
      if(!leg||Number(leg[2])>snapshot.bestOf)throw Error('Invalid competitive leg reference.')
      key=leg[1]
    }
    if(!allowed.has(key)||data.seasonId!==seasonId||'weeklyId' in data||'weekOf' in data)
      throw Error('Unexpected result source.')
    if(seen.has(id))throw Error('Duplicate competitive result.')
    seen.add(id)
    return {id,data:()=>data}
  })
  return reviewCompetition(snapshot,links,records)
}
