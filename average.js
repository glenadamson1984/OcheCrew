import {legScore,averages} from './average.mjs'
const get=id=>document.getElementById(id)
const legs=[]
function summary(entries){
  const stats=averages(entries)
  return stats.three+' three-dart average · '+stats.one+' per dart'
}
function preview(){
  const start=Number(get('base').value)
  get('left').max=start
  try{
    const leg=legScore(start,get('left').valueAsNumber,get('thrown').valueAsNumber)
    get('current').textContent=summary([leg])
    return leg
  }catch(error){get('current').textContent=error.message}
}
function render(){
  get('match').hidden=!legs.length
  if(!legs.length)return
  const {points,darts}=averages(legs)
  get('totals').textContent=summary(legs)+' · '+points+' points in '+darts+' darts'
  get('legs').replaceChildren(...legs.map(leg=>{
    const entry=document.createElement('li')
    entry.textContent=leg.points+' points in '+leg.darts+' darts · '+averages([leg]).three
    return entry
  }))
}
get('average').oninput=preview
get('average').onsubmit=e=>{
  e.preventDefault()
  const leg=preview()
  if(!leg)return
  legs.push({...leg,start:Number(get('base').value)})
  render()
  get('left').value=0
  get('thrown').value=''
  get('current').textContent='Leg added. Enter darts for the next leg.'
}
get('undoLeg').onclick=()=>{
  const leg=legs.pop()
  if(!leg)return
  render()
  get('thrown').value=leg.darts
  get('base').value=leg.start
  get('left').value=leg.start-leg.points
  preview()
}
preview()
