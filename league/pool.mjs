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
export function launchGroups(players){
  const sorted=[...players].sort((a,b)=>a.uid<b.uid?-1:a.uid>b.uid?1:0)
  const groups=[]
  const remaining=new Set(sorted)
  if(sorted.length>100){
    for(let county=0;county<32;county++){
      const local=sorted.filter(p=>p.county===county)
      if(local.length<8)continue
      const tiers=bands(local)
      if(tiers.some(t=>t.length<2))continue
      const rest=sorted.filter(p=>remaining.has(p)&&p.county!==county)
      if(bands(rest).some(t=>t.length===1))continue
      tiers.forEach((players,i)=>groups.push({county,name:colours[i],players}))
      local.forEach(p=>remaining.delete(p))
    }
  }
  const pool=bands([...remaining]).map((players,i)=>({name:colours[i],players,i})).filter(t=>t.players.length)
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
export function welcomeOpponent(fixture,reviewer){
  if(!confirmedLeg(fixture)||!fixture.players.includes(reviewer))return null
  return fixture.players.find(id=>id!==reviewer)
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
    const complete=rows=>rows?.length>=2&&rows.every(r=>r.played===rows.length-1)
    const pair={upper,lower}
    if(!complete(high)||!complete(low))moves.push({...pair,status:'Awaiting both final tables'})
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
    if(!rows||rows.length<2)return null
    for(const {id,played} of rows){
      if(!id||seen.has(id)||played!==rows.length-1)return null
      seen.add(id)
      draft.get(destination.get(id)??name).push(id)
    }
  }
  return Array.from(draft,([name,ids])=>({name,ids}))
}
