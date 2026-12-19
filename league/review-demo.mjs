import {competitionPlan,reviewCompetition} from './competition.mjs'
import {weekOffset} from './season.mjs'

// Isolated example. No database reads, player data, or publishing controls.
export function sampleReview(scenario){
  const snapshot={phase:'competitive',seasonId:'fictional',event:'county-qualifier',ids:['A','B','C','D','E','F'],county:0,bestOf:1,firstMonday:'2027-03-15'}
  const {fixtures}=competitionPlan(snapshot)
  const links=[],records=[]
  let focus
  for(const [index,game] of fixtures.entries()){
    const {players}=game
    const [a,b]=[...players].sort()
    const selected=a==='B'&&b==='D'
    const mode=selected?scenario:'confirmed'
    const resultId=String(index).padStart(20,'0')
    if(selected)focus=index
    const startedAt=mode==='unknown'?null:Date.parse((mode==='late'?weekOffset(game.monday,1):game.monday)+'T19:00:00Z')
    if(mode!=='unlinked')links.push({...game,seasonId:snapshot.seasonId,resultId,startedAt})
    const reverse=players[1]===(mode==='tie'?b:a)
    const result={
      players,names:players,status:'accepted',confirmed:mode==='pending'?[a]:players,
      left:reverse?[501,0]:[0,501],
      visits:reverse?[0,180,0,180,0,141]:[180,0,180,0,141]
    }
    if(mode==='invalid')result.visits=[180,0,180,0,140]
    if(mode==='weekly')result.weeklyId='example-weekly'
    records.push({id:resultId,data:()=>result})
  }
  const {rows,games,outstanding,cutoff}=reviewCompetition(snapshot,links,records)
  return {rows,games,status:games[focus].status,accepted:fixtures.length-outstanding,cutoff,
    monday:fixtures[focus].monday,start:links.find(link=>link.slot===fixtures[focus].slot)?.startedAt}
}

export function showReviewDemo(select,summary,list,schedule){
  function update(){
    const {rows,status,accepted,cutoff,games,monday,start}=sampleReview(select.value)
    const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
    const calendar=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',month:'short',day:'numeric'})
    const date=value=>calendar.format(Date.parse(value+'T12:00Z'))
    const names=entries=>entries.map(r=>r.id).join(', ')
    const outcome=!cutoff?'Both qualifying places are pending until all fixtures count.':
      cutoff.tied.length?'Tie at the qualifying line · '+names(cutoff.tied)+'. Review required before awarding places.':
      'Two finalists in this example · '+names(cutoff.top)+'.'
    const period='Week of '+date(monday)+' · Deadline before '+date(weekOffset(monday,1))+' at 00:00 (Ireland). '
    summary.textContent='B v D · '+status+' · '+accepted+' of 15 results counted. '+period+
      (start?'Started '+clock.format(start)+'. ':'')+outcome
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
