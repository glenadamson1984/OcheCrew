import {completed} from './report-play.mjs'
import {practiceProgressKey,protectPracticeExit,practiceHistory,guardNextTap,guide,savePractice,targetProgress,practiceRecords,practiceDrills as drills} from './guided-drills.mjs'

const key='ochecrew.practice.drills.v1'
const panel=document.querySelector('#standalone')
const picker=panel.querySelector('select')
const note=panel.querySelector('.storage')
let data=practiceRecords()
let active=0
let snapshot
let temporary=false
note.setAttribute('role','status')
function warn(){
  temporary=true
  note.textContent='Storage unavailable. This practice session is temporary.'
}
try{
  snapshot=localStorage.getItem(key)
  const saved=snapshot===null?undefined:JSON.parse(snapshot)
  data=practiceRecords(saved)
  if(Number.isInteger(saved?.active)&&drills[saved.active])active=saved.active
}catch{warn()}

let baseline=practiceProgressKey(data)
let removeWarning
function persist(){
  writePractice()
  const current=practiceProgressKey(data)
  if(!temporary)baseline=current
  if(current!==baseline){
    removeWarning??=protectPracticeExit(window)
  }else if(removeWarning){
    removeWarning()
    removeWarning=null
  }
}

function writePractice(){
  if(temporary)return
  try{
    if(localStorage.getItem(key)!==snapshot){
      temporary=true
      note.textContent='Practice changed elsewhere. Changes here are temporary. Reload to see the latest saved turns.'
      return
    }
    const raw=JSON.stringify({active,data})
    localStorage.setItem(key,raw)
    snapshot=raw
  }catch{warn()}
}

const breakdown=document.createElement('section')
breakdown.className='breakdown'
panel.querySelector('.trend').after(breakdown)

function showProgress(record,progress){
  if(!progress){
    breakdown.textContent=record.scores.length?'Save a new session to see results by target. Earlier totals are still included above.':''
    return
  }
  const {targets,count,focus}=progress
  breakdown.innerHTML=`<h3>Results by target</h3>
    <p>Last ${count} detailed ${count===1?'session':'sessions'}.</p>
    ${targets.map(t=>`<div class="target-result">
      <b>${t.name}</b>
      <span>${t.total}/${t.attempts*count} total</span>
      <small>Latest · ${t.latest}/${t.attempts}${t.change===null?'':t.change===0?' · Same as last time':' · '+Math.abs(t.change)+(t.change>0?' more':' fewer')+' than last time'}</small>
    </div>`).join('')}
    ${focus?`<p>Give <b>${focus}</b> a few extra turns. It had your lowest success rate over these sessions.</p>`:''}
    <h3>Review saved turns · Newest first</h3>
    ${practiceHistory(active,record).map(({title,turns})=>`<details>
      <summary>${title}</summary>
      ${turns.map(line=>`<p>${line}</p>`).join('')}
    </details>`).join('')}`
}

const restart=document.createElement('div')
panel.querySelector('.guided').after(restart)

function showRestart(record,confirming=false){
  const count=record.attempts.length
  restart.innerHTML=!count?'':confirming?
    `<p role="status">Discard ${count} of 10 turns in this set? Saved scores and other drills stay unchanged.</p>
     <button type="button" data-keep>Keep playing</button>
     <button type="button" data-reset>Discard turns and restart</button>`:
    '<button type="button">Restart set…</button>'
  restart.onclick=e=>{
    if(!e.target.matches('button:enabled')||data[active]!==record)return
    if(confirming&&e.target.hasAttribute('data-reset')){
      data[active]={...record,attempts:[]}
      persist()
      show()
      const guideRoot=panel.querySelector('.guided')
      if(e.detail)guardNextTap(guideRoot)
      else guideRoot.querySelector('button').focus()
      return
    }
    showRestart(record,!confirming)
    if(e.detail)guardNextTap(restart)
    else restart.querySelector('button').focus()
  }
}

function show(){
  const drill=drills[active]
  const record=data[active]
  const recent=record.scores.slice(-5)
  panel.querySelector('.instructions').textContent=drill.instructions
  panel.querySelector('.trend').textContent=recent.length?
    'Last '+recent.length+' · '+recent.map(n=>n+'/10').join(' → ')+' · Best '+Math.max(...record.scores)+'/10':
    'Complete a drill to set your first score.'
  const progress=targetProgress(active,record)
  showProgress(record,progress)
  showRestart(record)
  guide(panel.querySelector('.guided'),active,record.attempts,attempts=>{
    record.attempts=attempts
    showRestart(record)
    persist()
  },()=>{
    data[active]=savePractice(record)
    if(data[active]!==record&&!temporary)completed('drill')
    persist()
    show()
    picker.focus({preventScroll:true})
  },'Save and repeat',progress)
}

drills.forEach((d,i)=>picker.add(new Option(d.name,i)))
const params=new URLSearchParams(location.search)
const requested=params.get('drill')
const targeted=drills.some((_,i)=>String(i)===requested)
if(targeted)active=Number(requested)

// Only return to known Virtual screens, even when the link was shared.
const destinations=new Map([
  ['practice501',['Competitive 501','/virtual.html?mode=practice501']],
  ['quick',['Quick Match','/virtual.html']],
  ['career',['Career Mode','/virtual.html?mode=career']],
  ['cup',['Tournaments','/virtual.html?mode=cup']],
  ['league',['Virtual Leagues','/virtual.html?mode=league']]
])
const destination=destinations.get(targeted?'career':params.get('from'))
const practiceLink=document.querySelector('#practice501')
if(practiceLink&&params.get('from')==='practice501')practiceLink.hidden=true
if(destination){
  const back=document.createElement('a')
  back.href=destination[1]
  back.textContent='Return to '+destination[0]
  panel.querySelector('summary').after(back)
}
picker.value=String(active)
picker.onchange=()=>{
  active=Number(picker.value)
  if(targeted){
    params.set('drill',String(active))
    history.replaceState(null,'','?'+params+'#standalone')
  }
  persist()
  show()
}
panel.hidden=false
panel.open=!!destination||data[active].attempts.length>0
show()
