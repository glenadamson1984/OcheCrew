import {confirmedStandings} from './standings.mjs'

// Isolated example. No database reads, player data, or publishing controls.
export function sampleReview(scenario){
  const ids=['A','B','C','D','E','F'],fixtures=[],records=[]
  let focus
  for(const [i,a] of ids.entries())for(const b of ids.slice(i+1)){
    const players=[a,b],selected=a==='D'&&b==='F'
    const mode=selected?scenario:'confirmed'
    const resultId=String(fixtures.length).padStart(20,'0')
    if(selected)focus=fixtures.length
    fixtures.push({players,resultId:mode==='unlinked'?null:resultId,bestOf:1})
    const reverse=mode==='tie'
    const result={
      players,names:players,status:'accepted',confirmed:mode==='pending'?[a]:players,
      left:reverse?[501,0]:[0,501],
      visits:reverse?[0,180,0,180,0,141]:[180,0,180,0,141]
    }
    if(mode==='invalid')result.visits=[180,0,180,0,140]
    records.push({id:resultId,data:()=>result})
  }
  const {rows,review,outstanding,cutoff}=confirmedStandings({phase:'competitive',county:0,ids,fixtures},records)
  return {rows,status:review[focus],accepted:fixtures.length-outstanding,cutoff}
}

export function showReviewDemo(select,summary,list){
  function update(){
    const {rows,status,accepted,cutoff}=sampleReview(select.value)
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
  }
  select.onchange=update
  update()
}
