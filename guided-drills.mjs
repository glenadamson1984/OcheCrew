import {finishDarts} from './virtual-game.mjs'
import {setupHint,singleFallback,practiceHistory as checkoutHistory} from './checkout-choice.mjs'
import {measuredSession,sessionScore,scoringPractice,checkoutRoutes,drills,validTotal} from './virtual-calendar.mjs'

const trebles=['T20','T19','T18']
const sizes=[4,3,3]
export const practiceDrills=[...drills,{
  name:'Treble switch · T20, T19, T18',
  instructions:'Take four turns at T20, three at T19 and three at T18. Throw up to three darts per turn. Mark Hit once if you land the target treble, otherwise mark Miss.'
},{
  name:'Grouping warm-up',
  instructions:'Aim at one spot in the wide single bed between the treble and double rings. Throw three darts per turn, twice at each number. Count one success when at least two land in the named bed.',
  targets:[20,19,18,16,12].map(n=>'Outer single '+n),
  hit:'2 or 3 in',miss:'0 or 1 in'
},{
  name:'Bull finishes',
  instructions:'Try each total twice. Use up to three darts per turn. Mark Hit only if you reach exactly zero on the inner bull worth 50. The outer ring scores 25. You can change route after a miss.',
  targets:['50 · Bull','61 · S11 → Bull','70 · S20 → Bull','95 · T15 → Bull','110 · T20 → Bull']
},{
  name:'Inside double recovery',
  instructions:'Practise switching after an inside miss. With two darts, hit the named single on purpose, then the new double. Mark Hit only if both land in order. Try each pair twice.',
  targets:[20,16,12,8,4].map(n=>2*n+' · S'+n+' → D'+n/2)
}]

// Keep existing scores and unfinished sets when a new drill is appended.
export function practiceRecords(saved){
  const data=saved===undefined?[]:saved?.data
  if(!Array.isArray(data)||data.length>practiceDrills.length)throw Error('Unsupported training record')
  return practiceDrills.map((_,id)=>{
    if(id>=data.length)return {attempts:[],scores:[]}
    const record=data[id]
    const {attempts,scores,sets=[]}=record||{}
    if(!Array.isArray(attempts)||attempts.length>10||attempts.some(a=>typeof a!=='boolean')||
       !Array.isArray(scores)||scores.some(n=>!Number.isInteger(n)||n<0||n>10)||
       !Array.isArray(sets)||sets.some(set=>!Array.isArray(set)||sessionScore(set)===null))
      throw Error('Invalid training record')
    return record
  })
}

export function drillStep(id,attempts){
  const count=attempts.length
  if(count===10)return 'Session complete'
  if(id===3)return trebles[count<4?0:count<7?1:2]
  if(id===2)return 'Score 60+ · Aim for '+(count<5?'20s':'19s')
  return practiceDrills[id].targets[Math.floor(count/2)]
}

function spokenTarget(text){
  return text.replace(/\b([SDT])(\d+)/g,(_,ring,n)=>({S:'Single',D:'Double',T:'Treble'})[ring]+' '+n)
    .replaceAll(' → ','. Then ').replaceAll(' · ','. ').replaceAll('60+','60 or more')
    .replaceAll('20s','twenties').replaceAll('19s','nineteens')
}

// Spoken only on request. The first dart is hypothetical.
export function recoveryCall(points,route){
  const hint=singleFallback(points,route)
  return hint?spokenTarget(hint).replace(' first. ', ' first, ')+'.':''
}

// Keep the short route and result calls separate from optional detail.
export function practiceDetailCall(set){
  if(set.attempts.length===3)
    return checkoutHistory(set).map(line=>spokenTarget(line)+'.').join(' ')
  return recoveryCall(set.points,set.routes[set.index])
}

export function checkoutPracticeCall({points,routes,index,attempts}){
  if(attempts.length===3)
    return points+' checkout. You made '+attempts.filter(a=>a.hit).length+' out of 3.'
  return 'Try '+(attempts.length+1)+' of 3. You require '+points+'. '+spokenTarget(routes[index])+'.'
}

