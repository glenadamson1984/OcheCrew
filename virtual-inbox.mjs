import {careerTargets,sessionScore,targetAdvice} from './guided-drills.mjs'
import {balance,entryCost,pubPrize} from './virtual-budget.mjs'
import {pathway} from './virtual-school.mjs'
import {openingPairs,opponentPreview,eventDraw,rankings,rivalForm} from './virtual-rankings.mjs'
import {rivalScoring,tour,prizes,rounds,fixture,rivalStyle,cpu,rivals} from './virtual-game.mjs'
import {drillRecord,measuredSession,swapTraining,trainingFocus,trainingBrief,formReport,dateLabel,scheduleTraining,drills,resolveTraining,scores} from './virtual-calendar.mjs'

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
  return [...notes,rivalScoring(games)].filter(Boolean).join(' ')
}

export function reaction(state,r){
  const games=meetings(state,r.name)
  return [rivalVerdict(games,r),rivalScoring(games,r)].filter(Boolean).join(' ')
}

function rivalVerdict(games,r){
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
    story.body+=' World Rankings · '+rankings(state).update
  }
  return story
}

export {formReport} from './virtual-calendar.mjs'

// The free Saturday between cities has a fictional exhibition. Use a separate
// random stream so training choices cannot change results or affect match play.
function exhibition(state,event,day){
  const upcoming=fixture(event,0,state.target||50)
  let seed=(state.season*1009+event*79+day)>>>0
  const random=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  const others=rivals.filter(name=>name!==upcoming.name)
  const opponent=others[Math.floor(random()*others.length)]
  const players=[upcoming.name,opponent]
  const pace=[upcoming.average,upcoming.average+(random()<0.5?-5:5)]
  const wins=[0,0]
  // Follow the next rival (side zero) even when the throw alternates.
  // Observe the existing simulation without taking any extra random draws.
  let points=0,visits=0,high=0
  const finishes=[]
  const opening=Math.floor(random()*2)
  while(!wins.includes(2)){
    const left=[501,501]
    let turn=(opening+wins[0]+wins[1])%2
    for(let visit=0;visit<500;visit++){
      const score=cpu(left[turn],pace[turn],random,players[turn])
      if(turn===0){
        visits++
        points+=score
        high=Math.max(high,score)
      }
      left[turn]-=score
      if(!left[turn]){
        finishes.push({side:turn,score,left:left[1-turn]})
        wins[turn]++
        break
      }
      if(visit===499)return null
      turn=1-turn
    }
  }
  const winner=wins.indexOf(2)
  const loser=1-winner
  const upset=pace[winner]<pace[loser]
  const comeback=finishes[0].side!==winner
  const last=finishes.at(-1)
  const title=comeback?players[winner]+' rallies from a leg down':
    upset?players[winner]+' upsets '+players[loser]:
    wins[loser]?players[winner]+' takes the deciding leg':players[winner]+' wins in straight legs'
  return {source:'Virtual News',title,day,exhibition:true,fixtureKey:[state.season,event,0].join('-'),
    body:'Simulated exhibition · '+players[winner]+' beat '+players[loser]+' 2–'+wins[loser]+
      ' in a non-ranking 501 match. '+players[winner]+' checked out '+last.score+
      ' with '+players[loser]+' on '+last.left+'. '+upcoming.name+' averaged '+(points/visits).toFixed(1)+
      ' points per visit across '+visits+' visits, with a best of '+high+'. You face '+upcoming.name+' at the '+tour[event]+' on '+dateLabel(state.matchDay)+'.'}
}

function worldUpdate(fromDay,next){
  const event=next.results.length
  const day=next.matchDay-7
  const today=next.plan?.[0]?.day??next.matchDay
  if(!event||event>=tour.length||next.round!==0||!(fromDay<day&&day<=today))return next
  const inbox=next.inbox||[]
  if(inbox.some(m=>m.exhibition&&m.day===day))return next
  const news=exhibition(next,event,day)
  if(!news)return next
  const index=inbox.findIndex(m=>m.day<=day)
  const mail=inbox.slice()
  mail.splice(index<0?mail.length:index,0,news)
  return {...next,inbox:mail}
}

