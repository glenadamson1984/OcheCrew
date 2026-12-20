import {confirmedLeg} from '../score.mjs'
export const colours=['Red','Blue','Green']
const levels=['League player','Pub player','New player']
function bands(players){
  const bins=colours.map(()=>[])
  for(const player of players){
    const index=levels.indexOf(player.level)
    if(index<0)throw Error('Check the experience level for each player before creating divisions.')
    bins[index].push(player)
  }
  return bins
}
// Use only approved opt-ins. Never pool private availability in the public directory.
export const introduction='Introduction League'
export const divisionThreshold=30
export function launchGroups(players,divided=false){
  const sorted=[...players].sort((a,b)=>a.uid<b.uid?-1:a.uid>b.uid?1:0)
  const groups=[]
  if(!divided)return sorted.length?[{name:introduction,players:sorted}]:[]
  // County is a separate ranking. Weekly opponents come from across Ireland.
  const pool=bands(sorted).map((players,i)=>({name:colours[i],players,i})).filter(t=>t.players.length)
  // Combine adjacent small groups for placement only. Prefer another lone player on a tie.
  while(pool.length>1&&pool.some(t=>t.players.length===1)){
    const single=pool.find(t=>t.players.length===1)
    pool.splice(pool.indexOf(single),1)
    const nearest=[...pool].sort((a,b)=>Math.abs(a.i-single.i)-Math.abs(b.i-single.i)||a.players.length-b.players.length)[0]
    nearest.players.push(...single.players)
    nearest.name='Mixed placement'
  }
  for(const {name,players} of pool)groups.push({name,players})
  return groups
}
// Match the county and pool checks used when creating an invitation.
export function welcomeBarrier(hostCounty,guestCounty,hostOpted,guestOpted){
  if(!Number.isInteger(hostCounty))return 'Save your own player profile before arranging a welcome leg.'
  if(hostCounty===guestCounty||hostOpted&&guestOpted)return ''
  if(!guestOpted)return 'This player chose county only. They can still play local friendlies. Use welcome chat to explain that both players must opt in for a cross-county invitation.'
  return 'This player is in another county. Join the all-island pool in your own player profile, then refresh this page to arrange the leg.'
}

export function welcomeOpponent(fixture,reviewer){
  if(fixture?.weeklyId!=null||fixture?.weekOf!=null||!confirmedLeg(fixture)||!fixture.players.includes(reviewer))return null
  return fixture.players.find(id=>id!==reviewer)
}

export function welcomeCandidate(record,reviewer,now){
  if(!record||!/^[A-Za-z0-9]{20}$/.test(record.id))return null
  const match=record.data(),at=match?.at?.toMillis?.()
  if(!Number.isFinite(at)||at>now)return null
  return welcomeOpponent(match,reviewer)
}

// A second reviewer may have approved the player while this panel was open.
export async function approveReviewedLeg(tx,approval,selected,reviewer,player,now){
  const current=await tx.get(selected.ref)
  if(current.id!==selected.id||welcomeCandidate(current,reviewer,now)!==player||
    !current.data().at.isEqual(selected.data().at)||
    JSON.stringify(current.data().visits)!==JSON.stringify(selected.data().visits)||
    JSON.stringify(current.data().players)!==JSON.stringify(selected.data().players))
    throw Error('Welcome leg changed')
  if((await tx.get(approval)).exists())throw Error('Already approved')
  tx.set(approval,{fixture:selected.id,reviewer})
}

// A completed single round robin gives two points per fixture. Even the
// bottom k players must share the points from all their games together.
export function finalTable(rows){
  if(!Array.isArray(rows)||rows.length<2)return false
  const seen=new Set()
  let total=0
  for(let k=1;k<=rows.length;k++){
    const row=rows[rows.length-k]
    if(!row||row.id==null||row.id===''||seen.has(row.id)||row.played!==rows.length-1||
      !Number.isSafeInteger(row.points)||row.points%2!==0||
      (k>1&&row.points<rows[rows.length-k+1].points)||
      (row.won!==undefined&&row.won!==row.points/2)||
      (row.lost!==undefined&&row.lost!==row.played-row.points/2))return false
    seen.add(row.id)
    total+=row.points
    if(total<k*(k-1))return false
  }
  return total===rows.length*(rows.length-1)
}

// Read-only, one place each way. A tie elsewhere does not block an exchange.
export function divisionMoves(names,tables){
  const moves=[]
  for(const upper of names){
    const tier=colours.findIndex(c=>upper===c||upper.endsWith(' · '+c))
    if(tier<0||tier===colours.length-1)continue
    const lower=upper.slice(0,-colours[tier].length)+colours[tier+1]
    if(!names.includes(lower))continue
    const high=tables.get(upper),low=tables.get(lower)
    const pair={upper,lower}
    if(!finalTable(high)||!finalTable(low))moves.push({...pair,status:'Awaiting both final tables'})
    else if(high.at(-1).points===high.at(-2).points||low[0].points===low[1].points)
      moves.push({...pair,status:'Tied place · Review required'})
    else moves.push({...pair,up:low[0].id,down:high.at(-1).id})
  }
  return moves
}

// Apply both exchanges to the original tables so nobody jumps two divisions.
export function nextDivisions(names,tables){
  const moves=divisionMoves(names,tables)
  if(!moves.length||moves.some(m=>m.status))return null
  const destination=new Map(),seen=new Set()
  for(const {up,down,upper,lower} of moves){
    destination.set(up,upper)
    destination.set(down,lower)
  }
  const draft=new Map(names.map(name=>[name,[]]))
  for(const name of names){
    const rows=tables.get(name)
    if(!finalTable(rows))return null
    for(const {id,played} of rows){
      if(!id||seen.has(id)||played!==rows.length-1)return null
      seen.add(id)
      draft.get(destination.get(id)??name).push(id)
    }
  }
  return Array.from(draft,([name,ids])=>({name,ids}))
}
