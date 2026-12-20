// Trusted publisher preparation only. No client endpoint or live writes.
// Commit the entire array in ONE Firestore commit. Never split it into batches.
// Future competitive results must come from a dedicated collection, not fixtures.
import {randomBytes} from 'node:crypto'
import {competitionPlan} from '../league/competition.mjs'

function value(x){
  if(x===null)return {nullValue:null}
  if(Array.isArray(x))return {arrayValue:{values:x.map(value)}}
  if(Number.isInteger(x))return {integerValue:String(x)}
  if(typeof x==='string')return {stringValue:x}
  throw Error('Invalid reservation field.')
}

export function prepareSeason(project,snapshot){
  const {seasonId,firstMonday,bestOf,event}=snapshot
  if(typeof project!=='string'||!/^[-a-z0-9]+$/.test(project)||
    typeof seasonId!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(seasonId)||/^__.*__$/.test(seasonId))
    throw Error('Invalid project or season ID.')
  if(!firstMonday||!Array.isArray(snapshot.ids)||snapshot.ids.length>30)
    throw Error('Choose a dated division of up to 30 players.')
  if(event!==undefined&&event!=='league'&&event!=='county-qualifier')throw Error('Unknown event.')
  const plan=competitionPlan(snapshot)
  if(event==='county-qualifier'&&plan.county===null)throw Error('Choose a qualifying county.')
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
