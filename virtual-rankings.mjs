import {fixture,prizes,rivals,tour} from './virtual-game.mjs'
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

// Only rounds reached after a saved draw marker use the fixed bracket.
// Legacy results retain their original draw and ranking payouts.
function fixedDraw(state,season,event,round=1){
  return state.history?.some(g=>g.season===season&&g.event===event&&g.round===round&&g.won&&g.fixedDraw)
}

// Pair order determines the two halves. Alphabetise each rival pair so
// the order of names doesn't give away the simulated winner.
export function openingPairs(season,event){
  const [quarter]=eventDraw({},season,event,3)
  return quarter.map(t=>t.simulated?[t.winner,t.loser].sort():['You',t.loser])
}

function openingLoss(state,season,event){
  const pending=state.season===season&&state.result?.event===event?state.result:null
  const game=pending||state.history?.find(g=>g.season===season&&g.event===event&&g.round===0)
  return game?.fixedDraw&&game.round===0&&game.won===false?game:null
}

// After a first-round exit, finish the published bracket. Derive the prize
// table from these same ties so the draw and rankings cannot disagree.
function finishDraw(season,event,loss){
  const [quarter]=eventDraw({},season,event,3)
  const {wins,scoring}=loss
  quarter[0]={winner:quarter[0].loser,loser:'You',simulated:false,
    score:wins?.length===2?wins[1]+'–'+wins[0]:null,
    average:scoring?.visits>0&&Number.isFinite(scoring.points)?(scoring.points/scoring.visits).toFixed(1):null}
  function play(a,b,slot){
    const seed=season*37+event*17+slot*11+rivals.indexOf(a)*7+rivals.indexOf(b)
    const [winner,loser]=seed%5<3?[a,b]:[b,a]
    return {winner,loser,simulated:true,score:seed%3?'2–1':'2–0'}
  }
  const [a,b,c,d]=quarter.map(t=>t.winner)
  const semi=[play(a,b,0),play(c,d,1)]
  return [quarter,semi,[play(semi[0].winner,semi[1].winner,2)]]
}

function drawAwards(state,season,event,place){
  const loss=place===0&&openingLoss(state,season,event)
  if(loss){
    const draw=finishDraw(season,event,loss)
    const awards={}
    draw.forEach((ties,i)=>ties.forEach(t=>awards[t.loser]=prizes[i]))
    awards[draw[2][0].winner]=prizes[3]
    return awards
  }
  if(place===1&&fixedDraw(state,season,event,0)){
    // The same four quarter-final winners advance regardless of the player's
    // semi-final result. Simulate the title only after the player goes out.
    const awards=eventPayouts(season,event,3)
    const near=fixture(event,1,0).name
    const far=fixture(event,2,0).name
    const nearWins=eventPayouts(season,event,1)[near]===prizes[3]
    awards.You=prizes[1]
    awards[near]=prizes[nearWins?3:2]
    awards[far]=prizes[nearWins?2:3]
    return awards
  }
  if(place!==2||!fixedDraw(state,season,event))return eventPayouts(season,event,place)
  const awards=eventPayouts(season,event,3)
  awards.You=prizes[2]
  awards[fixture(event,2,0).name]=prizes[3]
  return awards
}

export function opponentPreview(state){
  if(state.round!==1)return finalistRoute(state)
  const {season,results}=state
  const event=results.length
  if(event>=tour.length||!fixedDraw(state,season,event,0))return ''
  const [quarter]=eventDraw(state,season,event,3)
  const scores=quarter.filter(t=>t.simulated).map(t=>t.winner+' '+t.score+' '+t.loser)
  return 'Simulated quarter-finals · '+scores.join(' · ')+
    '. Other semi-final · '+quarter[2].winner+' vs '+quarter[3].winner+'.'
}

export function finalistRoute(state){
  const {season,results,round}=state
  const event=results.length
  if(round!==2||event>=tour.length||!fixedDraw(state,season,event))return ''
  const name=fixture(event,2,0).name
  const [quarter,semi]=eventDraw(state,season,event,3)
  const wins=[quarter,semi].map(ties=>ties.find(t=>t.winner===name))
  return 'Simulated results · '+name+' beat '+wins[0].loser+' '+wins[0].score+
    ' in the quarter-final and '+wins[1].loser+' '+wins[1].score+' in the semi-final.'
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
        recent.push({season,event,awards:drawAwards(state,season,event,results[event])})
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
  const player=rows.find(r=>r.name==='You')
  const update=rankingUpdate(rows,player,recent,partial)
  return {rows,events,partial,player,update}
}

