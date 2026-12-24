import {drawCup,simulate} from './virtual-cup.mjs'
import {nextLeg,settle} from './virtual-game.mjs'

// The human stays in slot zero while the seven opponents rotate.
function schedule(){
  const order=[0,1,2,3,4,5,6,7]
  return Array.from({length:7},()=>{
    const pairs=order.slice(0,4).map((id,i)=>[id,order[7-i]])
    order.splice(1,0,order.pop())
    return pairs
  })
}

export function newLeague(archive,pace,start,goal,random=Math.random){
  const {players}=drawCup(8,pace,start,goal,random)
  return {archive,pace,start,goal,players,fixtures:schedule(),results:[],match:null}
}

export function playWeek(state){
  const round=state.fixtures[state.results.length]
  if(state.match||!round)return state
  const opponent=state.players[round[0][1]]
  return {...state,match:nextLeg({...opponent,start:state.start,goal:state.goal,wins:[0,0]})}
}

export function confirmWeek(state,random=Math.random){
  if(!state.match?.board.left.includes(0))return state
  const {match,result}=settle(state)
  if(match)return {...state,match}
  const round=state.fixtures[state.results.length]
  const scores=round.map(([a,b])=>a===0?result.wins:
    simulate(state.players[a],state.players[b],state.goal,random))
  return {...state,match:null,results:[...state.results,scores]}
}

function compare(a,b){
  return b.points-a.points||b.diff-a.diff||b.legs-a.legs
}

export function standings({players,fixtures,results}){
  const rows=players.map(({name},id)=>({id,name,points:0,won:0,diff:0,legs:0}))
  results.forEach((scores,week)=>scores.forEach(([x,y],index)=>{
    const [a,b]=fixtures[week][index]
    rows[a].legs+=x
    rows[b].legs+=y
    rows[a].diff+=x-y
    rows[b].diff+=y-x
    const winner=rows[x>y?a:b]
    winner.points+=2
    winner.won++
  }))
  rows.sort(compare)
  rows.forEach((row,i)=>{
    row.rank=i&&compare(row,rows[i-1])===0?rows[i-1].rank:i+1
  })
  return rows
}

export function archiveLeague(state){
  if(!state.fixtures||state.results.length!==state.fixtures.length)return state
  const table=standings(state)
  const player=table.find(r=>r.id===0)
  const record={...player,start:state.start,goal:state.goal,pace:state.pace,
    players:state.players,fixtures:state.fixtures,results:state.results}
  return {archive:[...state.archive,record],results:[],quick:state.pace,start:state.start,goal:state.goal}
}

// Older archives contain only the player's final position. Never recreate
// opponents or results from those totals.
export function leagueMeetings(archive,name){
  const games=[]
  archive.forEach((season,i)=>{
    if(!season.fixtures)return
    const week=season.fixtures.findIndex(pairs=>season.players[pairs[0][1]].name===name)
    if(week<0)return
    const [you,rival]=season.results[week][0]
    games.push({season:i+1,you,rival,won:you>rival})
  })
  return games
}