// Snapshot the first two finishes before Continue schedules Belfast.
// A placing establishes the knockout record even on pre-history saves.
export function halfwayReview(state){
  if(state.result?.event!==1||state.results.length!==2||state.round!==0)return null
  const [galway,cork]=state.results
  const labels=['quarter-finalist','semi-finalist','runner-up','champion']
  if(![galway,cork].every(n=>Number.isInteger(n)&&n>=0&&n<=3))return null
  const wins=galway+cork
  const losses=Number(galway<3)+Number(cork<3)
  const record=`Galway · ${labels[galway]}. Cork · ${labels[cork]}. Match record · ${wins} won, ${losses} lost.`
  const advice=cork>galway?'You went further in Cork. Take that form to Belfast.':
    cork===3?'Two titles in two events. Can you make it three?':
    cork<galway?'Galway showed how far you can go. Reset for Belfast.':
    ['Aim for your first round win in Belfast.','One more win gets you to a final.','Two finals already. Let’s chase that first title.'][cork]
  const earnings=prizes[galway]+prizes[cork]
  let budget=`Virtual prizes so far this season · €${earnings.toLocaleString('en-IE')}.`
  if(state.ledger){
    const funds=balance(state)
    const fee=entryCost(state)
    const gap=fee-funds
    const needed=Math.ceil(gap/pubPrize)
    budget+=` Balance at Cork · €${funds}. Belfast entry · €${fee}. `+
      (gap>0?`You’re €${gap} short. ${needed} ${needed===1?'win':'wins'} at the Lantern would cover it. Entry there is free.`:
        `Entering would leave €${funds-fee}.`)
  }
  return {source:'Mick · Manager',title:'Irish Tour halfway review · Season '+state.season,
    day:state.matchDay??0,fixtureKey:[state.season,2,0].join('-'),body:[record,advice,budget].join(' ')}
}

// Snapshot the published ties so archived mail never changes with a later draw.
function drawBrief(season,event){
  const pairs=openingPairs(season,event).map(pair=>pair.join(' vs '))
  return {near:pairs.slice(0,2).join(' · '),far:pairs.slice(2).join(' · ')}
}

// A dated briefing only includes wins already recorded at that point.
function drawProgress(state,event,rival){
  const lines=[]
  for(let round=0;round<state.round;round++){
    const win=state.history.find(g=>g.season===state.season&&g.event===event&&g.round===round&&g.won)
    if(!win)continue
    const score=Array.isArray(win.wins)&&win.wins.length===2?win.wins.join('–'):'beat'
    lines.push(rounds[round]+' · You '+score+' '+win.name)
  }
  lines.push(rounds[state.round]+' · You vs '+rival.name)
  return lines.join('\n')
}

// Preview the invitation without preparing a fixture or moving the calendar.
export function qualifyingInvitation(state){
  if(state.result?.event!==tour.length-1)return null
  const p=pathway(state)
  if(!p?.id||p.games.length||p.ready)return null
  return {source:'Mick · Manager',day:state.matchDay||0,proNext:p.id,
    title:'Season '+state.season+' · Qualifying School invitation',
    body:'You finished all four Irish Tour events. Your first trial is free. Face '+p.name+
      ' on '+dateLabel(p.day)+' in one leg of 501. Win twice before two losses to earn a season tour card and unlock the Pro Masters. After two losses you can retry for free.'}
}

