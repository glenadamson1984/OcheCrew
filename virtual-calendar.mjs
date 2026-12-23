// Day zero is Saturday. Career time never reads the device clock.
export function dateLabel(day){
  return new Date(Date.UTC(2027,0,2+day)).toLocaleDateString('en-IE',{
    weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'
  })
}

export const drills=[
  {name:'Checkout combinations',instructions:'Try each finish twice, up to three darts per try. Count finishes on a double or bull.',targets:['41 · S9 → D16','52 · S20 → D16','64 · T16 → D8','72 · T16 → D12','80 · T20 → D10']},
  {name:'Doubles ladder',instructions:'Take two turns at each double. Throw up to three darts per turn. Count one success if you hit the target.',targets:['D20','D16','D12','D10','D8']},
  {name:'Scoring rhythm',instructions:'Throw ten visits of three darts. Count how many visits score 60 or more.',targets:['Aim for 20s for five visits, then 19s for five.']}
]

export function scores(state,id){
  return (state.sessions||[]).filter(s=>s.id===id&&Number.isInteger(s.score)).map(s=>s.score)
}

export function scheduleTraining(state){
  if(state.result?.event===undefined || state.results.length===4)return state
  const day=state.matchDay||0
  const newCity=state.round===0
  const matchDay=day+(newCity?14:7)
  const weakest=drills.map((_,id)=>scores(state,id).at(-1)??11)
  const focus=weakest.indexOf(Math.min(...weakest))
  const plan=newCity?[[3,2],[7,1],[10,0]]:[[3,state.round===2?0:focus]]
  return {...state,matchDay,plan:state.hideTraining?[]:plan.map(([offset,id])=>({day:day+offset,id}))}
}

export function resolveTraining(state,day,choice,score=null){
  const session=state.plan?.[0]
  if(!session||session.day!==day||state.match||state.result)return state
  if(!['skip','done','log','skipAll'].includes(choice))return state
  if(choice==='log'&&(!Number.isInteger(score)||score<0||score>10))return state
  const count=choice==='skipAll'?state.plan.length:1
  const records=state.plan.slice(0,count).map(s=>({...s,choice:choice==='skipAll'?'skip':choice,score:choice==='log'?score:null}))
  return {...state,plan:state.plan.slice(count),sessions:[...(state.sessions||[]),...records]}
}
