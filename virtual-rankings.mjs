import {fixture,prizes,rivals} from './virtual-game.mjs'
import {cabinet} from './virtual-trophies.mjs'

// Reconstruct each completed draw without changing saved careers. Matchups
// on the player's route are fixed. Simulate the other finishing positions
// with a repeatable sequence so reloading cannot reroll an event.
export function eventPayouts(season,event,place){
  let seed=(season*1009+event*37+13)>>>0
  function pick(list){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return list[Math.floor(seed/4294967296*list.length)]
  }
  const slots=[0,0,0,0,1,1,2,3]
  const awards={}
  function allocate(name,position){
    slots.splice(slots.indexOf(position),1)
    awards[name]=prizes[position]
  }
  allocate('You',place)
  for(let r=0;r<place;r++)allocate(fixture(event,r,0).name,r)
  if(place<3)allocate(fixture(event,place,0).name,pick(slots.filter(n=>n>place)))
  for(const name of rivals)if(!awards[name])allocate(name,pick(slots))
  return awards
}

function classify(events){
  const rows=['You',...rivals].map(name=>({
    name,total:events.reduce((sum,e)=>sum+e.awards[name],0)
  })).sort((a,b)=>b.total-a.total)
  rows.forEach((row,i)=>{
    row.rank=!events.length?null:rows[i-1]?.total===row.total?rows[i-1].rank:i+1
  })
  return rows
}

export function rankings(state){
  const {seasons,partial}=cabinet(state)
  const recent=[]
  for(const {season,results} of seasons){
    for(let event=results.length-1;event>=0;event--){
      if(Number.isInteger(results[event])){
        recent.push({season,event,awards:eventPayouts(season,event,results[event])})
      }
      if(recent.length===5)break
    }
    if(recent.length===5)break
  }
  const events=recent.slice(0,4)
  const previous=classify(recent.slice(1))
  const rows=classify(events)
  for(const row of rows){
    const before=previous.find(p=>p.name===row.name).rank
    row.change=before===null?null:before-row.rank
  }
  return {rows,events,partial,player:rows.find(r=>r.name==='You')}
}

// Build the draw backwards from the existing prize allocation. Pair each
// winner with a loser from that round, reserving the player's actual route.
export function eventDraw(state,season,event,place){
  const awards=eventPayouts(season,event,place)
  const byPlace=i=>Object.keys(awards).filter(name=>awards[name]===prizes[i])
  let winners=byPlace(3)
  const stages=[]
  for(let round=2;round>=0;round--){
    const losers=byPlace(round)
    if(round<=place){
      const rival=fixture(event,round,0).name
      const winner=place===round?rival:'You'
      const loser=place===round?'You':rival
      const index=winners.indexOf(winner)
      const other=losers.indexOf(loser)
      ;[losers[index],losers[other]]=[losers[other],losers[index]]
    }
    const ties=winners.map((winner,i)=>{
      const loser=losers[i]
      const simulated=winner!=='You'&&loser!=='You'
      if(simulated){
        const seed=season*13+event*7+round*3+rivals.indexOf(winner)*5+rivals.indexOf(loser)
        return {winner,loser,simulated,score:seed%5<3?'2–1':'2–0'}
      }
      const result=state.result?.event===event&&season===state.season&&state.result.round===round?
        state.result:state.history?.find(g=>g.season===season&&g.event===event&&g.round===round)
      const expected=winner==='You'?loser:winner
      const wins=result?.name===expected&&result.won===(winner==='You')?result.wins:null
      const score=Array.isArray(wins)&&wins.length===2?[...wins].sort((a,b)=>b-a).join('–'):null
      const scoring=score&&result.scoring
      const average=scoring?.visits>0&&Number.isFinite(scoring.points)?
        (scoring.points/scoring.visits).toFixed(1):null
      return {winner,loser,simulated,score,average}
    })
    stages.unshift(ties)
    winners=ties.flatMap(t=>[t.winner,t.loser])
  }
  return stages
}
