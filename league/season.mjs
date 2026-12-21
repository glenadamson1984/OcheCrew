import {launchGroups,introduction,finalTable} from './pool.mjs'
import {confirmedLeg} from '../score.mjs'
import {countyRound} from './round.mjs'
import {completedWeekly} from './activity.mjs'

export function weekOffset(monday,weeks){
  const date=new Date(monday+'T00:00:00Z')
  if(!Number.isInteger(weeks)||date.getUTCDay()!==1||date.toISOString().slice(0,10)!==monday)
    throw Error('Choose a Monday and a whole round number.')
  date.setUTCDate(date.getUTCDate()+weeks*7)
  return date.toISOString().slice(0,10)
}

// Store only group membership on the private admin round, never an availability snapshot.
export function seedGroups(players,divided=false){
  return launchGroups(players,divided).map(g=>({name:g.name,ids:g.players.map(p=>p.uid)}))
}

// Draw history describes assignments only. It cannot establish attendance or results.
export function recentPairings(weekOf,pairs,byes,history){
  const weeks=new Set([1,2,3,4].map(n=>weekOffset(weekOf,-n)))
  const key=players=>JSON.stringify([...players].sort())
  const paired=new Map(),rested=new Map()
  for(const record of history){
    if(record?.mode!=='intro'||!weeks.has(record.weekOf))continue
    for(const {players} of record.games){
      const id=key(players)
      if(!paired.has(id)||paired.get(id)<record.weekOf)paired.set(id,record.weekOf)
    }
    for(const id of record.byes)
      if(!rested.has(id)||rested.get(id)<record.weekOf)rested.set(id,record.weekOf)
  }
  const repeats=new Map()
  for(const pair of pairs){
    const last=paired.get(key(pair.players))
    if(last)repeats.set(pair,last)
  }
  return {repeats,rests:byes.filter(id=>rested.has(id)).map(id=>({id,last:rested.get(id)}))}
}

// Rebuild the introduction draw every week so new arrivals need not wait for a season.
export function introductionDraw(group,previous,options){
  const recent=previous.filter(r=>r?.mode==='intro')
  const same=recent[0]
  const last=same?.seeds?.[0]
  if(last?.name===introduction&&JSON.stringify(last.ids)===JSON.stringify(group.active))
    return (same.rotation%group.rounds)+1
  const lastSeen=new Map(),rested=new Map(),paired=new Set()
  const pairKey=game=>JSON.stringify([...game.players].sort())
  for(const [age,record] of recent.entries()){
    for(const game of record.games){
      const key=pairKey(game)
      if(!lastSeen.has(key))lastSeen.set(key,age)
      for(const id of game.players)paired.add(id)
    }
    for(const id of record.byes)rested.set(id,(rested.get(id)||0)+1)
  }
  // A changing roster can otherwise leave a new player waiting behind everyone
  // who has already had a bye. Preserve the normal rotation for stable rosters.
  let best=1,lowest
  for(let i=1;i<=group.rounds;i++){
    const {fixtures,byes}=schedule(group,i,options)
    // Newest draw first. Prefer older rematches when equally playable draws
    // have the same number of repeat opponents.
    const repeats=fixtures.map(g=>lastSeen.get(pairKey(g))).filter(age=>age!==undefined)
    const bye=byes[0]
    const cost=[
      Number(Boolean(bye&&same?.byes.includes(bye))),
      Number(!!bye&&!paired.has(bye)),
      rested.get(bye)||0,
      repeats.filter(age=>age===0).length,
      repeats.length,
      fixtures.filter(g=>g.suggestedHour===null).length,
      ...recent.slice(1).map((_,index)=>repeats.filter(age=>age===index+1).length),
      // Break remaining ties by giving more pairs a backup before adding third choices.
      -fixtures.filter(g=>g.alternatives?.length>=1).length,
      -fixtures.filter(g=>g.alternatives?.length>=2).length
    ]
    const difference=lowest?cost.findIndex((value,index)=>value!==lowest[index]):-1
    if(!lowest||(difference>=0&&cost[difference]<lowest[difference])){best=i;lowest=cost}
  }
  return best
}

