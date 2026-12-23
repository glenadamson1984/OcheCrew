import {tour,rounds,fixture} from './virtual-game.mjs'
import {dateLabel,scheduleTraining,drills} from './virtual-calendar.mjs'

export function rivalry(state,name){
  const games=(state.history||[]).filter(g=>g.name===name)
  const wins=games.filter(g=>g.won).length
  const last=games.at(-1)
  if(!last)return 'First recorded meeting.'
  return 'Your record against '+name+' is '+wins+'–'+(games.length-wins)+
    '. Last time you '+(last.won?'won ':'lost ')+last.wins.join('–')+' at the '+tour[last.event]+'.'
}

function report(state,r){
  const event=tour[r.event]
  const previous=(state.history||[]).filter(g=>g.name===r.name).at(-1)
  const decider=r.wins.every(n=>n>0)
  const headline=r.won?
    r.round===2?'You lift the '+event:
    previous&&!previous.won?'Revenge against '+r.name:
    decider?'You edge out '+r.name:'You sweep past '+r.name:
    r.round===2?r.name+' takes the title':r.name+' ends your run'
  const score='You '+r.wins.join('–')+' '+r.name+'. '
  const outcome=r.award?'You earned €'+r.award+' in virtual prize money.':
    'You’re through to the '+rounds[r.round+1].toLowerCase()+'.'
  return {source:'Virtual News',title:headline,day:state.matchDay||0,
    body:event+' · '+rounds[r.round]+'. '+score+outcome+' '+rivalry(state,r.name)}
}

// Record the finished fixture and deliver the new draw together on Continue.
// Older browser saves may have a pending result but no inbox or match history.
export function continueTour(state){
  const r=state.result
  if(!r)return state
  if(r.event===undefined)return {...state,result:null}
  const id=[state.season,r.event,r.round].join('-')
  if(state.history?.some(g=>g.id===id))return {...state,result:null}
  const game={...r,id,season:state.season,day:state.matchDay||0}
  const next={...scheduleTraining(state),result:null,history:[...(state.history||[]),game]}
  const mail=[report(state,r),...(state.inbox||[])]
  const event=next.results.length
  if(event<tour.length){
    const session=next.plan?.[0]
    const rival=fixture(event,next.round,next.target)
    const advice=r.won?(r.wins[1]?'You held your nerve in the decider.':'A clean sweep. Keep that rhythm.'):
      r.wins[0]?'One leg separated you. Let’s build on that.':'Tough loss. Let’s reset for the next draw.'
    const training=session?' I’ve lined up '+drills[session.id].name.toLowerCase()+' for today.':''
    mail.unshift({source:'Mick · Manager',title:rounds[next.round]+' against '+rival.name,
      day:session?.day??next.matchDay,fixtureKey:[next.season,event,next.round].join('-'),
      body:advice+training+' '+tour[event]+' is up next on '+dateLabel(next.matchDay)+
        '. '+rival.name+' is aiming for a '+rival.average+' average. '+rivalry(next,rival.name)})
  }
  return {...next,inbox:mail}
}

export function readMessage(state,index){
  if(!state.inbox?.[index]||state.inbox[index].read)return state
  return {...state,inbox:state.inbox.map((m,i)=>i===index?{...m,read:true}:m)}
}
