import {confirmedLeg} from './score.mjs'

// The scorer records whole visits. A zero can be a miss or a bust, and the
// winning visit may be shorter than three darts. Do not infer dart counts.
function summarise(legs){
  let visits=0,points=0,high=0,tons=0,big=0,maximums=0,wins=0,bestFinish=0
  let scoring=0,scoringPoints=0,closing=0
  for(const {match,side} of legs){
    let left=501
    for(let i=side;i<match.visits.length;i+=2){
      const n=match.visits[i]
      visits++
      points+=n
      high=Math.max(high,n)
      if(n>=100)tons++
      if(n>=140)big++
      if(n===180)maximums++
      if(left>170){scoring++;scoringPoints+=n}
      else closing++
      left-=n
      if(left===0){wins++;bestFinish=Math.max(bestFinish,n)}
    }
  }
  return {legs:legs.length,visits,wins,high,tons,big,maximums,bestFinish,closing,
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
  const {all,latest,previous}=stats
  box.replaceChildren()
  const add=(parent,tag,text)=>{
    const node=document.createElement(tag)
    node.textContent=text
    parent.append(node)
    return node
  }
  const trend=add(box,'p','')
  if(previous){
    const delta=Number((latest.average-previous.average).toFixed(1))
    trend.textContent='Last five legs · '+latest.average.toFixed(1)+' points per visit. '+
      (delta===0?'Level with':Math.abs(delta).toFixed(1)+(delta>0?' above':' below'))+
      ' the previous five ('+previous.average.toFixed(1)+').'
  }else{
    const n=10-all.legs
    trend.textContent='Confirm '+n+' more '+(n===1?'leg':'legs')+' to compare your last five with the previous five.'
  }
  const grid=add(box,'dl','')
  for(const [title,value] of [
    ['Legs won',all.wins+' / '+all.legs],['Best checkout',all.bestFinish||'—'],
    ['100+ visits',all.tons],['140+ visits',all.big],['180s',all.maximums],['Highest visit',all.high]
  ]){
    const item=add(grid,'div','')
    add(item,'dt',title)
    add(item,'dd',value)
  }
  add(box,'p','All confirmed legs · '+all.average.toFixed(1)+' points per visit overall. Visits starting above 170 averaged '+all.scoringAverage.toFixed(1)+'.')
  if(all.closing)add(box,'p','From 170 or below, you finished on '+all.wins+' of '+all.closing+' visits. This counts visits, including busts. Individual attempts at doubles aren’t recorded.')
  add(box,'p','A 180 counts towards both 100+ and 140+. These figures are private and don’t award league points.')
  const link=add(box,'a','Practise two-dart finishes ↗')
  link.href='/darts-practice.html'
}
