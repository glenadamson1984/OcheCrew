import {seriesTable} from '../series.mjs'
import {confirmedLeg,invalidConfirmations,replayLeg} from '../score.mjs'
import {projection,countyCutoff} from './season.mjs'

// Read-only calculation for a single round robin. The caller must supply a
// trusted competitive schedule, including the exact result IDs authorised
// for that season. Never link invitations by matching names or dates.
export function confirmedStandings({phase,ids,fixtures,county,event},records,blocked=new Map()){
  if(phase!=='competitive')throw Error('Only competitive seasons have standings.')
  const roster=new Set(ids)
  if(roster.size!==ids.length||ids.some(id=>typeof id!=='string'||!id))
    throw Error('Invalid competition roster.')
  const matches=new Map(),pairs=new Set()
  for(const [i,{players,resultId,bestOf}] of fixtures.entries()){
    if(!Array.isArray(players)||players.length!==2||players[0]===players[1]||
      !players.every(id=>roster.has(id)))throw Error('Invalid fixture players.')
    const pair=JSON.stringify([...players].sort())
    if(pairs.has(pair))throw Error('Duplicate pairing in round robin.')
    pairs.add(pair)
    if(![1,3,5,7].includes(bestOf))throw Error('Unknown format.')
    if(resultId==null)continue
    const valid=bestOf===1?/^[A-Za-z0-9]{20}$/.test(resultId):
      new RegExp('^bo'+bestOf+'_[A-Za-z0-9]{20}$').test(resultId)
    if(typeof resultId!=='string'||!valid||matches.has(resultId))throw Error('Invalid or repeated result link.')
    matches.set(resultId,i)
  }
  const picks=new Map(),linkedIndex=new Map()
  const review=fixtures.map(f=>blocked.get(f.resultId)??(f.resultId?'Result missing':'No result linked'))
  const linked=records.filter(record=>{
    const key=record.id.replace(/_[1-7](?:_r[1-9]\d{0,3})?$/,'')
    const index=matches.get(key)
    if(index===undefined||blocked.has(key))return false
    const isSeriesLeg=key!==record.id
    if(isSeriesLeg!==(fixtures[index].bestOf>1))return false
    if(linkedIndex.has(record.id))throw Error('Duplicate result document.')
    linkedIndex.set(record.id,index)
    const data=record.data()
    if(!Array.isArray(data?.players)||data.players.length!==2||
      !Array.isArray(data.left)||data.left.length!==2||
      !Array.isArray(data.names)||data.names.length!==2)throw Error('Invalid result document.')
    return true
  })
  const table=seriesTable(linked)
  // Check the whole played sequence before counting its deciding leg.
  // A weekly match cannot also fill a tournament slot, even with a matching link.
  const conflicts=new Set()
  for(const record of linked){
    const i=linkedIndex.get(record.id)
    if(fixtures[i].bestOf>1&&!table.has(record.id))continue
    const m=record.data()
    if(m.weeklyId!=null||m.weekOf!=null){
      conflicts.add(i)
      review[i]='Weekly fixture excluded'
    }
  }
  for(const record of linked){
    const series=table.get(record.id)
    const i=linkedIndex.get(record.id)
    if(conflicts.has(i))continue
    if(fixtures[i].bestOf>1){
      if(review[i]==='Result missing')review[i]='Series incomplete'
      // Discard superseded attempts and legs outside the played sequence.
      // Keep the unfinished leg so reviewers can tell what blocks the result.
      if(!series)continue
    }
    const m=record.data()
    if(!m.players.every(id=>fixtures[i].players.includes(id))||m.players[0]===m.players[1]){
      review[i]='Players do not match'
      continue
    }
    if(!confirmedLeg(m)){
      const score=replayLeg(m)
      let reason='Not finished'
      if(m.status==='cancelled')reason='Cancelled'
      else if(score.error&&(m.status==='accepted'||m.left.includes(0)))reason='Check visit totals'
      else if(m.status==='accepted'&&invalidConfirmations(m))reason='Check result confirmations'
      else if(score.winner>=0)reason='Waiting for confirmation'
      review[i]=series?'Leg '+series.number+' · '+reason:reason
      continue
    }
    if(series&&!series.winnerId)continue
    // The deciding leg winner wins the series, even with identical aliases.
    picks.set(i,series?.winnerId??m.players[m.left.indexOf(0)])
    review[i]='Counted'
  }
  const rows=projection(ids,fixtures,picks)
  const outstanding=fixtures.length-picks.size
  const complete=ids.length>=2&&!outstanding&&pairs.size===ids.length*(ids.length-1)/2
  const local=Number.isInteger(county)&&county>=0&&county<32
  const winners=fixtures.map((_,i)=>picks.get(i)??null)
  return {rows,outstanding,complete,review,winners,cutoff:event==='county-qualifier'&&local&&complete?countyCutoff(rows):null}
}