// Record the finished fixture and deliver the new draw together on Continue.
// Older browser saves may have a pending result but no inbox or match history.
export function continueTour(state,skipTraining=false){
  const r=state.result
  if(!r)return state
  if(r.event===undefined)return {...state,result:null}
  const id=[state.season,r.event,r.round].join('-')
  if(state.history?.some(g=>g.id===id))return {...state,result:null}
  const game={...r,id,season:state.season,day:state.matchDay||0}
  if(r.won&&state.round===r.round+1&&r.round<2)game.fixedDraw=true
  const scheduled={...scheduleTraining(state),result:null,history:[...(state.history||[]),game]}
  // Resolve the whole gap before dating the briefing and processing world results.
  const next=skipTraining&&scheduled.plan?.length&&scheduled.results.length<tour.length
    ?resolveTraining(scheduled,scheduled.plan[0].day,'skipAll'):scheduled
  const invitation=qualifyingInvitation(state)
  const mail=[report(state,r),...(invitation?[invitation]:[]),...(state.inbox||[])]
  const review=halfwayReview(state)
  if(review)mail.unshift(review)
  const form=formReport(state,r)
  const event=next.results.length
  if(event<tour.length){
    const session=next.plan?.[0]
    const rival=fixture(event,next.round,next.target)
    const scout=rivalForm(next,rival.name)
    const route=opponentPreview(next)
    const advice=r.won?(r.wins[1]?'You held your nerve in the decider.':'A clean sweep. Keep that rhythm.'):
      r.wins[0]?'One leg separated you. Let’s build on that.':'Tough loss. Let’s reset for the next draw.'
    const training=session?' '+trainingBrief(next,session.id):''
    mail.unshift({source:'Mick · Manager',title:rounds[next.round]+' against '+rival.name,
      day:session?.day??next.matchDay,fixtureKey:[next.season,event,next.round].join('-'),
      ...(session?{drillId:session.id,trainingFor:next.matchDay}:{}),
      ...(next.round===0?{openingDraw:drawBrief(next.season,event)}:
        route?{drawProgress:drawProgress(next,event,rival)}:{}),
      body:advice+(form?' '+form.summary:'')+' '+tour[event]+' is up next on '+dateLabel(next.matchDay)+
        '. '+rival.name+' is aiming for a '+rival.average+' average. '+rivalStyle(rival.name)+' '+rivalry(next,rival.name)+(scout?' '+scout.note:'')+(route?' '+route:'')+training})
  }
  if(event===tour.length&&form){
    mail.unshift({...form,source:'Mick · Manager',day:game.day,title:'Tour review · '+r.name})
  }
  return worldUpdate(game.day,{...next,inbox:mail})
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
  const invitation={invitationSeason:state.season,source:'Mick · Manager',day:openingDay,
    title:'Season '+state.season+' · Your Galway invitation',
    body:'Welcome to the Irish Tour. We start at the '+tour[0]+' on '+dateLabel(matchDay)+
      '. I’ll bring you the draw before you decide whether to enter. Practice is optional and won’t change your opponent’s average.'}
  return {...state,openingDay,matchDay,openedSeason:state.season,
    inbox:[invitation,...(state.inbox||[])]}
}

// Preview and schedule the same optional session without changing the save.
export function openingSession(state){
  if(state.openingDay==null||state.hideTraining)return null
  const id=trainingFocus(state)
  return {day:state.matchDay-4,id}
}

export function advanceOpening(state,season,skip=false){
  if(state.openingDay==null||state.season!==season||state.match||state.result)return state
  const rival=fixture(0,0,50)
  const session=skip?null:openingSession(state)
  const plan=session?[session]:[]
  const draw={source:'Irish Tour · Draw',day:plan[0]?.day??state.matchDay,
    title:tour[0]+' · '+rounds[0]+' against '+rival.name,
    openingDraw:drawBrief(season,0),
    fixtureKey:[season,0,0].join('-'),
    ...(session?{drillId:session.id,trainingFor:state.matchDay}:{}),
    body:dateLabel(state.matchDay)+' · First to two legs of 501. Choose your base average before entry. '+rivalStyle(rival.name)+' '+rivalry(state,rival.name)+
      (session?' '+trainingBrief(state,session.id):'')}
  return {...state,openingDay:null,plan,inbox:[draw,...state.inbox]}
}

// Keep one current revision per date, preserving the original briefing and
// unrelated messages (including exhibitions on the same Saturday).
export function reviseTraining(state,day,current,requested){
  const next=swapTraining(state,day,current,requested)
  const event=state.results.length
  if(next===state||state.hideTraining||event>=tour.length)return next
  const fixtureKey=[state.season,event,state.round].join('-')
  const later=next.plan.slice(1).map(s=>dateLabel(s.day)+' · '+drills[s.id].name)
  const rival=fixture(event,state.round,state.target)
  const note={
    source:'Mick · Manager',day,fixtureKey,drillId:requested,trainingFor:next.matchDay,planUpdate:true,
    title:'Updated plan · '+drills[requested].name,
    body:trainingBrief(next,requested)+' Still to come · '+later.join('. ')+
      '. You face '+rival.name+' at the '+tour[event]+' on '+dateLabel(state.matchDay)+'.'
  }
  const history=(state.inbox||[]).filter(m=>!(m.planUpdate&&m.day===day&&m.fixtureKey===fixtureKey))
  return {...next,inbox:[note,...history]}
}

// Only announce the drill reached by this decision. The order may have
// changed since the draw, and an exhibition can fall on the same Saturday.
function advanceTraining(day,next){
  const updated=worldUpdate(day,next)
  const session=updated.plan[0]
  const event=updated.results.length
  if(!session||updated.hideTraining||event>=tour.length)return updated
  const {name}=fixture(event,updated.round,updated.target)
  const note={
    source:'Mick · Manager',day:session.day,drillId:session.id,trainingFor:updated.matchDay,
    fixtureKey:[updated.season,event,updated.round].join('-'),
    title:drills[session.id].name+' · '+(updated.matchDay-session.day)+' days to '+tour[event],
    body:'You face '+name+' in the '+rounds[updated.round].toLowerCase()+' on '+dateLabel(updated.matchDay)+
      '. '+trainingBrief(updated,session.id)
  }
  return {...updated,inbox:[note,...(updated.inbox||[])]}
}

