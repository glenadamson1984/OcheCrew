import {competitionPlan,reviewCompetition} from './competition.mjs'

// Isolated example. No database reads, player data, or publishing controls.
export function sampleReview(scenario){
  const snapshot={phase:'competitive',seasonId:'fictional',ids:['A','B','C','D','E','F'],county:0,bestOf:1}
  const {fixtures}=competitionPlan(snapshot)
  const links=[],records=[]
  let focus
  for(const [index,game] of fixtures.entries()){
    const {players}=game
    const [a,b]=[...players].sort()
    const selected=a==='D'&&b==='F'
    const mode=selected?scenario:'confirmed'
    const resultId=String(index).padStart(20,'0')
    if(selected)focus=index
    if(mode!=='unlinked')links.push({...game,seasonId:snapshot.seasonId,resultId})
    const reverse=players[1]===(mode==='tie'?b:a)
    const result={
      players,names:players,status:'accepted',confirmed:mode==='pending'?[a]:players,
      left:reverse?[501,0]:[0,501],
      visits:reverse?[0,180,0,180,0,141]:[180,0,180,0,141]
    }
    if(mode==='invalid')result.visits=[180,0,180,0,140]
    records.push({id:resultId,data:()=>result})
  }
  const {rows,games,outstanding,cutoff}=reviewCompetition(snapshot,links,records)
  return {rows,games,status:games[focus].status,accepted:fixtures.length-outstanding,cutoff}
}

export function showReviewDemo(select,summary,list,schedule){
  function update(){
    const {rows,status,accepted,cutoff,games}=sampleReview(select.value)
    const names=entries=>entries.map(r=>r.id).join(', ')
    const outcome=!cutoff?'Top five pending until all fixtures count.':
      cutoff.tied.length?'Tie for the last '+(5-cutoff.top.length)+' places between '+names(cutoff.tied)+'.':
      'Top five in this example · '+names(cutoff.top)+'.'
    summary.textContent='D v F · '+status+' · '+accepted+' of 15 results counted. '+outcome
    list.replaceChildren(...rows.map(row=>{
      const item=document.createElement('li')
      item.textContent='Player '+row.id+' · '+row.played+' played · '+row.won+' won · '+row.points+' points'
      item.value=row.rank
      return item
    }))
    schedule.replaceChildren()
    for(const {round,players,status} of games){
      if(schedule.childElementCount<round){
        const group=document.createElement('article')
        const heading=document.createElement('h3')
        heading.textContent='Round '+round
        group.append(heading)
        schedule.append(group)
      }
      const line=document.createElement(status==='Counted'?'p':'strong')
      line.textContent=[...players].sort().join(' v ')+' · '+status
      schedule.lastElementChild.append(line)
    }
  }
  select.onchange=update
  update()
}
