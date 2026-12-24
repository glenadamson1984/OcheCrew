import {newlyEarned} from './virtual-trophies.mjs'
import {dateLabel,trainingBrief,trainingFocus,formReport} from './virtual-calendar.mjs'
import {rivalScoring,tour,nextLeg,settle,rivalStyle} from './virtual-game.mjs'
import {post} from './virtual-budget.mjs'

const stages=[
  ['Qualifying School','Tess Nolan',4,1,0],
  ['Qualifying School','Conor Reed',6,1,0],
  ['Qualifying School','Ava Doyle',8,1,0],
  ['Pro Masters','Remi Laurent',10,2,500],
  ['World Championship · Semi-final','Luca Moss',12,2,0],
  ['World Championship · Final','Zara King',14,3,2000]
]

// Count confirmed results across seasons, including failed qualifying attempts.
function meetings(state,name){
  return (state.proHistory||[]).filter(g=>g?.name===name&&typeof g.won==='boolean')
}

export function proScout(state,name){
  const games=meetings(state,name)
  const last=games.at(-1)
  const notes=[rivalStyle(name)]
  if(!last)return [...notes,'First recorded meeting.'].join(' ')
  const wins=games.filter(g=>g.won).length
  notes.push('Your record against '+name+' is '+wins+'–'+(games.length-wins)+'.')
  if(last.wins?.length===2){
    notes.push('Last meeting · '+(last.title||'Pro circuit')+' · You '+last.wins.join('–')+' '+name+'.')
  }
  const run=games.length-1-games.findLastIndex(g=>g.won!==last.won)
  if(run>=2)notes.push((last.won?'You have':name+' has')+' won the last '+run+' meetings.')
  const close=games.filter(g=>g.wins?.length===2&&Math.min(...g.wins)>0&&Math.abs(g.wins[0]-g.wins[1])===1)
  if(close.length)notes.push('Matches settled in a deciding leg · '+close.length+'.')
  return [...notes,rivalScoring(games)].filter(Boolean).join(' ')
}

function proReaction(state,result){
  const games=meetings(state,result.name)
  const last=games.at(-1)
  const wins=games.filter(g=>g.won).length+Number(result.won)
  const scoring=rivalScoring(games,result)
  const record=' Head-to-head · You '+wins+'–'+(games.length+1-wins)+' '+result.name+'.'+(scoring?' '+scoring:'')
  if(!last)return ' First recorded meeting.'+record
  const run=games.length-1-games.findLastIndex(g=>g.won===result.won)
  if(result.stage===5&&last.stage===5&&last.won!==result.won){
    return (result.won?' You reverse':' '+result.name+' reverses')+' the result of your last world final together.'+record
  }
  if(run>=2)return (result.won?' You end':' '+result.name+' ends')+' a run of '+run+' defeats.'+record
  return record
}

// Derive the next fixture from confirmed matches. A failed qualifier resets
// only the trial. A lost world final sends the player back to the semi.
// Use the same transition for confirmed results and read-only previews.
function nextStage({wins,losses,attempt,stage},won){
  if(stage<3){
    if(won)wins++
    else losses++
    if(losses===2){
      attempt++
      wins=losses=0
    }
    stage=wins===2?3:wins+losses
  }else if(won)stage++
  else if(stage===5)stage=4
  return {wins,losses,attempt,stage}
}

