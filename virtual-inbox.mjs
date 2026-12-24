import {pathway} from './virtual-school.mjs'
import {eventDraw} from './virtual-rankings.mjs'
import {tour,rounds,fixture,rivalStyle} from './virtual-game.mjs'
import {dateLabel,scheduleTraining,drills,resolveTraining,scores} from './virtual-calendar.mjs'

// Only completed, recorded tour matches count. A pending result is previewed
// on the result page and enters history once, on Continue.
function meetings(state,name){
  return (state.history||[]).filter(g=>g?.name===name&&typeof g.won==='boolean')
}

export function rivalry(state,name){
  const games=meetings(state,name)
  if(!games.length)return 'First recorded meeting.'
  const wins=games.filter(g=>g.won).length
  const last=games.at(-1)
  const notes=['Your record against '+name+' is '+wins+'–'+(games.length-wins)+'.']
  if(Array.isArray(last.wins)&&tour[last.event]){
    notes.push('Last time you '+(last.won?'won ':'lost ')+last.wins.join('–')+' at the '+tour[last.event]+'.')
  }
  const run=games.length-1-games.findLastIndex(g=>g.won!==last.won)
  if(run>=2)notes.push((last.won?'You have':name+' has')+' won the last '+run+' meetings.')
  const close=games.filter(g=>Array.isArray(g.wins)&&g.wins.includes(1)&&g.wins.includes(2))
  if(close.length>=2)notes.push(close.length+' meetings went to a deciding leg.')
  const finals=games.filter(g=>g.round===2)
  if(finals.length)notes.push('Finals won against each other · You '+finals.filter(g=>g.won).length+' · '+name+' '+finals.filter(g=>!g.won).length+'.')
  return notes.join(' ')
}

export function reaction(state,r){
  const games=meetings(state,r.name)
  const last=games.at(-1)
  const finals=games.filter(g=>g.round===2)
  const run=games.length-1-games.findLastIndex(g=>g.won===r.won)
  if(r.round===2&&finals.length&&finals.at(-1).won!==r.won){
    return (r.won?'You reverse':r.name+' reverses')+' the result of your last final together.'
  }
  if(run>=2)return (r.won?'You break':r.name+' breaks')+' a run of '+run+' defeats in this rivalry.'
  if(last&&r.wins.includes(1)&&last.wins?.includes(1))return 'Back-to-back deciding legs against '+r.name+'.'
  if(!last)return 'First recorded meeting. '+(r.won?'You lead 1–0.':r.name+' leads 1–0.')
  const wins=games.filter(g=>g.won).length+Number(r.won)
  return 'Your record against '+r.name+' now stands at '+wins+'–'+(games.length+1-wins)+'.'
}

function report(state,r){
  const event=tour[r.event]
  const previous=meetings(state,r.name).at(-1)
  const decider=r.wins.every(n=>n>0)
  const headline=r.won?
    r.round===2?'You lift the '+event:
    previous&&!previous.won?'Revenge against '+r.name:
    decider?'You edge out '+r.name:'You sweep past '+r.name:
    r.round===2?r.name+' takes the title':r.name+' ends your run'
  const score='You '+r.wins.join('–')+' '+r.name+'. '
  const outcome=r.award?'You earned €'+r.award+' in virtual prize money.':
    'You’re through to the '+rounds[r.round+1].toLowerCase()+'.'
  const story={source:'Virtual News',title:headline,day:state.matchDay||0,
    body:event+' · '+rounds[r.round]+'. '+score+outcome+' '+reaction(state,r)}
  const place=state.results[r.event]
  if(r.award&&Number.isInteger(place)){
    story.draw={season:state.season,event:r.event}
    if(place<2){
      const final=eventDraw(state,state.season,r.event,place)[2][0]
      story.body+=' Simulated final · '+final.winner+' beat '+final.loser+' '+final.score+'.'
      if(final.winner===r.name)story.body+=' You went out to the eventual champion.'
    }
  }
  return story
}

// Visit totals cannot tell us how many darts were thrown or missed at doubles.
export function formReport(state,r){
  const current=r.scoring
  if(!current?.visits)return null
  const recent=(state.history||[]).slice(-3).filter(g=>g.scoring?.visits)
  const pace=(current.points/current.visits).toFixed(1)
  let body=pace+' points per visit across '+current.visits+' visits. Best visit · '+current.high+'.'
  let falling=false
  if(recent.length){
    const points=recent.reduce((sum,g)=>sum+g.scoring.points,0)
    const visits=recent.reduce((sum,g)=>sum+g.scoring.visits,0)
    const baseline=(points/visits).toFixed(1)
    falling=Number(pace)<Number(baseline)
    const trend=pace===baseline?'Level with':falling?'Below':'Above'
    body+=' '+trend+' your '+baseline+' average across '+recent.length+' earlier measured '+(recent.length===1?'match':'matches')+'.'
  }
  const measured=drills.map((_,id)=>scores(state,id).at(-1)??11)
  const low=Math.min(...measured)
  const drillId=falling||low===11?2:measured.indexOf(low)
  body+=falling?' Let’s rebuild your scoring rhythm over ten visits.':
    low===11?' Try ten scoring visits to set a practice benchmark.':
    ' Your latest '+drills[drillId].name.toLowerCase()+' score was '+low+'/10. '+(low===10?'See if you can repeat it.':'Aim for '+(low+1)+'/10 next time.')
  return {body,drillId}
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
  const form=formReport(state,r)
  const event=next.results.length
  if(event<tour.length){
    const session=next.plan?.[0]
    const rival=fixture(event,next.round,next.target)
    const advice=r.won?(r.wins[1]?'You held your nerve in the decider.':'A clean sweep. Keep that rhythm.'):
      r.wins[0]?'One leg separated you. Let’s build on that.':'Tough loss. Let’s reset for the next draw.'
    const training=session?' I’ve lined up '+drills[session.id].name.toLowerCase()+' for today.':''
    mail.unshift({source:'Mick · Manager',title:rounds[next.round]+' against '+rival.name,
      day:session?.day??next.matchDay,fixtureKey:[next.season,event,next.round].join('-'),
      ...(form?{drillId:form.drillId}:{}),
      body:advice+(form?' '+form.body:'')+training+' '+tour[event]+' is up next on '+dateLabel(next.matchDay)+
        '. '+rival.name+' is aiming for a '+rival.average+' average. '+rivalStyle(rival.name)+' '+rivalry(next,rival.name)})
  }
  if(event===tour.length&&form){
    mail.unshift({...form,source:'Mick · Manager',day:game.day,title:'Tour review · '+r.name})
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
    body:dateLabel(state.matchDay)+' · First to two legs of 501. Choose your base average before entry. '+rivalStyle(rival.name)+' '+rivalry(state,rival.name)}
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
  const pro=pathway(state)
  const opponent=pro||fixture(event,state.round,state.target||50)
  const title=pro?pro.title:tour[event]+' · '+rounds[state.round]
  const report={
    source:'Mick · Manager',day,drillId:id,
    title:drill.name+' · '+(choice==='log'?score+'/10':'Self-reported'),
    ...(pro?{proNext:pro.id}:{fixtureKey:[state.season,event,state.round].join('-')}),
    body:review+' '+title+' against '+opponent.name+' on '+dateLabel(state.matchDay)+'.'
  }
  return {...next,inbox:[report,...(state.inbox||[])]}
}
