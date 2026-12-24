import {tour,prizes} from './virtual-game.mjs'

export function startSeason(state){
  if(state.results.length!==tour.length||state.match||state.result)return state
  const archives={...state.archives,[state.season]:state.results.slice()}
  return {...state,archives,plan:[],proReady:null,season:state.season+1,matchDay:(state.matchDay||0)+7,target:null,results:[]}
}

// Professional prizes are already in the wallet. Summarise confirmed results
// separately so neither ranking money nor an old save's opening credit changes.
function proHonours(games){
  let trialWins=0,card=false,masters=0,worlds=0,prizes=0
  for(const g of games){
    if(g.stage===0)trialWins=0
    if(g.stage>=3)card=true
    if(!g.won)continue
    if(g.stage<3&&++trialWins===2)card=true
    if(g.stage===3)masters++
    if(g.stage===5)worlds++
    if(Number.isFinite(g.award))prizes+=g.award
  }
  return {card,masters,worlds,prizes}
}

// Count recorded matches only. Placings alone cannot tell us how many
// visits were thrown, and short legs must not outweigh longer ones.
function matchRecord(){
  return {won:0,lost:0,measured:0,visits:0,points:0,high:0}
}

function includeMatch(record,game){
  if(typeof game.won!=='boolean')return
  if(game.won)record.won++
  else record.lost++
  const s=game.scoring
  if(!Number.isInteger(s?.visits)||s.visits<=0||!Number.isFinite(s.points)||!Number.isFinite(s.high))return
  record.measured++
  record.visits+=s.visits
  record.points+=s.points
  record.high=Math.max(record.high,s.high)
  // Older saves can have visit totals without a scoring-phase breakdown.
  const {hits,turns}=s.rhythm||{}
  if(!Number.isInteger(turns)||turns<=0||turns>s.visits||
    !Number.isInteger(hits)||hits<0||hits>turns)return
  const rhythm=record.rhythm??={hits:0,turns:0,matches:0}
  rhythm.hits+=hits
  rhythm.turns+=turns
  rhythm.matches++
}

// One result per city per season. The inbox can cover only part of an old
// season, so reconstruct known payouts without inventing missing results.
export function cabinet(state){
  const records=new Map()
  const games=new Map()
  const history=[...(state.history||[])]
  if(state.result?.event!==undefined)history.push({...state.result,season:state.season})
  for(const g of history){
    const key=[g.season,g.event,g.round].join('-')
    games.set(key,g)
    if(g.award){
      if(!records.has(g.season))records.set(g.season,[])
      records.get(g.season)[g.event]=g.won?3:g.round
    }
  }
  for(const [season,results] of Object.entries(state.archives||{}))records.set(Number(season),results)
  records.set(state.season,state.results)
  const proGames=new Map()
  for(const g of state.proHistory||[]){
    if(!records.has(g.season))records.set(g.season,[])
    proGames.set(g.id??g,g)
  }
  const proHistory=[...proGames.values()]
  const matches=[...games.values()]
  const record=matchRecord()
  const bySeason=new Map()
  for(const game of [...matches,...proHistory]){
    if(!bySeason.has(game.season))bySeason.set(game.season,matchRecord())
    includeMatch(record,game)
    includeMatch(bySeason.get(game.season),game)
  }
  const seasons=Array.from(records,([season,results])=>({
    record:bySeason.get(season)||matchRecord(),
    season,results,pro:proHonours(proHistory.filter(g=>g.season===season)),
    earnings:results.reduce((sum,r)=>sum+prizes[r],0),
    wins:results.filter(r=>r===3).length
  })).sort((a,b)=>b.season-a.season)
  for(const row of seasons){
    const current=row.record.rhythm
    const prior=bySeason.get(row.season-1)?.rhythm
    if(current&&prior)row.previousRate=100*prior.hits/prior.turns
  }
  const titles=Number(state.titles)||0
  const events=seasons.flatMap(s=>s.results)
  const partial=events.length<tour.length*(state.season-1)+state.results.length
  const earnings=seasons.reduce((sum,s)=>sum+s.earnings,0)
  const pro=seasons.reduce((total,{pro:p})=>({
    card:total.card||p.card,masters:total.masters+p.masters,worlds:total.worlds+p.worlds,prizes:total.prizes+p.prizes
  }),{card:false,masters:0,worlds:0,prizes:0})
  const badges=[
    ['Opening shot','Win a career match',titles>0||state.round>0||events.some(n=>n>0)||matches.some(m=>m.won)],
    ['Last leg nerve','Win a recorded decider 2–1',matches.some(m=>m.won&&m.wins?.[1]===1)],
    ['Silverware','Win a tour title',titles>0],
    ['Clean finish','Win a recorded final 2–0',matches.some(m=>m.round===2&&m.won&&m.wins?.[1]===0)],
    ['Tour regular','Finish all four events in a season',seasons.some(s=>s.results.filter(Number.isInteger).length===tour.length)],
    ['Grand sweep','Win all four titles in one season',seasons.some(s=>s.wins===tour.length)],
    ['Tour card','Win two matches in one Qualifying School trial',pro.card],
    ['Masters champion','Win the Pro Masters',pro.masters>0],
    ['World champion','Win the World Championship final',pro.worlds>0],
    ['Back on top','Win the world title in two different seasons',seasons.filter(s=>s.pro.worlds>0).length>=2]
  ].map(([name,rule,earned])=>({name,rule,earned}))
  return {seasons,earnings,titles,partial,badges,pro,proHistory,record}
}

export function newlyEarned(before,after){
  const unlocked=new Set(cabinet(before).badges.filter(b=>b.earned).map(b=>b.name))
  return cabinet(after).badges.filter(b=>b.earned&&!unlocked.has(b.name)).map(b=>b.name)
}
