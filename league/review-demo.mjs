import {competitionPlan,reviewCompetition,standingsThrough} from './competition.mjs'
import {weekOffset} from './season.mjs'

// Isolated example. No database reads, player data, or publishing controls.
export function sampleReview(scenario){
  const snapshot={phase:'competitive',seasonId:'fictional',event:'county-qualifier',ids:['A','B','C','D','E','F'],county:0,bestOf:1,firstMonday:'2027-03-15'}
  const series=['decider','deciderPending','deciderWon'].includes(scenario)
  if(series)snapshot.bestOf=3
  const {fixtures}=competitionPlan(snapshot)
  const links=[],records=[]
  let focus
  for(const [index,game] of fixtures.entries()){
    const {players}=game
    const [a,b]=[...players].sort()
    const selected=a==='B'&&b==='D'
    const mode=selected?scenario:'confirmed'
    const resultId=(series?'bo3_':'')+String(index).padStart(20,'0')
    if(selected)focus=index
    const startedAt=mode==='unknown'?null:Date.parse((mode==='late'?weekOffset(game.monday,1):game.monday)+'T19:00:00Z')
    if(mode!=='unlinked')links.push({...game,seasonId:snapshot.seasonId,resultId,startedAt})
    const reverse=players[1]===(mode==='tie'?b:a)
    const result={
      players,names:players,status:'accepted',confirmed:mode==='pending'?[a]:players,
      left:reverse?[501,0]:[0,501],
      visits:reverse?[0,180,0,180,0,141]:[180,0,180,0,141]
    }
    if(mode==='duplicate')result.confirmed=[a,a]
    if(mode==='invalid')result.visits=[180,0,180,0,140]
    if(mode==='weekly')result.weeklyId='example-weekly'
    if(series){
      // Reverse the starting order for leg two. Keeping the same scores
      // gives the other player that leg and forces a deciding third leg.
      const swapped=[...players].reverse()
      records.push({id:resultId+'_1',data:()=>result},
        {id:resultId+'_2',data:()=>({...result,players:swapped,names:swapped})})
      if(mode!=='decider')records.push({id:resultId+'_3',data:()=>({
        ...result,confirmed:mode==='deciderPending'?[a]:players
      })})
    }else records.push({id:resultId,data:()=>result})
  }
  const {rows,games,outstanding,cutoff,rounds}=reviewCompetition(snapshot,links,records)
  return {rows,games,rounds,bestOf:snapshot.bestOf,status:games[focus].status,accepted:fixtures.length-outstanding,cutoff,
    monday:fixtures[focus].monday,start:links.find(link=>link.slot===fixtures[focus].slot)?.startedAt}
}

export function showReviewDemo(select,summary,list,schedule,limit,count){
  function update(){
    const review=sampleReview(select.value)
    const {status,accepted,cutoff,games,monday,start,rounds}=review
    const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
    const calendar=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',month:'short',day:'numeric'})
    const date=value=>calendar.format(Date.parse(value+'T12:00Z'))
    const names=entries=>entries.map(r=>r.id).join(', ')
    const outcome=!cutoff?'Both qualifying places are pending until all fixtures count.':
      cutoff.tied.length?'Tie at the qualifying line · '+names(cutoff.tied)+'. Review required before awarding places.':
      'Two finalists in this example · '+names(cutoff.top)+'.'
    const period='Week of '+date(monday)+' · Deadline before '+date(weekOffset(monday,1))+' at 00:00 (Ireland). '
    const format=review.bestOf===3?'Best of three · '+(status==='Counted'?'B wins 2–1. One match win counts. ':
      'One confirmed leg each. The deciding leg needs both confirmations. '):''
    summary.textContent='B v D · '+format+status+' · '+accepted+' of 15 results counted. '+period+
      (start?'Started '+clock.format(start)+'. ':'')+outcome
    const round=Number(limit.value)||rounds
    const {rows,counted,total,pending,changes,form,next,remaining}=standingsThrough(review,round)
    count.textContent=counted+' of '+total+' fixtures counted through round '+round+
      (round===rounds?'.':' · Interim table only. The qualifying decision above uses all rounds.')
    if(round>1)count.textContent+=changes?' Rank changes since round '+(round-1)+'.':
      ' Rank changes will appear when all results through this round count.'
    for(const game of pending){
      const issue=document.createElement('strong')
      issue.textContent='Round '+game.round+' · '+[...game.players].sort().join(' v ')+' · '+game.status
      count.append(document.createElement('br'),issue)
    }
    list.replaceChildren(...rows.map(row=>{
      const item=document.createElement('li')
      item.textContent='Player '+row.id+' · '+row.played+' played · '+row.won+' won · '+row.lost+' lost · '+row.points+' points'
      if(changes){
        const delta=changes.get(row.id)
        item.textContent+=' · '+(delta===0?'Same rank':
          (delta>0?'Up ':'Down ')+Math.abs(delta)+(Math.abs(delta)===1?' place':' places'))
      }
      const history=document.createElement('small')
      history.textContent='From round 1 · '+form.get(row.id).join(' · ')
      item.append(document.createElement('br'),history)
      const {scheduled,unresolved,maximum}=remaining.get(row.id)
      if(scheduled||unresolved){
        const outlook=document.createElement('small')
        outlook.textContent=[scheduled?scheduled+' in later rounds':'',unresolved?unresolved+' pending':'',
          'Maximum '+maximum+' points'].filter(Boolean).join(' · ')
        item.append(document.createElement('br'),outlook)
      }
      if(next.has(row.id)){
        const opponent=document.createElement('small')
        opponent.textContent='Round '+(round+1)+' · '+(next.get(row.id)===null?'Bye':'Against player '+next.get(row.id))
        item.append(document.createElement('br'),opponent)
      }
      item.value=row.rank
      return item
    }))
    schedule.replaceChildren()
    for(const {round,players,status,winner,monday} of games){
      if(schedule.childElementCount<round){
        const group=document.createElement('article')
        const heading=document.createElement('h3')
        heading.textContent='Round '+round+' · Week of '+date(monday)
        group.append(heading)
        schedule.append(group)
      }
      const line=document.createElement(status==='Counted'?'p':'strong')
      line.textContent=[...players].sort().join(' v ')+' · '+(winner?'Player '+winner+' won':status)
      schedule.lastElementChild.append(line)
    }
  }
  select.onchange=update
  limit.onchange=update
  update()
}