// Leg wins are player-first, but board positions alternate with the throw.
// Read only committed balances. The caller never interprets a typed draft.
export function boardCall(match,route){
  if(!match||match.paused)return ''
  const {human,board,wins,name}=match
  const left=board.left[human], rival=board.left[1-human]
  if(left===0||rival===0)
    return (left===0?'You checked out. ':name+' checked out. ')+'Review the leg before confirming.'
  const legs='Legs. You '+wins[0]+'. '+name+' '+wins[1]+'. '
  const darts=finishDarts(rival)
  const chance=darts===null?'':[
    ' No checkout this visit.', ' One dart needed.', ' Two darts minimum.', ' Three darts needed.'
  ][darts]
  const scores=name+' has '+rival+' left.'+chance+' You have '+left+' left.'
  if(route)return legs+scores+' Suggested finish. '+spokenTarget(route)+'.'
  const setup=setupHint(left)
  return legs+scores+(setup?' '+spokenTarget(setup)+'.':'')
}

// An explicit request for the rules or the current set's breakdown. Never
// mix an earlier set, a manual total or an unplayed turn into this review.
export function drillBrief(id,attempts){
  const drill=practiceDrills[id]
  const score=sessionScore(attempts)
  if(score===null){
    const progress=attempts.length?attempts.filter(Boolean).length+' out of '+attempts.length+' so far. ':''
    return spokenTarget(drill.instructions)+' '+progress+trainingCall(id,attempts)
  }
  const {targets}=targetProgress(id,{sets:[attempts]})
  const rows=targets.map(t=>spokenTarget(t.name)+'. '+t.latest+' out of '+t.attempts+'.')
  return 'This set. '+score+' out of ten. '+rows.join(' ')+' Review before saving.'
}

// Use the displayed drill target, expanding board notation for speech engines.
export function trainingCall(id, attempts, action='repeat'){
  const count=attempts.length
  const score=attempts.filter(Boolean).length
  const feedback={hit:'Hit. ',miss:'Miss. ',undo:'Turn undone. ',correct:'Corrected. '+score+' out of '+count+'. '}
  const intro=action==='repeat'?practiceDrills[id].name.split(' · ')[0]+'. ':feedback[action]||''
  if(count===10)return (action==='correct'?'Corrected. ':intro)+'Session complete. '+score+' out of ten. Review before saving.'
  const target=spokenTarget(drillStep(id,attempts))
  return intro+'Turn '+(count+1)+'. '+target+'.'
}

export function updateAttempts(attempts,action,index){
  if(action==='correct'){
    if(!Number.isInteger(index)||index<0||index>=attempts.length||typeof attempts[index]!=='boolean')return attempts
    return attempts.map((mark,i)=>i===index?!mark:mark)
  }
  if(action==='undo')return attempts.slice(0,-1)
  if(attempts.length>=10||!['hit','miss'].includes(action))return attempts
  return [...attempts,action==='hit']
}

export {sessionScore}

// A second tap can land on a different decision after the screen changes.
// Only restore controls we disabled, never those that were already unavailable.
export function guardNextTap(root){
  const buttons=root.querySelectorAll('button:enabled')
  buttons.forEach(button=>button.disabled=true)
  setTimeout(()=>buttons.forEach(button=>button.disabled=false),350)
}

export function targetBenchmark(progress,attempts){
  if(!progress||attempts.length>=10)return ''
  // Only count attempts since the most recent change of target.
  // Treble switch has four turns at T20, then three each at T19 and T18.
  let start=0
  const target=progress.targets.find(t=>{
    if(attempts.length<start+t.attempts)return true
    start+=t.attempts
    return false
  })
  if(!target)return ''
  const {latest,attempts:size}=target
  const current=attempts.slice(start)
  const hits=current.filter(Boolean).length
  const ceiling=hits+size-current.length
  const prior=`Last guided session · ${latest}/${size} on this target.`
  const goal=hits>latest?'You’ve beaten your last result.':
    ceiling<latest?`You can still finish on ${ceiling}/${size}.`:
    ceiling===latest?(current.length?`Aim for ${latest}/${size} to draw level.`:'Match it again.'):
    `Aim for ${latest+1}/${size}.`
  return prior+' '+goal+(current.length?` This target · ${hits} from ${current.length} so far.`:'')
}

