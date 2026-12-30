import {nextLeg,settle} from './virtual-game.mjs'

const field=['Maeve Hall','Leon Dale','Orla Snow','Gus Reid','Pip Holt','Drew Cole','Ella Grey',
  'Rae Finch','Jack Hill','Eve Kane','Jay Byrne','Nell Fox','Pat Casey','Ria Rose','Ali Woods']
export const cups={4:'The Harbour Sprint',8:'Atlantic Open',16:'Emerald Masters'}
export const stage=size=>({16:'Last 16',8:'Quarter-final',4:'Semi-final',2:'Final'})[size]

// Earlier archives contain opening pairs and base pace, not individual targets.
export function openingField(cup){
  if(!cup||![4,8,16].includes(cup.size)||![301,501].includes(cup.start)||
    ![1,2,3].includes(cup.goal)||!Number.isInteger(cup.pace)||cup.pace<25||cup.pace>100)return null
  const round=cup.results?.[0]
  if(!Array.isArray(round)||round.length*2!==cup.size)return null
  const names=round.flatMap(tie=>[tie?.a,tie?.b])
  if(names[0]!=='You'||new Set(names).size!==cup.size||!names.slice(1).every(n=>field.includes(n)))return null
  return names
}

export function replayCup(state,index,random=Math.random){
  if(state.size||state.match||state.champion||!Number.isInteger(index)||index<0)return state
  const cup=state.archive?.[index]
  const names=openingField(cup)
  if(!names)return state
  const {size,pace,start,goal}=cup
  const players=names.map((name,i)=>i?{name,average:pace+Math.floor(random()*11)-5}:{name,human:true})
  return {size,pace,start,goal,players,results:[],match:null,champion:null,archive:state.archive}
}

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

// Keep the current draw separate until the player moves on to setup.
export function closeCup(state){
  if(!state.size)return state
  const {size,pace,start,goal,champion,results,archive=[]}=state
  const setup={quick:pace,start,goal,results:[],match:null,archive}
  if(!champion)return setup
  const exit=results.find(ties=>ties[0].a==='You'&&ties[0].wins[0]<ties[0].wins[1])
  const place=champion==='You'?'Champion':exit.length===1?'Runner-up':stage(exit.length*2)
  return {...setup,archive:[...archive,{size,pace,start,goal,champion,results,place}]}
}

export function cupRecord(archive=[],name){
  const meetings=archive.flatMap(c=>c.results.flat()).filter(t=>t.a==='You'&&t.b===name)
  if(!meetings.length)return null
  const wins=meetings.filter(t=>t.wins[0]>t.wins[1]).length
  return {wins,losses:meetings.length-wins,last:meetings.at(-1).wins}
}