// Rebuild trials from confirmed fixtures without changing saves or granting cards.
// Stage zero starts a fresh trial. A gap in older records cannot prove an outcome.
export function qualifyingTrials(games,season,currentSeason){
  const trials=[]
  const seen=new Set()
  let trial
  for(const game of games){
    if(game.season!==season||![0,1,2].includes(game.stage))continue
    if(game.id!=null){
      if(seen.has(game.id))continue
      seen.add(game.id)
    }
    if(!trial||game.stage===0){
      trial={wins:0,losses:0,matches:[],status:'Incomplete record'}
      trials.push(trial)
    }
    trial.matches.push(game)
  }
  for(const t of trials){
    const complete=t.matches.every((g,i)=>g.stage===i&&typeof g.won==='boolean')
    t.wins=t.matches.filter(g=>g.won===true).length
    t.losses=t.matches.filter(g=>g.won===false).length
    if(!complete||t.matches.length===3&&t.matches[0].won===t.matches[1].won)continue
    if(t.wins===2)t.status='Tour card earned'
    else if(t.losses===2)t.status='Trial lost'
    else if(t===trials.at(-1))t.status=season===currentSeason?'In progress':'Unfinished'
  }
  for(const [i,t] of trials.entries()){
    const note=trialScoring(t,trials[i-1])
    if(note)t.scoringNote=note
  }
  return trials
}

// Weight by player visits. Never compare a partial record to a full trial.
function trialPace(trial){
  if(!trial||trial.status==='Incomplete record')return null
  let points=0,visits=0
  for(const {scoring:s} of trial.matches){
    if(!Number.isInteger(s?.visits)||s.visits<=0||!Number.isFinite(s.points)||
      s.points<0||s.points>180*s.visits)return null
    points+=s.points
    visits+=s.visits
  }
  return {average:(points/visits).toFixed(1),visits}
}

function trialScoring(trial,previous){
  const pace=trialPace(trial)
  if(!pace)return ''
  const note='Trial average · '+pace.average+' points per visit across '+pace.visits+' visits.'
  if(previous?.status!=='Trial lost'||!['Trial lost','Tour card earned'].includes(trial.status))return note
  const prior=trialPace(previous)
  if(!prior)return note
  const change=Number(pace.average)-Number(prior.average)
  const trend=change===0?'Level with':change>0?'Above':'Below'
  return note+' '+trend+' your previous trial average of '+prior.average+'.'
}

export function proStakes(p){
  if(!p?.id)return null
  function outcome(won){
    const next=nextStage(p,won)
    if(next.stage===6)return 'You win the world title.'
    const [title,name]=stages[next.stage]
    if(next.attempt>p.attempt)return `This trial ends. Retry free in trial ${next.attempt} against ${name}.`
    if(next.stage<3){
      const record=next.wins?'One win from a tour card':'One more loss ends this trial'
      return next.stage===2?`Face ${name} in a tour card decider.`:`${record}. Next up · ${name}.`
    }
    if(p.stage<3)return `You earn a season tour card and face ${name} in the ${title}.`
    if(!won)return `Retry the ${title} against ${name} for free.`
    return `Advance to the ${title} against ${name}.`
  }
  return {win:outcome(true),loss:outcome(false)}
}

export function pathway(state){
  if(state.results.length!==tour.length)return null
  const games=(state.proHistory||[]).filter(g=>g.season===state.season)
  const initial={wins:0,losses:0,attempt:1,stage:0}
  const progress={...games.reduce((p,g)=>nextStage(p,g.won),initial),games}
  const {stage}=progress
  if(stage===6)return progress
  const [title,name,offset,goal,award]=stages[stage]
  const id='pro-'+state.season+'-'+games.length
  const ready=state.proReady===id
  return {...progress,title,name,goal,award,average:Math.min(110,(state.target||50)+offset),
    day:(state.matchDay||0)+(ready?0:7),id,ready}
}

// Preview the same Tuesday drill on the result screen and Career home.
export function proSession(state,p){
  if(!p?.id||p.ready||state.hideTraining)return null
  // The last result is already in proHistory. Exclude it from its own baseline.
  const id=p.stage===5?0:trainingFocus(state,p.games.at(-1),state.proHistory?.slice(0,-1))
  return {day:p.day-4,id}
}

// The result has already been settled. Only dismiss it if the next fixture
// can be prepared in the same save, without replaying the award or the match.
export function continueProResult(state,fixtureId,skip=false){
  if(!state.result?.pro)return state
  const cleared={...state,result:null}
  const next=preparePro(cleared,fixtureId,skip)
  return next===cleared?state:next
}

