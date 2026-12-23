import {tour,rounds,fixture} from './virtual-game.mjs'
import {dateLabel,scheduleTraining,drills,resolveTraining,scores} from './virtual-calendar.mjs'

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

// Only explicit new seasons get an opening week. Loading a save never schedules one.
export function openSeason(state){
  if(state.match||state.result||state.round||state.results.length||state.plan?.length||
    state.openedSeason===state.season)return state
  const matchDay=state.matchDay??7
  const openingDay=matchDay-5
  const invitation={source:'Mick · Manager',day:openingDay,
    title:'Season '+state.season+' · Your Galway invitation',
    body:'Welcome to the Irish Tour. We start at the '+tour[0]+' on '+dateLabel(matchDay)+
      '. I’ll bring you the draw before you decide whether to enter. Practice is optional and won’t change your opponent’s average.'}
  return {...state,openingDay,matchDay,openedSeason:state.season,
    inbox:[invitation,...(state.inbox||[])]}
}

export function advanceOpening(state,season,skip=false){
  if(state.openingDay==null||state.season!==season||state.match||state.result)return state
  const rival=fixture(0,0,50)
  const plan=skip||state.hideTraining?[]:[{day:state.matchDay-4,id:0}]
  const draw={source:'Irish Tour · Draw',day:plan[0]?.day??state.matchDay,
    title:tour[0]+' · '+rounds[0]+' against '+rival.name,
    fixtureKey:[season,0,0].join('-'),
    body:dateLabel(state.matchDay)+' · First to two legs of 501. Choose your base average before entry. '+rivalry(state,rival.name)}
  return {...state,openingDay:null,plan,inbox:[draw,...state.inbox]}
}

// Resolve the decision and record its feedback in one account save.
export function reviewTraining(state,day,choice,score){
  const next=resolveTraining(state,day,choice,score)
  if(next===state||choice==='skip'||choice==='skipAll')return next
  const {id}=state.plan[0]
  const drill=drills[id]
  const previous=scores(state,id).at(-1)
  let review='You marked this session complete without a score. Your measured trend stays the same.'
  if(choice==='log'){
    const change=score-previous
    const comparison=previous===undefined?'This is your first measured session.':
      change===0?'You matched your last score.':
      (change>0?'Up ':'Down ')+Math.abs(change)+' from your last '+previous+'/10.'
    const cue=[
      'Call the route before you throw and leave a double you like.',
      'Reset your stance before each turn at a new double.',
      'Pick a small spot in the segment and keep the same rhythm when you switch to 19s.'
    ][id]
    const goal=score===10?'Try to repeat a perfect ten.':'Aim for '+(score+1)+'/10 next time.'
    review=score+'/10. '+comparison+' '+cue+' '+goal
  }
  const event=state.results.length
  const opponent=fixture(event,state.round,state.target||50)
  const report={
    source:'Mick · Manager',day,drillId:id,
    title:drill.name+' · '+(choice==='log'?score+'/10':'Self-reported'),
    fixtureKey:[state.season,event,state.round].join('-'),
    body:review+' '+tour[event]+' · '+rounds[state.round]+' against '+opponent.name+' on '+dateLabel(state.matchDay)+'.'
  }
  return {...next,inbox:[report,...(state.inbox||[])]}
}