// Later rounds can be explored with today's pool, but publishing must never
// silently reseed a cycle when its opening week is missing or incomplete.
export function reviewOpening(start,round,saved,previous){
  if(round===1&&previous?.mode==='divisions'){
    const next=Number.isInteger(previous.round)&&previous.round>0&&previous.round<999?
      ' To continue the previous cycle, check whether round '+(previous.round+1)+' is due.':''
    return {fixed:false,warning:'',restart:'Round 1 starts a new division cycle using the current roster.'+next}
  }
  if(round===1)return {fixed:false,warning:''}
  if(saved?.mode==='intro')throw Error('Start the ability divisions with round 1. Introduction weeks have their own draw.')
  if(saved&&(saved.round!==1||saved.weekOf!==start||saved.start!==start))
    throw Error('That opening week does not match this cycle. Check the round number.')
  if(!Array.isArray(saved?.seeds)||!saved.seeds.length||
    saved.seeds.some(group=>!group?.name||!Array.isArray(group.ids)||!group.ids.length)){
    return {fixed:false,warning:'Preview only. No saved opening roster for '+start+
      '. Check the week and round, or choose round 1 to begin a new cycle.'}
  }
  // For round two the opening record itself is the preceding draw.
  if(round>2){
    const expected=weekOffset(start,round-2)
    if(previous?.weekOf!==expected||previous.start!==start||previous.round!==round-1||
      (previous.mode!==undefined&&previous.mode!=='divisions')){
      return {fixed:true,warning:'Preview only. No matching division round '+(round-1)+
        ' for the week of '+expected+'. Check the selected week and round before publishing.'}
    }
  }
  return {fixed:true,warning:''}
}

export function cycle(groups,players){
  const current=new Map(players.map(p=>[p.uid,p]))
  const seeded=new Set()
  const divisions=groups.map(({name,ids})=>{
    const roster=ids.map(uid=>{
      if(!uid||seeded.has(uid))throw Error('A roster entry is missing or duplicated.')
      seeded.add(uid)
      const player=current.get(uid)
      // Preserve the original slot when someone leaves. Do not publish their identity.
      return {uid,county:0,hours:player?.hours??'0'.repeat(168)}
    })
    const rounds=ids.length-1+ids.length%2
    return {name,roster,rounds,active:ids.filter(id=>current.has(id))}
  })
  return {divisions,limit:Math.max(0,...divisions.map(d=>d.rounds)),waiting:players.filter(p=>!seeded.has(p.uid)).length}
}

export function schedule(division,round,options){
  if(round>division.rounds)return {fixtures:[],byes:[]}
  const {fixtures,bye}=countyRound(0,division.roster,round,options)
  const active=new Set(division.active)
  const byes=active.has(bye)?[bye]:[]
  const valid=[]
  for(const f of fixtures){
    const present=f.players.filter(uid=>active.has(uid))
    if(present.length===2)valid.push(f)
    else if(present.length===1)byes.push(present[0])
  }
  return {fixtures:valid,byes}
}

// Use the same eligible weekly results as the county records.
export function weeklyPlacement(records,included,now){
  return placementStats(Array.from(completedWeekly(records,included,now),({m})=>m))
}

// A placement indicator only. Finishing turns may use fewer than three darts.
export function placementStats(matches){
  const stats=new Map()
  for(const m of matches){
    if(!confirmedLeg(m))continue
    for(const [side,id] of m.players.entries()){
      const s=stats.get(id)||{legs:0,visits:0,points:0}
      s.legs++
      for(let i=side;i<m.visits.length;i+=2){
        s.points+=m.visits[i]
        s.visits++
      }
      stats.set(id,s)
    }
  }
  return stats
}

// Projections are local to the preview and cannot award points to real accounts.
export function countyCutoff(rows){
  if(!finalTable(rows))return null
  const boundary=rows[1].points
  const above=rows.filter(r=>r.points>boundary)
  const level=rows.filter(r=>r.points===boundary)
  if(above.length+level.length===2)return {top:[...above,...level],tied:[]}
  return {top:above,tied:level}
}

export function projection(ids,fixtures,picks){
  const rows=new Map(ids.map(id=>[id,{id,played:0,won:0,lost:0,points:0}]))
  // A single round robin allows one result per pair. Withhold both copies
  // when the preview contains a repeated pairing, regardless of pick order.
  const unique=new Map()
  for(const [i,winner] of picks){
    if(!Number.isSafeInteger(i)||i<0)continue
    const pair=fixtures[i]?.players
    if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||
      !pair.includes(winner)||!pair.every(id=>rows.has(id)))continue
    const key=JSON.stringify([...pair].sort())
    unique.set(key,unique.has(key)?null:{pair,winner})
  }
  for(const result of unique.values()){
    if(!result)continue
    const {pair,winner}=result
    for(const id of pair){
      const row=rows.get(id)
      row.played++
      if(id===winner){row.won++;row.points+=2}
      else row.lost++
    }
  }
  const sorted=[...rows.values()].sort((a,b)=>b.points-a.points)
  let rank=0
  return sorted.map((row,i)=>{
    if(!i||sorted[i-1].points!==row.points)rank=i+1
    return {...row,rank}
  })
}