// Keep the scheduled Saturday fixed through training, reloads and retries.
export function preparePro(state,fixtureId,skip=false){
  const p=pathway(state)
  if(!p?.id||p.id!==fixtureId||p.ready||state.match||state.result||state.plan?.length)return state
  const session=skip?null:proSession(state,p)
  const plan=session?[session]:[]
  const stakes=proStakes(p)
  const note={source:'Mick · Manager',title:p.title+' · '+p.name,day:plan[0]?.day??p.day,
    proNext:p.id,...(plan.length?{drillId:session.id,trainingFor:p.day}:{}),body:
      'You face '+p.name+' on '+dateLabel(p.day)+'. First to '+p.goal+' in 501. Entry is free. '+proScout(state,p.name)+
      ' If you win · '+stakes.win+' If you lose · '+stakes.loss+(plan.length?' '+trainingBrief(state,session.id):'')}
  return {...state,plan,matchDay:p.day,proReady:p.id,inbox:[note,...(state.inbox||[])]}
}

export function startPro(state){
  const p=pathway(state)
  if(!p?.ready||state.plan?.length||state.match||state.result)return state
  const {name,average,goal,id,title}=p
  return {...state,match:nextLeg({name,average,goal,pro:id,title,start:501,wins:[0,0]})}
}

export function settlePro(state){
  const p=pathway(state)
  if(!p?.id||p.id!==state.match?.pro||!state.match.board.left.includes(0))return state
  const next=settle(state)
  if(next.match)return next
  const r=next.result
  const award=r.won?p.award:0
  const record={...r,id:p.id,season:state.season,stage:p.stage,day:p.day,title:p.title,award}
  next.matchDay=p.day
  next.proReady=null
  next.proHistory=[...(state.proHistory||[]),record]
  const after=pathway(next)
  const card=p.stage<3&&after.stage===3
  const title=after.stage===6?'World champion!':card?'Tour card secured!':
    after.attempt>p.attempt?'A fresh trial awaits':r.won?'Victory over '+r.name:r.name+' wins the match'
  const detail=after.stage===6?'Your world title is in the Trophy Room.':
    card?'Your card unlocks the Pro Masters for this season.':
    after.attempt>p.attempt?'Two losses end this trial. Retry for free with a clean slate.':
    after.stage<3?'Trial '+after.attempt+' · '+after.wins+' won, '+after.losses+' lost. Two wins earn a card.':
    'Next up · '+after.title+' against '+after.name+'.'
  const body=p.title+' · You '+r.wins.join('–')+' '+r.name+'. '+detail+
    (award?' You earned €'+award+' in virtual funds.':'')+proReaction(state,record)
  // Compare with previously confirmed qualifying and pro games only.
  const form=formReport(state,r,state.proHistory||[])
  if(form){
    const verdict=r.won?'You beat '+r.name+' '+r.wins.join('–')+'.':
      r.wins[0]?'You took '+r.wins[0]+(r.wins[0]===1?' leg':' legs')+' off '+r.name+'.':'A tough loss to '+r.name+'.'
    form.body=verdict+' '+form.body
    if(card||after.attempt>p.attempt){
      const trial=qualifyingTrials(after.games,state.season,state.season).at(-1)
      if(trial?.scoringNote)form.body+=' '+trial.scoringNote
    }
  }
  const unlocks=newlyEarned(state,next)
  next.result={...r,pro:true,title,body,form,unlocks}
  next.inbox=[{source:'Virtual News',title,body,day:p.day,proNext:after.id},...(state.inbox||[])]
  if(form)next.inbox.splice(1,0,{...form,source:'Mick · Manager',title:p.title+' · '+r.name+' review',
    day:p.day,proNext:after.id})
  return award?post(next,p.id,'S'+state.season+' · '+p.title,award):next
}
