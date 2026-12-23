import {guide} from './guided-drills.mjs'
import {drills} from './virtual-calendar.mjs'

const key='ochecrew.practice.drills.v1'
const panel=document.querySelector('#standalone')
const picker=panel.querySelector('select')
const note=panel.querySelector('.storage')
let data=drills.map(()=>({attempts:[],scores:[]}))
let active=0
function warn(){
  note.textContent='Storage unavailable. This practice session is temporary.'
}
try{
  const saved=JSON.parse(localStorage.getItem(key))
  if(saved?.data?.length===drills.length&&drills[saved.active]){
    active=saved.active
    data=saved.data
  }
}catch{warn()}

function persist(){
  try{localStorage.setItem(key,JSON.stringify({active,data}))}catch{warn()}
}

function show(){
  const drill=drills[active]
  const record=data[active]
  const recent=record.scores.slice(-5)
  panel.querySelector('.instructions').textContent=drill.instructions
  panel.querySelector('.trend').textContent=recent.length?
    'Last '+recent.length+' · '+recent.map(n=>n+'/10').join(' → ')+' · Best '+Math.max(...record.scores)+'/10':
    'Complete a drill to set your first score.'
  guide(panel.querySelector('.guided'),active,record.attempts,attempts=>{
    record.attempts=attempts
    persist()
  },score=>{
    record.scores.push(score)
    record.attempts=[]
    persist()
    show()
    picker.focus({preventScroll:true})
  },'Save and repeat')
}

drills.forEach((d,i)=>picker.add(new Option(d.name,i)))
const requested=new URLSearchParams(location.search).get('drill')
const fromCareer=drills.some((_,i)=>String(i)===requested)
if(fromCareer){
  active=Number(requested)
  const back=document.createElement('a')
  back.href='/virtual.html?mode=career'
  back.textContent='Return to Career Mode'
  panel.append(document.createElement('br'),back)
}
picker.value=String(active)
picker.onchange=()=>{
  active=Number(picker.value)
  persist()
  show()
}
panel.hidden=false
panel.open=fromCareer||data[active].attempts.length>0
show()