export function guide(root,id,initial,onChange,onFinish,label,progress){
  const {hit=id===2?'60 or more':'Hit',miss=id===2?'Under 60':'Miss'}=practiceDrills[id]
  let attempts=initial||[]
  const key='ochecrew.trainingVoice.v1'
  const speech=globalThis.speechSynthesis
  const supported=!!speech&&typeof globalThis.SpeechSynthesisUtterance==='function'
  let enabled=false, utterance
  try{enabled=supported&&localStorage.getItem(key)==='on'}catch{}
  function stop(){
    if(!utterance)return
    utterance=null
    speech.cancel()
  }
  function say(action){
    if(!enabled||document.hidden)return
    stop()
    const note=root.querySelector('[data-voice-status]')
    note.textContent=''
    try{
      const line=new SpeechSynthesisUtterance(action==='brief'?drillBrief(id,attempts):trainingCall(id,attempts,action))
      utterance=line
      line.lang='en-GB'
      line.onerror=()=>{if(utterance===line)note.textContent='Speech unavailable. Check device voice settings.'}
      line.onend=()=>{if(utterance===line)utterance=null}
      speech.speak(line)
    }catch{note.textContent='Speech unavailable. Check device voice settings.'}
  }
  const details=root.closest('details')
  function visibility(){
    if(document.hidden||!details?.open)stop()
  }
  root.stopTrainingVoice?.()
  root.stopTrainingVoice=()=>{
    stop()
    document.removeEventListener('visibilitychange',visibility)
    details?.removeEventListener('toggle',visibility)
  }
  document.addEventListener('visibilitychange',visibility)
  details?.addEventListener('toggle',visibility)

  const button=(action,title)=>`<button type="button" data-drill="${action}">${title}</button>`
  function render(review=false){
    const score=sessionScore(attempts)
    const benchmark=targetBenchmark(progress,attempts)
    root.innerHTML=`<div role="status">
      <strong>${drillStep(id,attempts)}</strong>
      ${benchmark?`<p>${benchmark}</p>`:''}
      <p>${score===null?'Attempt '+(attempts.length+1)+' of 10 · '+attempts.filter(Boolean).length+' successes':'Result · '+score+'/10'}</p>
      </div>
      <div class="marks" aria-label="Attempt history">${Array.from({length:10},(_,i)=>
        `<span aria-label="Attempt ${i+1} ${i>=attempts.length?'pending':attempts[i]?'hit':'miss'}">${i>=attempts.length?'·':attempts[i]?'✓':'×'}</span>`).join('')}</div>
      <div class="throw-buttons">${score===null?button('hit',hit)+button('miss',miss):button('finish',typeof label==='function'?label():label)}</div>
      ${supported?`<button type="button" data-drill="voice" aria-pressed="${enabled}">Training voice · ${enabled?'On':'Off'}</button>
        ${enabled?button('repeat',score===null?'Repeat target':'Repeat score')+button('brief',score===null?'Hear instructions':'Hear breakdown'):''}<span role="status" data-voice-status></span>`:''}
      ${attempts.length?button('undo','Undo last attempt')+`
        <details class="attempt-review" ${review?'open':''}>
          <summary>Review or correct attempts</summary>
          <p>Select an attempt to change its result before saving.</p>
          ${attempts.map((mark,i)=>`<button type="button" data-drill="correct" data-index="${i}">${i+1} · ${drillStep(id,attempts.slice(0,i))} · ${mark?hit:miss}</button>`).join('')}
        </details>`:''}`
  }
  root.onclick=e=>{
    const action=e.target.dataset.drill
    if(!action||e.target.disabled)return
    e.stopPropagation()
    if(action==='voice'){
      enabled=!enabled
      try{localStorage.setItem(key,enabled?'on':'off')}catch{}
      render(!!root.querySelector('.attempt-review[open]'))
      root.querySelector('[data-drill="voice"]').focus({preventScroll:true})
      if(enabled)say('repeat')
      else stop()
      return
    }
    if(action==='repeat'||action==='brief')return say(action)
    if(action==='finish'){
      stop()
      const score=sessionScore(attempts)
      if(score!==null){
        onFinish(score)
        // Standalone practice immediately renders another set in this root.
        if(root.isConnected&&e.detail)guardNextTap(root)
      }
      return
    }
    const index=Number(e.target.dataset.index)
    attempts=updateAttempts(attempts,action,index)
    onChange(attempts)
    render(action==='correct')
    say(action)
    if(e.detail){
      guardNextTap(root)
      return
    }
    const selector=action==='correct'?`[data-index="${index}"]`:`[data-drill="${action}"]`
    const focus=root.querySelector(selector)||root.querySelector('button')
    focus.focus({preventScroll:true})
  }
  render()
}

