import {checkout, visit, previewVisit} from './score.mjs'

export const tour = ['Galway Harbour Cup','Cork City Open','Belfast Masters','Dublin Grand Final']
export const rounds = ['Quarter-final','Semi-final','Final']
export const prizes = [100,250,500,1000]
export const rivals = ['Rory Flint','Nina Bell','Finn Lake','Lily Byrne','Max Vale','Kate West','Sam Quinn']

export function fixture(event, round, target) {
  return {
    name:rivals[(event*2+round)%rivals.length],
    average:target + event*2 + (round-1)*3
  }
}

// Pick from achievable visit totals. Aim for the requested pace across
// whole legs, allowing for slower visits on doubles and a short last turn.
const totals = []
for(let n=0;n<=180;n++){
  try { visit({left:[501],visits:[]},n); totals.push(n) }
  catch { /* impossible visit */ }
}
export function cpu(left, average, random=Math.random){
  const route = checkout(left)
  const skill = average/100
  if(route){
    const darts = route.split(' → ').length
    const chance = (0.32+skill*0.56)*Math.pow(0.24+skill*0.42,darts-1)
    if(random()<chance)return left
    if(darts===1)return random()<0.65 || left===2 ? 0 : Math.floor(left/2)
  }
  const aim = average*(0.93+0.0023*average) + (random()+random()-1)*average*0.95
  const options = totals.filter(n=>n<=left-2)
  // Prefer setting up a double when close enough.
  const cost = n=>Math.abs(n-aim) - (checkout(left-n,1)?24:0)
  return options.reduce((a,b)=>cost(b)<cost(a)?b:a)
}

export function nextLeg(match,random=Math.random){
  const human = (match.wins[0]+match.wins[1])%2
  let board = {left:[match.start,match.start],visits:[]}
  if(human)board=visit(board,cpu(match.start,match.average,random))
  return {...match,human,board,previous:null}
}

export function play(match,raw,approve=()=>true,random=Math.random){
  const {board,human,average}=match
  const draft=previewVisit(board,raw)
  if((draft.finish||draft.bust)&&!approve(draft))return match
  let next=draft.patch
  if(!draft.finish){
    const reply=cpu(next.left[1-human],average,random)
    next=visit(next,reply,true)
  }
  return {...match,previous:board,board:next}
}

// Commit results only after the player accepts the last visit.
export function settle(state){
  const {match:m}=state
  const winner=m.board.left.indexOf(0)
  if(winner<0)throw Error('Leg still in progress')
  const side=winner===m.human?0:1
  const wins=m.wins.slice()
  wins[side]++
  if(wins[side]<m.goal)return {...state,match:nextLeg({...m,wins})}
  const result={name:m.name,wins,won:side===0}
  if(!m.career)return {...state,match:null,result}
  const round=state.round
  const done=side===1||round===2
  const place=side===1?round:round+1
  const results=done?[...state.results,place]:state.results
  return {...state,results,round:done?0:round+1,match:null,
    result:{...result,event:state.results.length,round,award:done?prizes[place]:0}}
}
