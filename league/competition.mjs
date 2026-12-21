import {countyRound} from './round.mjs'
import {confirmedStandings} from './standings.mjs'
import {weekOffset,projection} from './season.mjs'

const irishDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Dublin'})
export function inFixtureWeek(monday,instant){
  if(!Number.isSafeInteger(instant)||instant<0||instant>8640000000000000)return false
  const day=irishDay.format(instant)
  return day>=monday&&day<weekOffset(monday,1)
}

// Private review only. The trusted publisher must commit the entire reservation
// set from scripts/season-reservations.mjs before inviting players. This browser
// calculation cannot grant authority, change a schedule or label friendlies.
export function competitionPlan({phase,seasonId,ids,county,bestOf,firstMonday,event}){
  if(phase!=='competitive'||typeof seasonId!=='string'||!seasonId.trim())
    throw Error('Choose an explicit competitive season.')
  if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length||
    ids.some(id=>typeof id!=='string'||!id.trim()))throw Error('Invalid competition roster.')
  if(county!==null&&(!Number.isInteger(county)||county<0||county>31))throw Error('Invalid county.')
  if(![1,3,5,7].includes(bestOf))throw Error('Choose a match format.')
  const players=ids.map(uid=>({uid,county:county??0,hours:'0'.repeat(168)}))
  const fixtures=[],byes=[]
  const rounds=ids.length-1+ids.length%2
  for(let round=1;round<=rounds;round++){
    const week=countyRound(county??0,players,round)
    const dates=firstMonday===undefined?{}:{monday:weekOffset(firstMonday,round-1)}
    if(week.bye!==null)byes.push({round,player:week.bye})
    for(const [i,game] of week.fixtures.entries()){
      fixtures.push({slot:round+'-'+(i+1),round,players:game.players,bestOf,...dates})
    }
  }
  return {phase,seasonId,county,event,ids:[...ids],fixtures,byes,rounds}
}

// Links come from a private schedule snapshot, never from a result or player
// input. A slot must retain the original season, format and two identities.
export function reviewCompetition(snapshot,links,records){
  const plan=competitionPlan(snapshot)
  const slots=new Map(plan.fixtures.map(game=>[game.slot,game]))
  const blocked=new Map()
  for(const link of links){
    const game=slots.get(link.slot)
    if(!game||link.seasonId!==plan.seasonId||link.bestOf!==game.bestOf||
      !Array.isArray(link.players)||link.players.length!==2||
      game.players.some((id,i)=>link.players[i]!==id))
      throw Error('Result link does not match the schedule.')
    if(game.resultId||!link.resultId)throw Error('Repeated or missing result link.')
    game.resultId=link.resultId
    // Use trusted first throw time, never proposed time or last confirmation.
    if(!game.monday)continue // undated rehearsal
    if(link.monday!==game.monday)throw Error('Fixture week does not match the schedule.')
    if(!inFixtureWeek(game.monday,link.startedAt))
      blocked.set(game.resultId,link.startedAt==null?'Start unverified':'Outside fixture week')
  }
  const {review,winners,...result}=confirmedStandings(plan,records,blocked)
  return {...result,rounds:plan.rounds,byes:plan.byes,
    games:plan.fixtures.map(({round,players,monday},i)=>({round,players,monday,status:review[i],winner:winners[i]}))}
}

// Rebuild from currently verified winners, including corrections to earlier rounds.
// Partial tables deliberately have no qualifying places.
export function standingsThrough({games,rows,rounds},round){
  if(!Number.isInteger(round)||round<1||round>rounds)throw Error('Invalid round.')
  const roster=new Set(rows.map(row=>row.id))
  const size=roster.size
  if(size<2||size!==rows.length||rounds!==size-1+size%2||games.length!==size*(size-1)/2)
    throw Error('Incomplete round-robin schedule.')
  const played=new Set(),booked=new Set()
  for(const game of games){
    if(!Number.isInteger(game.round)||game.round<1||game.round>rounds||
      !Array.isArray(game.players)||game.players.length!==2||!game.players.every(id=>roster.has(id)))
      throw Error('Invalid scheduled fixture.')
    const pair=JSON.stringify([...game.players].sort())
    if(played.has(pair))throw Error('Repeated round-robin pairing.')
    played.add(pair)
    for(const id of game.players){
      const slot=JSON.stringify([game.round,id])
      if(booked.has(slot))throw Error('Player scheduled twice in one round.')
      booked.add(slot)
    }
  }
  const fixtures=games.filter(game=>game.round<=round)
  const picks=new Map(),pending=[]
  fixtures.forEach(({players,winner,status},i)=>{
    if(status==='Counted'&&players.includes(winner))picks.set(i,winner)
    else pending.push({round:fixtures[i].round,players:[...players],winner:null,
      status:status==='Counted'?'Check winner':status})
  })
  const ids=[...roster].sort()
  // Preserve round positions even for missing results and odd-sized divisions.
  const form=new Map(ids.map(id=>[id,Array(round).fill('Bye')]))
  fixtures.forEach((game,i)=>{
    for(const id of game.players){
      form.get(id)[game.round-1]=!picks.has(i)?'Pending':picks.get(i)===id?'Win':'Loss'
    }
  })
  const table=projection(ids,fixtures,picks)
  let changes=null
  if(round>1&&!pending.length){
    const earlier=new Map([...picks].filter(([i])=>fixtures[i].round<round))
    const previous=new Map(projection(ids,fixtures,earlier).map(row=>[row.id,row.rank]))
    changes=new Map(table.map(row=>[row.id,previous.get(row.id)-row.rank]))
  }
  const next=new Map()
  if(round<rounds){
    for(const id of ids)next.set(id,null)
    for(const game of games){
      if(game.round!==round+1)continue
      const [a,b]=game.players
      next.set(a,b)
      next.set(b,a)
    }
  }
  // Each opponent is worth at most two points. A bye is never an opportunity
  // to earn points, while a result awaiting confirmation remains undecided.
  const remaining=new Map(table.map(row=>{
    const unresolved=form.get(row.id).filter(result=>result==='Pending').length
    const gamesLeft=size-1-row.played
    return [row.id,{unresolved,scheduled:gamesLeft-unresolved,maximum:row.points+gamesLeft*2}]
  }))
  return {rows:table,changes,counted:picks.size,total:fixtures.length,pending,form,next,remaining}
}