function formatTargets(progress){
  return progress.targets.map(({name,latest,attempts,change})=>
    name+' · '+latest+'/'+attempts+(change===null?'':' · Previously '+(latest-change)+'/'+attempts)
  ).join('\n')
}

// Older reports saved only the total. Rebuild their view from complete sets
// in play order, keeping the original message indices and saved data intact.
export function inboxReports(state){
  const messages=state.inbox||[]
  const pending=new Map()
  messages.forEach((m,i)=>{
    if(m.guidedResults||m.source!=='Mick · Manager'||!Number.isInteger(m.day)||
      !Number.isInteger(m.drillId)||!drills[m.drillId]||m.trainingFor!=null||!String(m.title).endsWith('/10'))return
    const key=m.day+'-'+m.drillId+'-'+m.title
    pending.set(key,pending.has(key)?null:i)
  })
  if(!pending.size)return messages
  const view=messages.slice()
  const last=new Map()
  for(const record of state.sessions||[]){
    const {id,day,score,attempts}=record
    if(!drills[id]||record.choice!=='log'||record.guided!==true||!Number.isInteger(score)||
      !Array.isArray(attempts)||sessionScore(attempts)!==score)continue
    const key=day+'-'+id+'-'+drills[id].name+' · '+score+'/10'
    const i=pending.get(key)
    if(i!=null&&view[i]!==messages[i]){
      // Two matching saved sessions leave no reliable link to this report.
      view[i]=messages[i]
      pending.delete(key)
    }else if(i!=null){
      const sessions=last.has(id)?[last.get(id),record]:[record]
      view[i]={...messages[i],guidedResults:formatTargets(careerTargets({sessions},id))}
    }
    last.set(id,record)
  }
  return view
}

// Resolve the decision and record its feedback in one account save.
export function reviewTraining(state,day,choice,score,guided=false){
  if(guided&&(choice!=='log'||sessionScore(state.plan?.[0]?.attempts||[])!==score))return state
  const next=resolveTraining(state,day,choice,score)
  if(next===state)return state
  if(choice==='skip'||choice==='skipAll')return advanceTraining(day,next)
  const {id}=state.plan[0]
  const drill=drills[id]
  const previous=scores(state,id).at(-1)
  let guidedResults=''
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
    let followUp=''
    let advice=''
    if(guided){
      next.sessions.at(-1).guided=true
      const focus=careerTargets(state,id)?.focus
      const progress=careerTargets(next,id)
      // Freeze the comparison here so future practice cannot rewrite old reports.
      guidedResults=formatTargets(progress)
      const target=progress.targets.find(t=>t.name===focus)
      if(target){
        const trend=target.change===0?'Held steady at':target.change>0?'Improved to':'Dropped to'
        followUp=`Last focus · ${focus}. ${trend} ${target.latest}/${target.attempts}`+
          (target.change===0?'. ':` from ${target.latest-target.change}/${target.attempts}. `)
      }
      advice=targetAdvice(progress)
    }
    const {best}=drillRecord(state,id)
    const milestone=best!==null&&score>best?'New career best for this drill. Your previous best was '+best+'/10. ':''
    review=score+'/10. '+comparison+' '+milestone+followUp+(advice||cue)+' '+goal
  }
  const event=state.results.length
  const pro=pathway(state)
  const opponent=pro||fixture(event,state.round,state.target||50)
  const title=pro?pro.title:tour[event]+' · '+rounds[state.round]
  const report={
    source:'Mick · Manager',day,drillId:id,
    title:drill.name+' · '+(choice==='log'?score+'/10':'Self-reported'),
    ...(pro?{proNext:pro.id}:{fixtureKey:[state.season,event,state.round].join('-')}),
    ...(guidedResults?{guidedResults}:{}),
    body:review+' '+title+' against '+opponent.name+' on '+dateLabel(state.matchDay)+'.'
  }
  return advanceTraining(day,{...next,inbox:[report,...(state.inbox||[])]})
}