// Reuse the published awards, including fixed brackets and legacy payouts.
export function compareRival({rows,events,player},name){
  const rival=rows.find(row=>row.name===name)
  if(!events.length||!rival||name==='You')return null
  const prizes=events.map(({season,event,awards},i)=>({
    season,event,you:awards.You,rival:awards[name],expires:i===3
  }))
  return {gap:player.total-rival.total,prizes}
}

// Snapshot the standings at the end of a tournament so older news never
// changes when another prize enters or leaves the four-event window.
function rankingUpdate(rows,player,recent,partial){
  if(!recent.length)return ''
  const money=n=>'€'+n.toLocaleString('en-IE')
  const prize=e=>money(e.awards.You)+' from '+tour[e.event]+' (season '+e.season+')'
  const tied=rows.filter(r=>r!==player&&r.rank===player.rank)
  const position=(tied.length?'joint ':'')+'#'+player.rank
  const movement=player.change===null?'You enter at ':!player.change?'You stay at ':
    'You move '+(player.change>0?'up':'down')+' from #'+(player.rank+player.change)+' to '
  const lines=[(partial?'Recorded events only. ':'')+movement+position+' with '+money(player.total)+'.']
  const ahead=rows.filter(r=>r.rank<player.rank).at(-1)
  const behind=rows.find(r=>r.rank>player.rank)
  if(tied.length)lines.push('Level with '+tied.map(r=>r.name).join(', ')+'.')
  if(ahead)lines.push('You trail '+ahead.name+' by '+money(ahead.total-player.total)+'.')
  else if(!tied.length&&behind)lines.push('You lead '+behind.name+' by '+money(player.total-behind.total)+'.')
  if(recent[4])lines.push(prize(recent[0])+' replaced '+prize(recent[4])+'.')
  if(recent[3])lines.push('Next to drop out of your ranking total · '+prize(recent[3])+'.')
  return lines.join(' ')
}

// Build the draw backwards from the existing prize allocation. Pair each
// winner with a loser from that round, reserving the player's actual route.
export function eventDraw(state,season,event,place){
  const loss=place===0&&openingLoss(state,season,event)
  if(loss)return finishDraw(season,event,loss)
  const fixedSemi=place===1&&fixedDraw(state,season,event,0)
  const awards=drawAwards(state,season,event,place)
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
    // Keep the player's half first whichever finalist won.
    if(round===2&&place===2&&fixedDraw(state,season,event))winners.reverse()
    if(fixedSemi&&round===2&&winners[0]!==fixture(event,1,0).name)winners.reverse()
    // Rebuild the opening pairs in their original order, player first.
    if(fixedSemi&&round===1)winners.splice(0,2,'You',fixture(event,1,0).name)
  }
  return stages
}

// Use the same completed draws as World Rankings. The current draw is
// unresolved and must never contribute a predicted result to a briefing.
export function rivalForm(state,name){
  if(!rivals.includes(name))return null
  const {events,rows}=rankings(state)
  if(!events.length)return null
  const row=rows.find(r=>r.name===name)
  const tied=rows.some(r=>r!==row&&r.rank===row.rank)
  const finishes=events.map(({season,event,awards})=>{
    const place=prizes.indexOf(awards[name])
    return {season,event,label:['Quarter-finalist','Semi-finalist','Runner-up','Champion'][place],award:awards[name]}
  })
  const {season,event,awards}=events[0]
  const tie=eventDraw(state,season,event,prizes.indexOf(awards.You)).flat()
    .filter(t=>t.winner===name||t.loser===name).at(-1)
  const opponent=tie.winner===name?tie.loser:tie.winner
  const outcome=(tie.winner===name?'beat ':'lost to ')+(opponent==='You'?'you':opponent)
  const result=outcome+(tie.score?' '+tie.score:'')
  const note=name+' is '+(tied?'joint ':'')+'#'+row.rank+' in your virtual rankings. '+
    'At the '+tour[event]+' (season '+season+'), '+name+' '+result+
    (tie.simulated?' (simulated).':'.')
  return {note,finishes,total:row.total}
}
