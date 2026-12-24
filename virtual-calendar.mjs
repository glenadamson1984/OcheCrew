// Day zero is Saturday. Career time never reads the device clock.
export function dateLabel(day){
  return new Date(Date.UTC(2027,0,2+day)).toLocaleDateString('en-IE',{
    weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'
  })
}

export const checkoutRoutes=new Map([
  [41,'S9 → D16'],[52,'S20 → D16'],[64,'T16 → D8'],[72,'T16 → D12'],[80,'T20 → D10']
])

export const drills=[
  {name:'Checkout combinations',instructions:'Try each finish twice, up to three darts per try. Count finishes on a double or bull.',targets:Array.from(checkoutRoutes,([points,route])=>points+' · '+route)},
  {name:'Doubles ladder',instructions:'Take two turns at each double. Throw up to three darts per turn. Count one success if you hit the target.',targets:['D20','D16','D12','D10','D8']},
  {name:'Scoring rhythm',instructions:'Throw ten visits of three darts. Count how many visits score 60 or more.',targets:['Aim for 20s for five visits, then 19s for five.']}
]

// Early saves stored totals without a choice. Explicit skips and self-reports
// never supply a benchmark, even if an old draft total is still present.
export function measuredSession(s){
  return (s.choice==='log'||s.choice===undefined)&&validTotal(s.score)
}

export function scores(state,id){
  return (state.sessions||[]).filter(s=>s.id===id&&measuredSession(s)).map(s=>s.score)
}

export function drillRecord(state,id){
  const totals=scores(state,id)
  return {count:totals.length,recent:totals.slice(-5),
    best:totals.length?totals.reduce((best,n)=>Math.max(best,n)):null}
}

// Compare equal-sized windows only when the latest measured scores tie.
function practiceFocus(state){
  const records=drills.map((_,id)=>({id,recent:scores(state,id).slice(-3)}))
    .filter(r=>r.recent.length)
  if(!records.length)return {}
  const low=Math.min(...records.map(r=>r.recent.at(-1)))
  const tied=records.filter(r=>r.recent.at(-1)===low)
  const count=Math.min(...tied.map(r=>r.recent.length))
  if(tied.length===1||count===1)return {id:tied[0].id,low}
  const totals=tied.map(r=>r.recent.slice(-count).reduce((sum,n)=>sum+n,0))
  const least=Math.min(...totals)
  const id=tied[totals.indexOf(least)].id
  if(totals.filter(n=>n===least).length>1)return {id,low}
  const comparison=tied.map((r,i)=>drills[r.id].name+' '+totals[i]+'/'+count*10).join(' · ')
  return {id,low,reason:'Your lowest recent scores tied at '+low+'/10. Over the last '+count+
    ' measured sessions each, '+drills[id].name+' had the fewest successes. '+comparison+'.'}
}

export function focusReason(state,id){
  const focus=practiceFocus(state)
  return focus.id===id ? (focus.reason??'') : ''
}

// Snapshot the scheduled drill in the dated briefing. Later scores or swaps
// must not rewrite what Mick suggested on that day.
export function trainingBrief(state,id){
  const drill=drills[id]
  const last=scores(state,id).at(-1)
  const goal=last===undefined?'Log a score to set your benchmark.':
    'Last measured score · '+last+'/10. '+(last===10?'Try to repeat it.':'Aim for '+(last+1)+'/10.')
  const reason=focusReason(state,id)
  return 'Optional session · '+drill.name+' · 10 attempts. '+drill.instructions+' '+
    drill.targets.join(' / ').replace(/\.$/,'')+'. '+goal+(reason?' '+reason:'')
}

// Use the same evidence as Mick's match review. When a save lacks visit
// totals, rely on measured practice or keep the calendar's default drill.
export function trainingFocus(state,result,history,fallback=0){
  const review=result&&formReport(state,result,history)
  if(review)return review.drillId
  return practiceFocus(state).id??fallback
}

export function scheduleTraining(state){
  if(state.result?.event===undefined || state.results.length===4)return state
  const day=state.matchDay||0
  const newCity=state.round===0
  const matchDay=day+(newCity?14:7)
  const focus=state.round===2?0:trainingFocus(state,state.result,state.history,newCity?2:0)
  const order=newCity?[focus,...[2,1,0].filter(id=>id!==focus)]:[focus]
  const offsets=[3,7,10]
  return {...state,matchDay,plan:state.hideTraining?[]:order.map((id,i)=>({day:day+offsets[i],id}))}
}

export function sessionScore(attempts){
  return attempts.length===10&&attempts.every(a=>typeof a==='boolean')?
    attempts.filter(Boolean).length:null
}

export function scoringPractice(state){
  if(state.hideTraining||!Number.isInteger(state.matchDay))return null
  return state.sessions?.findLast(s=>s.matchDay===state.matchDay&&s.id===2&&
    s.choice==='log'&&validTotal(s.score)&&(!s.guided||
      (Array.isArray(s.attempts)&&sessionScore(s.attempts)===s.score)))
}