// Index in play order so archived changes never include later scores.
export function trainingIndex(state){
  const index=new Map()
  const previous=new Map()
  for(const record of state.sessions||[]){
    const {id,day,matchDay,score}=record
    if(!drills[id])continue
    const measured=measuredSession(record)
    const change=measured&&previous.has(id)?score-previous.get(id):null
    if(measured)previous.set(id,score)
    if(Number.isInteger(day)&&Number.isInteger(matchDay)){
      index.set(matchDay+'-'+day,{record,measured,change})
    }
  }
  return index
}

// A briefing is a snapshot. Derive its outcome from the actual session,
// leaving feedback, older unlinked messages and the unread count alone.
export function briefingStatus(state,message,index=trainingIndex(state)){
  const {trainingFor,day,drillId}=message
  if(!Number.isInteger(trainingFor)||!Number.isInteger(day)||!drills[drillId])return ''
  const result=index.get(trainingFor+'-'+day)
  const record=result?.record
  const active=state.matchDay===trainingFor&&state.plan?.[0]?.day===day?state.plan[0]:null
  const session=record||active
  if(!session||!drills[session.id])return ''
  const change=session.id===drillId?'':'Swapped to '+drills[session.id].name+' · '
  if(!record)return change+'Today’s drill'
  if(record.choice==='skip')return change+'Skipped'
  if(record.choice==='done')return change+'Self-reported · No score'
  if(result.measured){
    const delta=result.change
    const trend=delta===null?'':delta===0?' · Unchanged':delta>0?' · Up '+delta:' · Down '+Math.abs(delta)
    return change+'Recorded '+record.score+'/10'+trend
  }
  return ''
}

// Keep original positions so two messages from the same day remain distinct.
export function fixtureMail(state){
  if(state.openingDay!=null)return m=>m.invitationSeason===state.season
  const pro=pathway(state)
  if(pro)return m=>!!pro.id&&m.proNext===pro.id
  const key=[state.season,state.results.length,state.round].join('-')
  return m=>m.fixtureKey===key
}

// Open messages can already be marked read. A numeric offset into the
// remaining unread messages would skip one record per open report.
export function inboxPage(indices,displayed,limit=10){
  const seen=new Set(displayed)
  const remaining=indices.filter(i=>!seen.has(i))
  return {page:remaining.slice(0,limit),total:seen.size+remaining.length}
}

export function inboxMatches(messages,filter='all',query='',current,state={},index=trainingIndex(state)){
  const terms=query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const indices=[]
  const seen=new Set()
  messages.forEach((m,i)=>{
    if(filter==='training'||filter==='measured'){
      // Newest first. Only the revised briefing represents a swapped date.
      const key=m.trainingFor+'-'+m.day
      if(!Number.isInteger(m.trainingFor)||!Number.isInteger(m.day)||seen.has(key))return
      if(filter==='measured'&&!index.get(key)?.measured)return
      seen.add(key)
    }
    if(filter==='fixture'&&!current?.(m))return
    if(filter==='unread'&&m.read)return
    if(filter==='guided'&&!(typeof m.guidedResults==='string'&&m.guidedResults))return
    if(filter==='manager'&&m.source!=='Mick · Manager')return
    if(filter==='news'&&m.source!=='Virtual News')return
    if(filter==='draws'&&!m.draw&&!m.openingDraw&&!m.drawProgress&&m.source!=='Irish Tour · Draw')return
    if(terms.length){
      const text=[m.source,m.title,m.body,m.guidedResults,m.drawProgress,m.openingDraw?.near,m.openingDraw?.far,dateLabel(m.day),briefingStatus(state,m,index)].join(' ').toLowerCase()
      if(!terms.every(term=>text.includes(term)))return
    }
    indices.push(i)
  })
  return indices
}

// Training filters return one briefing per session, newest first. Summarise
// all matches before paging and use the drill actually played after swaps.
export function trainingSummary(messages,indices,index){
  const groups=new Map()
  for(const i of indices){
    const m=messages[i]
    const result=index.get(m.trainingFor+'-'+m.day)
    if(!result)continue
    const {id,score,choice}=result.record
    if(!result.measured&&choice!=='done'&&choice!=='skip')continue
    const group=groups.get(id)||{id,measured:0,latest:null,previous:null,best:null,reported:0,skipped:0}
    if(result.measured){
      if(group.measured===0)group.latest=score
      if(group.measured===1)group.previous=score
      group.best=Math.max(group.best??0,score)
      group.measured++
    }else if(choice==='done')group.reported++
    else group.skipped++
    groups.set(id,group)
  }
  return [...groups.values()]
}
