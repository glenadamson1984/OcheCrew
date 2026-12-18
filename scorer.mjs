import {visit, undo, checkout, visitStats} from './score.mjs'
const get=id=>document.getElementById(id)
const points=get('points'),start=get('start')
let base=501,match
function render(){
  const side=match.visits.length%2, winner=match.left.indexOf(0)
  Array.from(get('board').children).forEach((card,i)=>{
    card.classList.toggle('active',i===(winner<0?side:winner))
    card.querySelector('b').textContent=match.left[i]
    const stats=visitStats(match.visits,i)
    card.querySelector('span').textContent=stats.average+' per visit · Best '+stats.high
  })
  const route=checkout(match.left[side])
  get('status').textContent=winner>=0?'Player '+(winner+1)+' wins!':'Player '+(side+1)+' to throw'+(route?' · '+route:'')
  points.value=''
  for(const el of get('turn').querySelectorAll('button,input'))el.disabled=winner>=0
  get('bust').disabled=winner>=0
  get('undo').disabled=!match.visits.length
  get('history').textContent=match.visits.length?'Latest first · '+match.visits.slice(-6).reverse().map((n,i)=>'P'+(i%2===side?2:1)+' '+n).join(' / '):''
}
function reset(){
  if(match?.visits.length&&!match.left.includes(0)&&!confirm('Discard this leg and start again?')){
    start.value=base
    return
  }
  base=Number(start.value)
  match={left:[base,base],visits:[]}
  render()
}
function record(n){
  const left=match.left[match.visits.length%2]
  const finish=n===left
  if(finish&&checkout(n)&&!confirm('Finish on a double or inner bull? Cancel to go back, then tap Bust if you missed.'))return
  try{
    match=visit(match,n,finish)
    render()
    if(n&&match.visits.at(-1)===0)get('status').textContent='Bust · '+get('status').textContent
  }catch(e){get('status').textContent=e.message}
}
get('turn').onsubmit=e=>{e.preventDefault();record(Number(points.value))}
get('quick').onclick=e=>{if(e.target.matches('button'))record(Number(e.target.textContent))}
get('undo').onclick=()=>{match=undo({...match,confirmed:[]});render()}
get('bust').onclick=()=>record(0)
get('reset').onclick=start.onchange=reset
reset()
