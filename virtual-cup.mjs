import {nextLeg,settle} from './virtual-game.mjs'

const field=['Maeve Hall','Leon Dale','Orla Snow','Gus Reid','Pip Holt','Drew Cole','Ella Grey',
  'Rae Finch','Jack Hill','Eve Kane','Jay Byrne','Nell Fox','Pat Casey','Ria Rose','Ali Woods']
export const cups={4:'The Harbour Sprint',8:'Atlantic Open',16:'Emerald Masters'}
export const stage=size=>({16:'Last 16',8:'Quarter-final',4:'Semi-final',2:'Final'})[size]

export function drawCup(size,pace,start,goal,random=Math.random){
  if(![4,8,16].includes(size)||![301,501].includes(start)||![1,2,3].includes(goal)||
    !Number.isInteger(pace)||pace<25||pace>100)throw Error('Invalid tournament settings')
  const names=field.slice()
  const players=[{name:'You',human:true}]
  while(players.length<size){
    const [name]=names.splice(Math.floor(random()*names.length),1)
    players.push({name,average:pace+Math.floor(random()*11)-5})
  }
  return {size,pace,start,goal,players,results:[],match:null,champion:null}
}

// The player occupies the top slot until eliminated. Draws and CPU results
// are saved rather than regenerated when reopening the bracket.
export function startTie(state){
  if(state.match||state.champion||!state.players[0].human)return state
  const {start,goal}=state
  return {...state,match:nextLeg({...state.players[1],start,goal,wins:[0,0]})}
}

export function simulate(a,b,goal,random){
  const wins=[0,0]
  const chance=1/(1+Math.exp((b.average-a.average)/12))
  while(Math.max(...wins)<goal)wins[random()<chance?0:1]++
  return wins
}

export function confirmTie(state,random=Math.random){
  if(!state.match||!state.match.board.left.includes(0))return state
  const {match,result}=settle(state)
  if(match)return {...state,match}
  let players=state.players
  const results=state.results.slice()
  do{
    const ties=[],advancing=[]
    for(let i=0;i<players.length;i+=2){
      const a=players[i],b=players[i+1]
      const wins=a.human?result.wins:simulate(a,b,state.goal,random)
      ties.push({a:a.name,b:b.name,wins})
      advancing.push(wins[0]>wins[1]?a:b)
    }
    results.push(ties)
    players=advancing
  }while(players.length>1&&!players[0].human)
  return {...state,results,players,match:null,champion:players.length===1?players[0].name:null}
}