export function validTotal(value){
  return Number.isInteger(value)&&value>=0&&value<=10
}

// A draft belongs only to the active session. Clearing the input or making
// it invalid removes the previous total so it cannot reappear on reload.
export function draftTraining(state,day,id,value){
  const session=state.plan?.[0]
  if(!session||state.match||state.result||session.day!==day||session.id!==id)return state
  const draft=validTotal(value)?value:undefined
  if(session.draft===draft)return state
  const updated={...session}
  if(draft===undefined)delete updated.draft
  else updated.draft=draft
  return {...state,plan:[updated,...state.plan.slice(1)]}
}

// Show the destination of each choice without resolving the session.
export function trainingStops({plan=[],matchDay,hideTraining}){
  if(!plan.length)return null
  const next=!hideTraining&&plan[1]
  const match=dateLabel(matchDay)+' · Match day'
  return {
    next:next?dateLabel(next.day)+' · '+drills[next.id].name:match,
    skipAll:next?match:null
  }
}

export function resolveTraining(state,day,choice,score=null){
  const session=state.plan?.[0]
  if(!session||session.day!==day||state.match||state.result)return state
  if(!['skip','done','log','skipAll'].includes(choice))return state
  if(choice==='log'&&!validTotal(score))return state
  const count=choice==='skipAll'?state.plan.length:1
  const records=state.plan.slice(0,count).map(({draft,...s})=>({...s,matchDay:state.matchDay,choice:choice==='skipAll'?'skip':choice,score:choice==='log'?score:null}))
  // Hiding prompts keeps today's decision intact. Future sessions that
  // were never reached must not become recorded skips or completions.
  return {...state,plan:state.hideTraining?[]:state.plan.slice(count),sessions:[...(state.sessions||[]),...records]}
}

// Visit totals cannot tell us how many darts were thrown or missed at doubles.
export function formReport(state,r,history=state.history){
  const current=r.scoring
  if(!current?.visits)return null
  const recent=(history||[]).slice(-3).filter(g=>g.scoring?.visits)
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
  const {id,low,reason}=practiceFocus(state)
  const drillId=falling?2:(id??2)
  const drill=scoringPractice(state)
  const rhythm=current.rhythm
  if(drill&&rhythm?.turns){
    body+=' Visits of 60+ · Practice '+drill.score+'/10 · Match '+rhythm.hits+'/'+rhythm.turns+
      ' across visits starting above 170.'
  }
  const summary=body
  body+=falling?' Let’s rebuild your scoring rhythm over ten visits.':
    low===undefined?' Try ten scoring visits to set a practice benchmark.':
    ' Your latest '+drills[drillId].name.toLowerCase()+' score was '+low+'/10. '+(low===10?'See if you can repeat it.':'Aim for '+(low+1)+'/10 next time.')
  if(!falling&&reason)body+=' '+reason
  return {body,summary,drillId}
}

// Anchor completed sessions to their actual fixture. Older scores still count
// in trends, but without a fixture date we cannot assign them to a particular week.
export function fixturePlan(state){
  const {matchDay,plan=[],sessions=[]}=state
  if(!Number.isInteger(matchDay))return null
  const rows=[]
  const latest=new Map()
  for(const s of sessions){
    const previous=latest.get(s.id)
    const logged=measuredSession(s)
    if(logged)latest.set(s.id,s.score)
    if(s.matchDay!==matchDay||!drills[s.id])continue
    const status=logged?s.score+'/10':s.choice==='skip'?'Skipped':
      s.choice==='done'?'Self-reported':'No score'
    const row={day:s.day,name:drills[s.id].name,status}
    if(logged){
      const change=s.score-previous
      row.comparison=previous===undefined?'First recorded score':
        change===0?'Matched your previous score':
        (change>0?'Up ':'Down ')+Math.abs(change)+' from '+previous+'/10'
    }
    rows.push(row)
  }
  if(!rows.length&&!plan.length)return null
  const days=matchDay-(plan[0]?.day??matchDay)
  const visible=state.hideTraining?plan.slice(0,1):plan
  for(const [i,s] of visible.entries()){
    rows.push({day:s.day,name:drills[s.id].name,status:i?'Optional':'Today',current:i===0})
  }
  rows.push({day:matchDay,name:'Match day',status:days?'Upcoming':'Today',current:!days})
  return {days,rows}
}

// Move an upcoming drill to today without moving dates or resolving a session.
// Match both the date and drill so a repeated tap can't reverse the change.
export function swapTraining(state,day,current,requested){
  const today=state.plan?.[0]
  if(!today||state.match||state.result||today.day!==day||today.id!==current||
    today.attempts?.length||validTotal(today.draft)||!Number.isInteger(requested)||!drills[requested])return state
  const index=state.plan.findIndex(s=>s.id===requested)
  if(index<=0||state.plan[index].attempts?.length||validTotal(state.plan[index].draft))return state
  const plan=state.plan.slice()
  plan[0]={...today,id:requested}
  plan[index]={...plan[index],id:current}
  return {...state,plan}
}