// Keep at most five completed sets of actual throws for each standalone drill.
// Legacy totals remain useful, but cannot identify which targets were hit.
export function savePractice(record){
  const score=sessionScore(record.attempts)
  if(score===null)return record
  return {...record,scores:[...record.scores,score],attempts:[],
    sets:[...detailedSets(record),record.attempts.slice()].slice(-5)}
}

function detailedSets(record){
  if(!Array.isArray(record.sets))return []
  return record.sets.filter(set=>Array.isArray(set)&&sessionScore(set)!==null).slice(-5)
}

// Read only completed throws. Older totals and the current draft have no rows here.
export function practiceHistory(id,record){
  const {hit=id===2?'60 or more':'Hit',miss=id===2?'Under 60':'Miss'}=practiceDrills[id]
  return detailedSets(record).reverse().map((set,i)=>({
    title:(i===0?'Latest detailed set':'Earlier set '+i)+' · '+sessionScore(set)+'/10',
    turns:set.map((mark,n)=>(n+1)+' · '+drillStep(id,set.slice(0,n))+' · '+(mark?hit:miss))
  }))
}

export function targetProgress(id,record){
  const sets=detailedSets(record)
  if(!sets.length)return null
  const size=id===2?5:2
  const groups=id===3?sizes:Array(10/size).fill(size)
  const targets=groups.map((attempts,index)=>{
    const start=groups.slice(0,index).reduce((sum,n)=>sum+n,0)
    const hits=set=>set.slice(start,start+attempts).filter(Boolean).length
    const latest=hits(sets.at(-1))
    const change=sets.length>1?latest-hits(sets.at(-2)):null
    const name=id===3?trebles[index]:id===2?(index?'60+ aiming at 19s':'60+ aiming at 20s'):practiceDrills[id].targets[index]
    return {name,attempts,latest,change,total:sets.reduce((sum,set)=>sum+hits(set),0)}
  })
  const low=Math.min(...targets.map(t=>t.total/t.attempts))
  const weakest=targets.filter(t=>t.total/t.attempts===low)
  const focus=sets.length>=2&&weakest.length===1?weakest[0].name:null
  return {targets,size,count:sets.length,focus}
}

// Manual totals, skipped sessions and older records cannot establish which
// targets were successful, even if an unfinished guide was open at the time.
export function careerTargets(state,id){
  const sets=(state.sessions||[]).filter(s=>s.id===id&&s.choice==='log'&&s.guided===true&&
    Array.isArray(s.attempts)&&Number.isInteger(s.score)&&sessionScore(s.attempts)===s.score)
    .slice(-5).map(s=>s.attempts)
  return targetProgress(id,{sets})
}

