import {confirmedLeg,checkout} from './score.mjs'

// The scorer records whole visits. A zero can be a miss or a bust, and the
// winning visit may be shorter than three darts. Do not infer dart counts.
function summarise(legs){
  let visits=0,points=0,high=0,tons=0,big=0,maximums=0,wins=0,bestFinish=0
  let scoring=0,scoringPoints=0,closing=0,finishable=0,bestLeg=null
  let openings=0,openingPoints=0,bestOpening=null
  for(const {match,side} of legs){
    let left=501,turns=0
    for(let i=side;i<match.visits.length;i+=2){
      const n=match.visits[i]
      visits++
      turns++
      points+=n
      high=Math.max(high,n)
      if(n>=100)tons++
      if(n>=140)big++
      if(n===180)maximums++
      if(left>170){scoring++;scoringPoints+=n}
      else{
        closing++
        if(checkout(left))finishable++
      }
      left-=n
      // Sometimes the second player only gets two visits before the winning double.
      if(turns===3){
        const total=501-left
        openings++
        openingPoints+=total
        bestOpening=Math.max(bestOpening??0,total)
      }
      if(left===0){
        wins++
        bestFinish=Math.max(bestFinish,n)
        bestLeg=Math.min(bestLeg??turns,turns)
      }
    }
  }
  return {legs:legs.length,visits,wins,high,tons,big,maximums,bestFinish,bestLeg,closing,finishable,
    openings,bestOpening,openingAverage:openings?openingPoints/(3*openings):null,
    average:visits?points/visits:null,scoringAverage:scoring?scoringPoints/scoring:null}
}

export function progress(matches,uid){
  const ordered=matches.flatMap(match=>{
    if(!confirmedLeg(match))return []
    const side=match.players.indexOf(uid),at=match.at?.toMillis?.()
    return side<0||!Number.isFinite(at)?[]:[{match,side,at}]
  }).sort((a,b)=>a.at-b.at)
  return {
    all:summarise(ordered),
    latest:summarise(ordered.slice(-5)),
    previous:ordered.length>=10?summarise(ordered.slice(-10,-5)):null
  }
}

export function renderProgress(box,stats){
  const {latest,previous}=stats
  const selection=box.querySelector('select')?.value
  box.replaceChildren()
  const add=(parent,tag,text)=>{
    const node=document.createElement(tag)
    node.textContent=text
    parent.append(node)
    return node
  }
  if(!stats.all.legs){
    add(box,'p','Confirm a leg with your opponent to see your progress.')
    return
  }
  const trend=add(box,'p','')
  if(previous){
    const delta=Number((latest.average-previous.average).toFixed(1))
    trend.textContent='Last five legs · '+latest.average.toFixed(1)+' points per visit. '+
      (delta===0?'Level with':Math.abs(delta).toFixed(1)+(delta>0?' above':' below'))+
      ' the previous five ('+previous.average.toFixed(1)+').'
  }else{
    const n=10-stats.all.legs
    trend.textContent='Confirm '+n+' more '+(n===1?'leg':'legs')+' to compare your last five with the previous five.'
  }
  const label=add(box,'label','Compare your scoring')
  const period=add(label,'select','')
  period.add(new Option('All confirmed legs','all'))
  if(stats.all.legs>5)period.add(new Option('Last five legs','latest'))
  if(previous)period.add(new Option('Previous five legs','previous'))
  if(period.length===1)label.hidden=true
  if([...period.options].some(option=>option.value===selection))period.value=selection
  const panel=add(box,'div','')
  panel.setAttribute('aria-live','polite')
  function update(){
    panel.replaceChildren()
    renderBreakdown(panel,stats[period.value],period.selectedOptions[0].text,add)
  }
  period.onchange=update
  update()
  add(box,'p','A 180 counts towards both 100+ and 140+. These figures are private and don’t award league points.')
  const link=add(box,'a','Practise two-dart finishes ↗')
  link.href='/darts-practice.html'
}

function renderBreakdown(box,group,title,add){
  const grid=add(box,'dl','')
  for(const [title,value] of [
    ['Legs won',group.wins+' / '+group.legs],['Best checkout',group.bestFinish||'—'],
    ['100+ visits',group.tons],['140+ visits',group.big],['180s',group.maximums],['Highest visit',group.high],
    ['Total visits',group.visits],['Best win',group.bestLeg?group.bestLeg+' visits':'—']
  ]){
    const item=add(grid,'div','')
    add(item,'dt',title)
    add(item,'dd',value)
  }
  add(box,'p',title+' · '+group.average.toFixed(1)+' points per visit overall. Visits starting above 170 averaged '+group.scoringAverage.toFixed(1)+'.')
  if(group.openings)add(box,'p','Your first three visits · '+group.openingAverage.toFixed(1)+
    ' points per visit across '+group.openings+(group.openings===1?' leg':' legs')+
    '. Best three-visit start · '+group.bestOpening+' points.'+
    (group.openings<group.legs?' Legs where you had fewer than three visits are excluded.':''))
  if(group.finishable)add(box,'p','Checkout rate per visit · '+Math.round(100*group.wins/group.finishable)+
    '% ('+group.wins+' of '+group.finishable+'). Counts visits that started on a possible finish, including busts. Individual attempts at doubles aren’t recorded.')
  const excluded=group.closing-group.finishable
  if(excluded)add(box,'p',excluded+(excluded===1?' visit began':' visits began')+
    ' on a score of 170 or below that can’t be finished in three darts. These scores are excluded from the checkout rate.')
}