// Recount the current leg from the board so undo and reload need no extra
// saved counters. Visit totals establish the threshold, never a target hit.
export function scoringReminder(state){
  const m=state.match
  if(!m||!(m.career||m.pro)||state.hideTraining||!Number.isInteger(state.matchDay))return ''
  const {left,visits}=m.board
  if(left.includes(0)||left[m.human]<=170)return ''
  const drill=scoringPractice(state)
  if(!drill)return ''
  const turns=visits.filter((_,i)=>i%2===m.human)
  const hits=turns.filter(points=>points>=60).length
  return 'Visits of 60+ · Practice '+drill.score+'/10 · '+
    (turns.length?'This leg '+hits+'/'+turns.length:'Your first visit is next')
}

// Follow the same routes even if the player skipped training. A visit
// total alone cannot establish a practice result for a specific finish.
export function careerCheckout(state){
  const m=state.match
  if(!m||!(m.career||m.pro)||m.board.left.includes(0))return null
  const points=m.board.left[m.human]
  const direct=drills[1].targets.find(name=>name==='D'+(points/2))
  const route=checkoutRoutes.get(points)??direct
  if(!route)return null
  const hint={route}
  if(state.hideTraining||!Number.isInteger(state.matchDay))return hint
  const sessions=state.sessions?.filter(s=>s.matchDay===state.matchDay)
  const set=careerTargets({sessions},0)
  const target=set?.targets.find(t=>t.name===points+' · '+route)
  if(target)hint.note='Guided practice for this match · '+points+' finished '+target.latest+' of '+target.attempts+' times'
  else{
    // A ladder turn can take three darts. Never present it as a completed
    // combination or a per-dart checkout rate.
    const finish=route.split(' → ').at(-1)
    const double=careerTargets({sessions},1)?.targets.find(t=>t.name===finish)
    if(double)hint.note='Doubles ladder for this match · '+finish+' hit in '+double.latest+' of '+double.attempts+' turns'
  }
  return hint
}

export function targetAdvice(progress){
  if(!progress?.focus)return ''
  const target=progress.targets.find(t=>t.name===progress.focus)
  return 'Give '+target.name+' extra attention. You hit '+target.total+' of '+
    (progress.count*target.attempts)+' attempts across your last '+progress.count+' guided sessions.'
}

// Compare like drills before limiting the visible history. The oldest visible
// score may have a benchmark outside the window.
export function trainingJournal(state,id){
  let previous=null
  return (state.sessions||[]).filter(s=>s.id===id).map(s=>{
    const measured=measuredSession(s)
    const score=measured?s.score:null
    const change=measured&&previous!==null?score-previous:null
    if(measured)previous=score
    const detail=measured?careerTargets({sessions:[s]},id):null
    const status=s.choice==='skip'?'Skipped':s.choice==='done'?'Self-reported':
      detail?'Guided':measured?'Recorded total':'No score'
    return {day:s.day,matchDay:s.matchDay,status,score,change,targets:detail?.targets||[]}
  }).slice(-5).reverse()
}

// Summarise only the current session. Pending totals never enter scored history.
export function pendingTraining(session){
  const {id,attempts=[],draft}=session
  const guided=Array.isArray(attempts)&&attempts.length>0&&attempts.length<=10&&
    attempts.every(mark=>typeof mark==='boolean')
  const manual=validTotal(draft)
  if(!guided&&!manual)return null
  const score=guided?sessionScore(attempts):null
  return {
    name:drills[id].name,
    guide:!guided?'':score===null?
      `Resume · ${attempts.length} of 10 attempts logged · Next ${drillStep(id,attempts)}`:
      `Review guided score · ${score}/10`,
    manual:manual?`Review manual draft · ${draft}/10`:''
  }
}

// Scores only append. Include each draft so corrections and undo are reversible.
export function practiceProgressKey(data){
  return JSON.stringify(data.map(record=>[record.scores.length,record.attempts]))
}

export function protectPracticeExit(browser){
  function warn(event){
    event.preventDefault()
    event.returnValue=true
  }
  browser.addEventListener('beforeunload',warn)
  return ()=>browser.removeEventListener('beforeunload',warn)
}
