import {welcomeReference} from './welcome-link.mjs'
import {directoryPeople,directoryFilters} from './league/invitations.mjs'
import {fixtureActions,pairingCards,sharedWelcomeTimes,suggestExtras} from './availability.mjs'
import {firstMatchStep,personalWeekly} from './league/activity.mjs'
import {founderSnapshot,showMembership,membership} from './membership.mjs?v=billing1'
import {accountBilling,renderBilling} from './billing.mjs'
import {fixtureFromHash,pairFromHash} from './calendar.mjs'
import {alertFailure,watchAlerts} from './notifications.mjs'
import {unreadShortcut} from './chat-view.mjs'
import {notifyJoin} from './member-alert.mjs'
import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js'
import {recordLine,recentForm} from './score.mjs'
import {progress,renderProgress} from './progress.mjs'
import {pendingLegs,resultRecords,seriesTable,seriesRecord} from './series.mjs'
import {getAuth,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,sendPasswordResetEmail,sendEmailVerification,signOut,deleteUser} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'
import {getFirestore,collection,doc,getDoc,getDocs,query,where,writeBatch} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore-lite.js'

const app=initializeApp({
  apiKey:'AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',
  authDomain:'ochecrew.firebaseapp.com',projectId:'ochecrew',
  appId:'1:431060381379:web:c61c2422628e0719653c76'
})
const auth=getAuth(app), db=getFirestore(app)
const $=id=>document.getElementById(id)
const notice=text=>$('notice').textContent=text
// These indexes are persisted in Firestore. Never reorder them.
const counties='Antrim|Armagh|Carlow|Cavan|Clare|Cork|Derry/Londonderry|Donegal|Down|Dublin|Fermanagh|Galway|Kerry|Kildare|Kilkenny|Laois|Leitrim|Limerick|Longford|Louth|Mayo|Meath|Monaghan|Offaly|Roscommon|Sligo|Tipperary|Tyrone|Waterford|Westmeath|Wexford|Wicklow'.split('|')
counties.forEach((name,i)=>$('county').add(new Option(name,i)))
const inviteUrl=county=>{
  const link=new URL('player.html',location.href)
  link.searchParams.set('county',county)
  link.hash='register'
  return link.href
}
const virtualReturn=new URLSearchParams(location.search).get('virtual')==='1'
const requestedCounty=new URLSearchParams(location.search).get('county')
const invited=counties.find((name,i)=>String(i)===requestedCounty)
if(invited)$('county').value=requestedCounty
$('copyInvite').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('inviteUrl').value)
    $('copyStatus').textContent='Link copied'
  }catch{
    $('inviteUrl').select()
    $('copyStatus').textContent='Select Copy to share this link.'
  }
}
let day=0, saved, registering=false, dirty=false
const hours=Array(168).fill('0')
const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const clock=h=>String(h).padStart(2,'0')+':00'
let lastHoursChange
function resetHoursUndo(){
  lastHoursChange=null
  $('undoHours').hidden=true
}
function editHours(kind,change){
  const previous=hours.slice()
  change()
  if(previous.join('')===hours.join(''))return
  lastHoursChange={previous,day,kind}
  $('undoHours').textContent=kind==='clear'?'Undo clearing '+days[day]:'Undo repeat'
  $('undoHours').hidden=false
  paint()
  if(kind==='clear')$('undoHours').focus({preventScroll:true})
}
$('clearDay').onclick=()=>editHours('clear',()=>hours.fill('0',day*24,(day+1)*24))
$('repeatHours').onclick=()=>editHours('repeat',()=>{
  const first=day<5?0:5, end=day<5?5:7
  for(let d=first;d<end;d++){
    for(let h=0;h<24;h++){
      if(hours[day*24+h]==='1')hours[d*24+h]='1'
    }
  }
})
$('undoHours').onclick=()=>{
  const {previous,day:original,kind}=lastHoursChange
  day=original
  hours.splice(0,168,...previous)
  resetHoursUndo()
  paint()
  $(kind==='clear'?'clearDay':'repeatHours').focus({preventScroll:true})
}
function warnBeforeLeaving(event){
  event.preventDefault()
  event.returnValue=true
}
function trackChanges(){
  dirty=!!saved && ($('alias').value.trim()!==saved.alias || $('age').value!==saved.ageBand ||
    $('level').value!==saved.level || $('pool').checked!==pooled || hours.join('')!==saved.hours)
  $('dirty').textContent=dirty?'Unsaved profile changes. Save to update your playing hours and details.':''
  if(dirty)window.addEventListener('beforeunload',warnBeforeLeaving)
  else window.removeEventListener('beforeunload',warnBeforeLeaving)
}
$('profile').addEventListener('input',trackChanges)
function loadSavedProfile(){
  $('pool').checked=pooled
  $('alias').value=saved.alias
  $('county').value=saved.county
  $('county').disabled=true
  $('age').value=saved.ageBand
  $('level').value=saved.level
  hours.splice(0,168,...saved.hours)
  $('profileTitle').textContent='Edit profile & hours'
  $('setupHint').hidden=true
  $('cancel').hidden=false
  $('save').textContent='Save changes'
  resetHoursUndo()
}
$('edit').onclick=()=>{
  loadSavedProfile()
  paint()
  notice('')
  $('league').hidden=true
  $('profile').hidden=false
  window.scrollTo(0,0)
  $('alias').focus({preventScroll:true})
}
$('cancel').onclick=()=>{
  if(!saved || $('profile').dataset.busy || (dirty&&!confirm('Discard your unsaved changes?')))return
  loadSavedProfile()
  paint()
  $('profile').hidden=true
  $('league').hidden=false
  notice('')
  window.scrollTo(0,0)
  $('edit').focus({preventScroll:true})
}
function paint(){
  trackChanges()
  $('repeatHours').textContent='Repeat '+days[day]+' hours '+(day<5?'Mon–Fri':'Sat–Sun')
  $('clearDay').textContent='Clear '+days[day]+' hours'
  const empty=!hours.slice(day*24,day*24+24).includes('1')
  $('repeatHours').disabled=empty
  $('clearDay').disabled=empty
  Array.from($('days').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(day===i)))
  Array.from($('hours').children).forEach((b,i)=>{
    b.setAttribute('aria-label',days[day]+' '+clock(i)+(i===0?' (midnight)':i===12?' (noon)':''))
    b.setAttribute('aria-pressed',String(hours[day*24+i]==='1'))
  })
  const total=hours.filter(v=>v==='1').length
  $('selection').textContent=total?total+' hour'+(total===1?'':'s')+' available each week':'No hours selected yet'
  $('week').replaceChildren()
  days.forEach((label,index)=>{
    const ranges=[]
    const slots=hours.slice(index*24,index*24+24)
    for(let h=0;h<24;){
      if(slots[h]!=='1'){h++;continue}
      const start=h
      while(slots[h]==='1')h++
      ranges.push((start===0?'00:00 (midnight)':start===12?'12:00 (noon)':clock(start))+'–'+(h===24?'midnight':clock(h)))
    }
    if(!ranges.length)return
    const row=document.createElement('div')
    row.textContent=label+' '+ranges.join(', ')
    $('week').append(row)
  })
}
function buttons(id,labels,choose){
  labels.forEach((label,i)=>{
    const b=document.createElement('button')
    b.type='button'
    b.textContent=label
    b.onclick=()=>{choose(i);paint()}
    $(id).append(b)
  })
}
buttons('days',days,i=>day=i)
buttons('hours',Array.from({length:24},(_,i)=>clock(i)),i=>{
  resetHoursUndo()
  const slot=day*24+i
  hours[slot]=hours[slot]==='1'?'0':'1'
})
function mode(){
  registering=location.hash==='#register'
  $('heading').textContent=registering?'Join OcheCrew':'Welcome back'
  $('intro').textContent=registering?'Verify your email after signup, then choose your county and playing hours.':'Sign in to manage your county entry and playing hours.'
  if(registering&&invited)$('intro').textContent=invited+' is preselected. After email verification, check your county before saving. The Introduction League matches players across Ireland.'
  if(virtualReturn)$('intro').textContent='Use one OcheCrew account for Live and Virtual. Verify your email to return to Career Mode. No county entry required.'
  if(welcomeReference(location.hash))$('intro').textContent='Sign in with your league admin account to open the player’s welcome chat.'
  if(location.hash==='#welcomeChat')$('intro').textContent='Sign in with your league account to read and reply to the admin in your welcome chat.'
  if(fixtureFromHash(location.hash))$('intro').textContent='Sign in with the account you used to book this match. You’ll return to the fixture after signing in.'
  if(pairFromHash(location.hash))$('intro').textContent='Sign in with your league account to open your weekly pairing and agree a time.'
  $('enter').textContent=registering?'Create free account':'Sign in'
  $('toggle').href=registering?'#login':'#register'
  $('toggle').textContent=registering?'Already registered? Sign in':'Create account'
  $('password').autocomplete=registering?'new-password':'current-password'
  $('password').minLength=registering?10:1
  $('hint').hidden=!registering
  $('reset').hidden=registering
}
// A link may arrive before sign-in, the approval check or the chat module.
function openWelcomeLink(fallback=null){
  if(location.hash!=='#welcomeChat'||$('league').hidden||accountChanged())return
  const chat=$('welcomeChat').querySelector('details.private-chat')
  if(!fallback&&!chat)return
  const target=fallback||chat.querySelector('summary')
  if(fallback)target.tabIndex=-1
  else chat.open=true
  history.replaceState(history.state,'',location.pathname+location.search)
  target.focus({preventScroll:true})
  const section=fallback||chat
  section.scrollIntoView({block:'start'})
}
window.addEventListener('hashchange',()=>{
  mode()
  openWelcomeLink()
})
mode()
function report(e){
  const messages={
    'auth/email-already-in-use':'Try signing in or resetting your password.',
    'auth/invalid-credential':'Check your email and password or reset your password.',
    'auth/too-many-requests':'Please wait before trying again.',
    'auth/requires-recent-login':'Sign out and sign back in before deleting your account.',
    'auth/weak-password':'Choose a stronger password.',
    'permission-denied':'Access denied. Refresh and check your email verification.',
    'auth/network-request-failed':'Check your connection and try again.'
  }
  notice(messages[e.code]||'Could not complete this step. Refresh and try again.')
}
// A profile editor belongs to the account that opened it, even across tabs.
let profileOwner,leaving=false,exitPage='player.html'
function accountChanged(){
  if(leaving)return true
  if(!profileOwner||auth.currentUser?.uid===profileOwner)return false
  leaving=true
  stopAlerts?.()
  window.removeEventListener('beforeunload',warnBeforeLeaving)
  document.body.inert=true
  document.body.hidden=true
  location.replace(exitPage)
  return true
}
function action(id,fn){
  const el=$(id)
  const isForm=el.tagName==='FORM'
  el[isForm?'onsubmit':'onclick']=async event=>{
    event.preventDefault()
    if(accountChanged()||el.dataset.busy)return
    el.dataset.busy='yes'
    const btn=isForm?event.submitter:el
    if(btn)btn.disabled=true
    notice('Working…')
    try{await fn()}catch(e){report(e)}
    finally{delete el.dataset.busy;if(btn)btn.disabled=false}
  }
}
const player=()=>doc(db,'players',profileOwner)
const member=()=>doc(db,'members',profileOwner)
const poolRef=()=>doc(db,'pool',profileOwner)
const approvalRef=()=>doc(db,'approvals',profileOwner)
let pooled=false
$('reviewPool').onclick=()=>{
  if(pooled!==false||$('edit').disabled||accountChanged())return
  $('edit').click()
  $('pool').focus({preventScroll:true})
  $('pool').scrollIntoView({block:'center'})
}
function poolStatus(approved){
  $('reviewPool').hidden=pooled!==false
  if(pooled===null){
    $('poolStatus').textContent='Pool preference unavailable. Reconnect and retry loading your profile before editing.'
    $('retryProfile').hidden=false
    return
  }
  const area=pooled?'All-island pool':'County only'
  const guidance=approved===true
    ? (pooled?'Find approved opponents across Ireland in My fixtures.':'Find approved opponents in your county in My fixtures.')
    : approved===false?'Only an admin can invite you for a welcome leg. Friendlies unlock after approval.'
    : approved===null?'Approval status unavailable.':'Checking welcome match approval…'
  $('poolStatus').textContent=area+' · '+guidance
}
async function syncAddress(user,action='sync'){
  try{
    const token=await user.getIdToken()
    if(auth.currentUser!==user)return false
    const response=await fetch('/api/alert-address',{method:'POST',keepalive:true,
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action})})
    return response.status===204
  }catch{return false}
}
window.addEventListener('online',()=>{
  if(saved){
    void notifyJoin(auth)
    void syncAddress(auth.currentUser)
  }
})
function showForm(legs){
  const strip=$('formLegs')
  strip.replaceChildren()
  $('formCard').hidden=!legs.length
  const date=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  for(const leg of legs){
    const button=document.createElement('button')
    button.type='button'
    button.textContent=leg.won?'W':'L'
    button.classList.toggle('win',leg.won)
    const label=(leg.won?'Won':'Lost')+' against '+leg.opponent+' · '+date.format(leg.at)
    button.setAttribute('aria-label',label)
    button.onclick=()=>{
      for(const item of strip.children)item.setAttribute('aria-pressed',String(item===button))
      $('formOpponent').textContent=label
      $('formDetails').textContent=leg.count+' visits · '+leg.average+' points per visit · Best '+leg.high
    }
    strip.append(button)
  }
  strip.lastElementChild?.click()
}
let summaryRequest=0
// Only replace a suggestion while it is still untouched. Never store chat text.
const suggestedDrafts=new WeakSet()
function selectedWelcomeTimes(){
  return Array.from($('welcomeChoices').querySelectorAll('input:checked'))
    .sort((a,b)=>Number(a.dataset.at)-Number(b.dataset.at))
}
function welcomeMessage(){
  const choices=selectedWelcomeTimes().map(box=>box.value)
  return ['Hi, I’d like to arrange a welcome leg. My player name is '+saved.alias+'.',
    choices.length?'I can play at these times in Ireland:\n'+choices.join('\n'):'',
    $('welcomeNote').value.trim()||(!choices.length?'When are you free?':'')].filter(Boolean).join('\n\n')
}
function updateWelcomeEmail(){
  if($('welcomeDraftStatus'))$('welcomeDraftStatus').textContent=''
  const message=welcomeMessage()
  if($('welcomePreview')){
    $('welcomePreviewText').textContent=message
    $('welcomeLength').textContent=message.length>500?
      'Remove '+(message.length-500)+' characters to fit in private chat.':message.length+' of 500 chat characters'
  }
  $('welcomeEmail').href='mailto:info@ochecrew.com?subject=Welcome%20match&body='+encodeURIComponent(message)
}
// Keep only timestamps, scoped to this dashboard, across fixture refreshes.
const welcomeSelection=new Set()
function showSelectedTimes(selected){
  const list=$('selectedWelcomeTimes')
  if(!list)return
  list.replaceChildren()
  selected.forEach((box,index)=>{
    const remove=document.createElement('button')
    remove.type='button'
    remove.textContent='Remove '+box.value
    remove.onclick=()=>{
      box.checked=false
      syncWelcomeSelection()
      const next=list.children[index]||list.lastElementChild||$('welcomeNote')
      next.focus()
    }
    list.append(remove)
  })
}
function syncWelcomeSelection(){
  const boxes=$('welcomeChoices').querySelectorAll('input')
  welcomeSelection.clear()
  const selected=selectedWelcomeTimes()
  for(const box of selected)welcomeSelection.add(Number(box.dataset.at))
  showSelectedTimes(selected)
  for(const box of boxes)box.disabled=!box.checked&&(welcomeSelection.size>=3||Number(box.dataset.at)<Date.now()+60000)
  $('welcomeSelectionStatus').textContent=welcomeSelection.size===3?'3 times selected. Remove one to choose another.':welcomeSelection.size+' of 3 times selected.'
  updateWelcomeEmail()
}
function checkWelcomeTimes(){
  if(welcomeSelection.size&&!$('welcomeChoices').childElementCount){
    $('welcomeDraftStatus').textContent='Your selected times still need checking. Wait for them to load or refresh the player area.'
    return false
  }
  const stale=Array.from($('welcomeChoices').querySelectorAll('input:checked')).filter(el=>Number(el.dataset.at)<Date.now()+60000)
  if(!stale.length)return true
  for(const el of stale){
    el.checked=false
    el.disabled=true
  }
  syncWelcomeSelection()
  $('welcomeDraftStatus').textContent='A selected time is too close or has passed. Check your remaining choices or refresh the player area for new times.'
  return false
}
// A generated draft may outlive its selected slots. Recheck it at Send,
// leaving manually composed or edited chat messages alone.
function clearDraftWarning(){
  $('welcomeChat').querySelector('[data-draft-warning]')?.remove()
}
$('welcomeChat').addEventListener('chat-before-send',event=>{
  const input=event.target
  if(!suggestedDrafts.has(input))return
  clearDraftWarning()
  if(checkWelcomeTimes()&&input.value===welcomeMessage())return
  event.preventDefault()
  const warning=document.createElement('div')
  warning.dataset.draftWarning=''
  const note=document.createElement('p')
  note.setAttribute('role','alert')
  note.textContent='Nothing sent. Your times or note may have changed. Review your suggestions and add them to chat again, or edit this message yourself.'
  const review=document.createElement('button')
  review.type='button'
  review.textContent='Review welcome times'
  review.onclick=()=>{
    const request=$('welcomeRequest')
    request.open=true
    request.querySelector('summary').focus()
  }
  warning.append(note,review)
  input.closest('label').after(warning)
  review.focus()
})
if($('draftWelcomeChat'))$('welcomeEmail').onclick=event=>{if(!checkWelcomeTimes())event.preventDefault()}
if($('draftWelcomeChat'))$('draftWelcomeChat').onclick=()=>{
  if(!checkWelcomeTimes())return
  const status=$('welcomeDraftStatus'),input=$('welcomeChat').querySelector('textarea')
  if(!input||input.disabled){
    status.textContent='Chat is unavailable. Try again later or open the email draft.'
    return
  }
  const text=welcomeMessage()
  if(text.length>500){
    status.textContent='Shorten your message by '+(text.length-500)+' characters to fit in chat.'
    return
  }
  if(!input.value.trim()||suggestedDrafts.has(input)){
    clearDraftWarning()
    input.value=text
    input.dispatchEvent(new Event('draft-prepared'))
    if(!suggestedDrafts.has(input)){
      suggestedDrafts.add(input)
      input.addEventListener('input',()=>{
        suggestedDrafts.delete(input)
        clearDraftWarning()
      },{once:true})
    }
  }else if(input.value!==text){
    status.textContent='You already have a chat draft. Review or clear it before adding your times.'
    return
  }
  status.textContent='Draft ready for review. Nothing sent.'
  input.closest('details').open=true
  input.focus()
}
function welcomeChoices(matches){
  const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  const slots=sharedWelcomeTimes(saved.hours,saved.hours,matches,Date.now(),[auth.currentUser.uid])
  const host=$('welcomeChoices')
  host.replaceChildren()
  const previous=welcomeSelection.size
  const retained=slots.filter(at=>welcomeSelection.has(at))
  const top=retained.length?[...retained]:slots.slice(0,1)
  if(top.length)top.push(...suggestExtras(top[0],slots,top.slice(1)))
  if(!slots.length){
    const hint=document.createElement('p')
    hint.textContent='No free times found in your saved hours over the next 14 days. Suggest a date and time below or update your hours.'
    const edit=document.createElement('button')
    edit.type='button'
    edit.textContent='Edit profile & hours'
    edit.onclick=()=>$('edit').click()
    $('welcomeChoices').append(hint,edit)
  }
  function addChoice(parent,at){
    const label=document.createElement('label'),box=document.createElement('input')
    box.type='checkbox'
    box.style.cssText='display:inline;width:auto;margin:0 10px 0 0'
    box.value=clock.format(at)
    box.dataset.at=String(at)
    label.append(box,box.value)
    box.checked=welcomeSelection.has(at)
    parent.append(label)
  }
  for(const at of top)addChoice(host,at)
  if(slots.length>top.length){
    const more=document.createElement('details')
    const summary=document.createElement('summary')
    summary.textContent='Other times in the next 14 days'
    more.append(summary)
    const day=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'long',day:'numeric',month:'short'})
    let group,lastDay
    for(const at of slots){
      if(top.includes(at))continue
      const date=day.format(at)
      if(date!==lastDay){
        lastDay=date
        group=document.createElement('details')
        const heading=document.createElement('summary')
        heading.textContent=date
        group.append(heading)
        more.append(group)
      }
      addChoice(group,at)
    }
    host.append(more)
  }
  host.onchange=syncWelcomeSelection
  syncWelcomeSelection()
  if(previous>retained.length)$('welcomeSelectionStatus').textContent+=' Some times are no longer available. Review your draft before sending.'
}
function refreshDashboard(){
  const approval=getDoc(approvalRef()).then(doc=>doc.metadata?.fromCache?null:doc.exists()).catch(()=>null)
  return Promise.all([showFixtures(approval),table(approval)])
}
async function showFixtures(approval){
  const request=++summaryRequest, uid=auth.currentUser.uid
  const box=$('fixtureSummary')
  if($('membership'))showMembership($('membership'))
  $('welcomeChoices').replaceChildren()
  showSelectedTimes([])
  $('welcomeSelectionStatus').textContent='Checking your saved hours…'
  updateWelcomeEmail()
  box.replaceChildren()
  $('formCard').hidden=true
  try{
    const list=await getDocs(query(collection(db,'fixtures'),where('players','array-contains',uid)))
    if(request!==summaryRequest||auth.currentUser?.uid!==uid)return
    if(list.metadata?.fromCache){
      $('welcomeSelectionStatus').textContent='Reconnect and refresh to check available times.'
      box.textContent='Reconnect and choose Refresh player area to check your fixtures and results.'
      return
    }
    const matches=list.docs.map(d=>({...d.data(),fixtureId:d.id}))
    welcomeChoices(matches)
    const table=seriesTable(list.docs)
    const results=resultRecords(list.docs,table).map(record=>record.data())
    showForm(recentForm(results,uid))
    if(!$('formCard').hidden)renderProgress($('progressStats'),progress(results,uid))
    {
      const grant=getDoc(doc(db,'founders',uid)).then(founderSnapshot).catch(()=>undefined)
      await Promise.all([getDocs(query(collection(db,'weekly'),where('players','array-contains',uid))),approval,grant]).then(([snapshot,approved,founder])=>{
        if(request!==summaryRequest||auth.currentUser?.uid!==uid)return
        if(snapshot.metadata?.fromCache){
          box.append('Reconnect and choose Refresh player area to check your weekly pairing and record.')
          return
        }
        const assignments=snapshot.docs.map(d=>({...d.data(),id:d.id}))
        const current=assignments.filter(p=>p.group&&p.opens?.toMillis()<=Date.now())
          .sort((a,b)=>b.weekOf.localeCompare(a.weekOf))[0]
        if(current&&pooled)$('leagueName').textContent=current.group
        const now=Date.now()
        const stats=personalWeekly(list.docs,assignments,uid,now)
        if($('membership')){
          const panel=$('membership'),user=auth.currentUser
          const currentPlayer=()=>request===summaryRequest&&auth.currentUser?.uid===uid
          showMembership(panel,stats,founder,now)
          if(founder!==undefined)accountBilling(user).then(status=>{
            if(!currentPlayer())return
            showMembership(panel,stats,founder,now,status.available)
            renderBilling(panel,status,stats,membership(stats,founder,now).pro,user,currentPlayer)
          }).catch(()=>{
            if(currentPlayer()){
              showMembership(panel,stats,founder,now,true)
              panel.append(' Membership check unavailable. Refresh or contact info@ochecrew.com.')
            }
          })
        }
        if(!pooled)return
        if(stats.played){
          const history=document.createElement('details')
          const summary=document.createElement('summary')
          summary.textContent='My weekly record · '+stats.played+' played · '+stats.won+' won · '+stats.lost+' lost · '+stats.winRate+'% wins'
          const intro=document.createElement('p')
          intro.textContent='Only confirmed weekly matches count here. Welcome legs and friendlies are excluded. Pre-season results earn no league points.'
          const scoring=document.createElement('p')
          scoring.textContent=stats.average+' points per visit over '+stats.visits+' visits · Best visit '+stats.highest+' · Best checkout '+(stats.bestFinish||'—')
          const highScores=document.createElement('p')
          highScores.textContent='Visits scoring 100–139 ('+stats.tons+') · 140–179 ('+stats.bigTons+') · 180s ('+stats.maximums+')'
          const recent=document.createElement('strong')
          recent.textContent='Recent weekly results'
          history.append(summary)
          if(stats.played>1){
            const form=document.createElement('p')
            form.textContent='Last '+stats.recent.length+' results (latest first) · '+stats.recent.map(g=>g.won?'Win':'Loss').join(' · ')+
              ' — Current winning streak '+stats.winStreak+' · Best streak '+stats.bestStreak
            history.append(form)
            if(Number.isFinite(stats.visitChange)){
              const change=document.createElement('p')
              const [latest,previous]=stats.recent
              const direction=stats.visitChange>0?'up ':stats.visitChange<0?'down ':''
              change.textContent='Latest weekly average · '+latest.average+' points per visit ('+
                (direction?direction+Math.abs(stats.visitChange).toFixed(1)+' from '+previous.average:'unchanged')+')'
              history.append(change)
            }
          }
          history.append(scoring,highScores)
          if(stats.fewestVisits){
            const best=stats.fewestVisits
            const row=document.createElement('p')
            const link=document.createElement('a')
            link.href=best.href
            link.textContent=(best.count>1?'Latest · ':'')+'Week of '+best.week+' ↗'
            row.append('Fewest visits to win · '+best.visits+(best.count>1?' (achieved '+best.count+' times)':'')+' · ',link)
            history.append(row)
          }
          history.append(intro,recent)
          for(const game of stats.recent){
            const link=document.createElement('a')
            link.href=game.href
            link.textContent='Week of '+game.week+' · '+(game.won?'Won':'Lost')+' against '+game.opponent+' ↗'
            const row=document.createElement('p')
            row.append(link)
            for(const [label,line] of [['You',game],['Opponent',game.opponentStats]]){
              const finish=line.checkout===null?line.remaining+' left':'Checkout '+line.checkout
              row.append(document.createElement('br'),label+' · '+line.average+' points per visit · '+
                line.visits+' visits · Highest visit '+line.highest+' · '+finish)
            }
            history.append(row)
          }
          box.append(history)
        }
        const step=approved===null?null:firstMatchStep(list.docs,uid,approved,assignments,now)
        const prompts=pairingCards(assignments,uid,saved.hours,matches,now,step?.[4].split('#fixture=')[1])
        const unfinished=stats.unfinished.filter(game=>game.href!==step?.[4])
        if(unfinished.length){
          const panel=document.createElement('div')
          const title=document.createElement('strong')
          title.textContent='Finish an earlier weekly match'
          panel.append(title)
          for(const game of unfinished){
            const link=document.createElement('a')
            link.href=game.href
            link.textContent='Resume week of '+game.week+' ↗'
            const row=document.createElement('p')
            row.append(link,document.createElement('br'),'You have '+game.remaining+' left · Opponent has '+game.other+' left')
            panel.append(row)
          }
          box.prepend(panel)
        }
        const pending=stats.pending.filter(game=>game.href!==step?.[4])
        if(pending.length){
          const panel=document.createElement('div')
          const title=document.createElement('strong')
          title.textContent='Unconfirmed weekly results'
          panel.append(title)
          for(const game of pending){
            const link=document.createElement('a')
            link.href=game.href
            link.textContent=game.action+' · '+game.opponent+' · Week of '+game.week+' ↗'
            const row=document.createElement('p')
            row.append(link)
            panel.append(row)
          }
          box.prepend(panel)
        }
        if(!prompts.length&&!step)return
        const group=document.createElement('div')
        group.className='weekly-prompt'
        if(step){
          const [number,title,detail,action,href]=step
          const progress=document.createElement('small')
          progress.textContent=number===5?'Your second week':'First weekly match · '+number+' of 4'
          const heading=document.createElement('h2')
          heading.textContent=title
          const copy=document.createElement('p')
          copy.textContent=detail
          const link=document.createElement('a')
          link.href=href
          link.textContent=action+' ↗'
          if(href==='#edit')link.onclick=e=>{e.preventDefault();$('edit').click()}
          group.append(progress,heading,copy,link)
        }
        box.prepend(group)
        if(!prompts.length)return
        const heading=document.createElement('strong')
        heading.textContent='Your weekly pairings · Pre-season'
        group.append(heading)
        for(const {text,href,pairHref} of prompts){
          const target=href||pairHref
          const line=document.createElement('p')
          if(target&&target!==step?.[4]){
            const direct=document.createElement('a')
            direct.href=target
            direct.textContent=text+' ↗'
            line.append(direct)
          }else line.textContent=text
          group.append(line)
        }
        const link=document.createElement('a')
        link.href='matches.html#weekly'
        link.textContent='Open weekly fixtures ↗'
        if(step?.[4]!==link.getAttribute('href'))group.append(link)
      }).catch(()=>{
        if(request===summaryRequest&&auth.currentUser?.uid===uid)box.append('Open My fixtures to check weekly pairings.')
      })
    }
    if(request!==summaryRequest||auth.currentUser?.uid!==uid)return
    for(const text of pendingLegs(list.docs,uid,table)){
      const link=document.createElement('a')
      link.textContent=text
      link.href='matches.html#series'
      const line=document.createElement('p')
      line.append(link)
      box.append(line)
    }
    for(const {text,href} of fixtureActions(matches,uid,Date.now())){
      const link=document.createElement('a')
      link.href=href
      link.textContent=text+' ↗'
      const line=document.createElement('p')
      line.append(link)
      box.append(line)
    }
    for(const text of [seriesRecord(list.docs,uid,table),recordLine(results,uid)]){
      if(!text)continue
      const line=document.createElement('p')
      line.textContent=text
      box.append(line)
    }
  }catch{
    if(request===summaryRequest){
      if(!$('welcomeChoices').childElementCount)$('welcomeSelectionStatus').textContent='Refresh the player area to retry loading times.'
      box.textContent='Open My fixtures to check your next match.'
    }
  }
}
function dashboard(){
  welcomeSelection.clear()
  const county=saved.county
  const level=Array.from($('level').options).find(option=>option.value===saved.level)
  $('experienceLabel').textContent='Experience · '+(level?.textContent||'Choose your level')
  $('leagueName').textContent=pooled===null?'My player profile':pooled?'Introduction League':counties[county]+' players'
  $('identity').textContent=saved.alias+' · Profile saved'
  $('inviteUrl').value=inviteUrl(county)
  $('inviteDescription').textContent='Share this free sign-up link with another player. It preselects '+counties[county]+' and contains no player details.'
  $('profile').hidden=true
  $('league').hidden=false
  startAlerts()
  $('welcomeStart').hidden=true
  $('welcomeRequest').hidden=true
  $('welcomeRequest').open=false
  if($('welcomePreview'))$('welcomePreview').open=false
  $('welcomeNote').value=''
  $('welcomeNote').oninput=updateWelcomeEmail
  poolStatus()
  $('welcomeStatus').textContent=''
  $('welcomeChat').hidden=true
  void refreshDashboard()
}
async function table(approval){
  const request=summaryRequest
  const roster=$('countyRoster')
  roster.replaceChildren()
  $('count').textContent='Loading county players…'
  approval.then(approved=>{
    if(request!==summaryRequest||accountChanged())return
    poolStatus(approved)
    const host=$('welcomeChat'),uid=auth.currentUser.uid
    host.hidden=approved!==false
    $('welcomeStart').hidden=approved!==false
    $('welcomeRequest').hidden=approved!==false
    alerts.adminFailed=approved===null
    alerts.adminWaiting=approved===false
    alerts.refresh()
    if(approved===null){
      const chat=host.querySelector('details.private-chat')
      if(chat)chat.open=false
      $('welcomeStatus').textContent='Welcome match status unavailable. Reconnect and choose Refresh player area.'
      return
    }
    if(approved)host.replaceChildren()
    else Promise.all([import('./chat.mjs'),import('https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js')])
      .then(([chat,sdk])=>{
        if(request===summaryRequest&&auth.currentUser?.uid===uid&&!$('welcomeRequest').hidden){
          alerts.adminWaiting=false
          chat.mountChat(host,sdk.getFirestore(app),auth,'welcome',uid,'Message the league admin','League admin')
          openWelcomeLink()
        }
      }).catch(()=>{
        if(request===summaryRequest&&auth.currentUser?.uid===uid){
          alerts.adminWaiting=false
          alerts.adminFailed=true
          alerts.refresh()
          host.textContent='Chat unavailable. You can still arrange a welcome leg by email.'
          openWelcomeLink(host)
        }
      })
    $('welcomeTitle').textContent='Welcome, '+saved.alias
    $('welcomeStatus').textContent=approved?'Welcome match approved. Welcome chat is now closed.':'Need a time? Send your availability below. Check My fixtures for invitations and confirmed bookings.'
    if(approved)openWelcomeLink($('welcomeStatus'))
  }).catch(()=>{
    if(request===summaryRequest&&!accountChanged())
      $('welcomeStatus').textContent='Welcome match status unavailable. Refresh to try again.'
  })
  const county=saved.county
  let list
  try{
    const [approved,self]=await Promise.all([
      getDocs(query(collection(db,'members'),...directoryFilters(where,county))),
      getDoc(member())
    ])
    const people=directoryPeople(approved.docs)
    if(self.exists())people.set(self.id,self.data())
    list={docs:Array.from(people,([id,data])=>({id,data:()=>data})),metadata:approved.metadata}
  }catch{
    if(request===summaryRequest&&!accountChanged())
      $('count').textContent='Couldn’t load the county list. Use Refresh player area to try again.'
    return
  }
  if(request!==summaryRequest||accountChanged())return
  if(list.metadata?.fromCache){
    $('count').textContent='Reconnect and refresh the player area to check your county list.'
    return
  }
  for(const entry of list.docs.sort((a,b)=>a.data().alias.localeCompare(b.data().alias,'en'))){
    const row=document.createElement('li')
    const mine=entry.id===auth.currentUser.uid
    row.textContent=entry.data().alias+(mine?' (you)':'')
    if(mine)row.setAttribute('aria-current','true')
    roster.append(row)
  }
  if(!list.docs.some(entry=>entry.id===auth.currentUser.uid)){
    $('identity').textContent=saved.alias+' · Profile saved'
    $('count').textContent='Your profile is saved but your county entry is missing. Choose Edit profile & hours, then Save changes to restore it.'
    return
  }
  $('identity').textContent=saved.alias+' · Registered in '+counties[county]
  const total=list.docs.length
  $('count').textContent=counties[county]+' · '+total+(total===1?' player shown':' players shown')+' · You and approved county players'
}
let profileRequest=0
async function start(){
  if(accountChanged())return
  const request=++profileRequest
  $('retryProfile').hidden=true
  const user=auth.currentUser
  notice('')
  $('login').hidden=!!user
  $('settings').hidden=$('logout').hidden=!user
  if(!user)return
  profileOwner=user.uid
  $('account').hidden=false
  $('account').textContent='Signed in as '+user.email
  $('verify').hidden=user.emailVerified
  if(!user.emailVerified){
    $('sent').textContent=user.email
    $('afterVerification').textContent=virtualReturn
      ? 'Once verified, you’ll return to Career Mode. You can join the league later.'
      : 'Next, save your county and playing hours. Your separate welcome email will include links to your fixtures and the player guide.'
    return
  }
  if(virtualReturn){
    const view=new URLSearchParams(location.search).get('view')
    location.replace('/virtual.html?mode=career'+(view==='ranks'||view==='room'?'&view='+view:''))
    return
  }
  if(welcomeReference(location.hash)){
    location.replace('admin.html'+location.hash)
    return
  }
  getDoc(doc(db,'admins',user.uid)).then(role=>{
    if(!accountChanged()&&role.exists()&&!document.getElementById('adminLink')){
      const link=document.createElement('a')
      link.id='adminLink'
      link.href='admin.html'
      link.textContent='League admin'
      document.querySelector('header').append(link)
    }
  }).catch(()=>{})
  try{
    const snapshot=await getDoc(player())
    if(accountChanged()||request!==profileRequest)return
    // A cached miss cannot establish that this is a first registration.
    if((saved||snapshot.metadata?.fromCache)&&!snapshot.exists())throw Error('Profile not verified')
    saved=snapshot.data()
  }catch{
    if(accountChanged()||request!==profileRequest)return
    notice('You’re signed in. We couldn’t load your player profile. Check your connection and retry here.')
    $('retryProfile').hidden=false
    return
  }
  if(saved){
    void syncAddress(user)
    if(fixtureFromHash(location.hash)||pairFromHash(location.hash)){
      location.replace('matches.html'+location.hash)
      return
    }
    void notifyJoin(auth)
    const membership=await getDoc(poolRef()).then(snapshot=>snapshot.metadata?.fromCache?null:snapshot.exists()).catch(()=>null)
    if(accountChanged()||request!==profileRequest)return
    pooled=membership
    $('edit').disabled=pooled===null
    dashboard()
    return
  }
  paint()
  $('profile').hidden=false
  window.scrollTo(0,0)
}
action('retryProfile',start)
action('login',async()=>{
  const create=registering
  const method=create?createUserWithEmailAndPassword:signInWithEmailAndPassword
  const {user}=await method(auth,$('email').value.trim(),$('password').value)
  $('password').value=''
  await start()
  if(create){
    await verificationLink(user)
  }
})
action('reset',async()=>{
  if(!$('email').reportValidity())return notice('Enter your email address.')
  await sendPasswordResetEmail(auth,$('email').value.trim())
  notice('If your email is registered, check your inbox for a reset link.')
})
let lastLink=0
async function verificationLink(user){
  const seconds=Math.ceil((lastLink+60000-Date.now())/1000)
  if(seconds>0)return notice('Allow '+seconds+' seconds before requesting another verification email.')
  try{
    await sendEmailVerification(user)
    lastLink=Date.now()
    notice('Verification link sent. Check your inbox and junk folder, then return here.')
  }catch(e){
    notice(e.code==='auth/too-many-requests'?'Too many requests. Wait before trying again. Your login is saved.':'Your login is saved but the email request failed. Check your connection and choose Send link again.')
  }
}
action('resend',()=>verificationLink(auth.currentUser))
document.addEventListener('visibilitychange',async()=>{
  const user=auth.currentUser
  if(document.hidden||!user||$('verify').hidden||$('refresh').disabled)return
  try{
    await user.reload()
    if(user===auth.currentUser&&user.emailVerified&&!$('verify').hidden){
      await user.getIdToken(true)
      await start()
    }
  }catch{notice('Could not check verification. Try I’ve verified my email again.')}
})
action('refresh',async()=>{
  await auth.currentUser.reload()
  if(!auth.currentUser.emailVerified)return notice('Open the link in your email first.')
  await auth.currentUser.getIdToken(true)
  await start()
})
action('profile',async()=>{
  const data={alias:$('alias').value.trim(),county:Number($('county').value),ageBand:$('age').value,level:$('level').value,hours:hours.join('')}
  if(data.alias.length<2)return notice('Choose a player name with at least two characters.')
  if(!data.hours.includes('1')){
    $('hours').querySelector('button').focus()
    return notice('Choose at least one hour when you can play, then save.')
  }
  const batch=writeBatch(db)
  batch.set(player(),data)
  const entry={county:data.county,alias:data.alias}
  if(saved){
    const previous=await getDoc(member())
    if(accountChanged())return
    if(previous.data()?.listed===true)entry.listed=true
  }
  batch.set(member(),entry)
  const optedIn=$('pool').checked
  if(optedIn)batch.set(poolRef(),entry)
  else if(pooled)batch.delete(poolRef())
  $('profile').inert=true
  try{await batch.commit()}finally{$('profile').inert=false}
  if(accountChanged())return
  void syncAddress(auth.currentUser)
  if(!saved)void notifyJoin(auth,true)
  pooled=optedIn
  saved=data
  trackChanges()
  resetHoursUndo()
  dashboard()
  notice('Profile saved for '+counties[data.county]+(optedIn?'. You’re in the all-island pool.':'. County-only friendlies selected.'))
  window.scrollTo(0,0)
})
action('reload',async()=>{await refreshDashboard();notice('')})
action('logout',async()=>{
  if(dirty&&!confirm('Discard unsaved edits and sign out?'))return notice('')
  await signOut(auth)
  accountChanged()
})
action('remove',async()=>{
  if(!confirm('Permanently remove your profile, county entry and login?'))return notice('')
  const user=auth.currentUser
  if(Date.now()-Date.parse(user.metadata.lastSignInTime)>240000)return notice('Sign out and sign back in before deleting your account.')
  if(user.emailVerified){
    let status
    try{status=await accountBilling(user)}catch{return notice('Could not check subscriptions. Contact info@ochecrew.com before deleting.')}
    if(accountChanged())return
    if(status.manage||status.pending)return notice('Please let checkout expire or cancel your subscription and wait for it to end before removing your login. Contact info@ochecrew.com for help.')
  }
  const batch=writeBatch(db)
  batch.delete(member())
  batch.delete(poolRef())
  batch.delete(approvalRef())
  batch.delete(player())
  await batch.commit()
  if(accountChanged())return
  if(user.emailVerified){
    const response=await fetch('/api/virtual-save',{
      method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
      body:JSON.stringify({action:'delete'})
    })
    if(!response.ok)return notice('Could not remove your Virtual data. Retry account deletion before signing out.')
    if(accountChanged())return
  }
  if(!await syncAddress(user,'remove'))return notice('Could not clear your email alerts. Retry account deletion before signing out.')
  if(accountChanged())return
  exitPage='./'
  try{await deleteUser(user)}catch(error){exitPage='player.html';throw error}
  accountChanged()
})
const alerts={checking:true,adminWaiting:true}
let stopAlerts,alertsStarted=false
unreadShortcut($('welcomeChat'),$('playerUnread'),()=>{
  if($('league').hidden){
    $('cancel').click()
  }
},alerts)
async function startAlerts(){
  if(alertsStarted)return
  alertsStarted=true
  $('playerUnread').hidden=false
  const uid=auth.currentUser.uid
  const update=feed=>{
    if(accountChanged())return
    Object.assign(alerts,feed)
    if(feed.retry)alerts.retry=()=>{if(!accountChanged())feed.retry()}
    alerts.refresh()
  }
  try{
    const [sdk,{thread}]=await Promise.all([import('https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'),import('./chat-store.mjs')])
    if(accountChanged())return
    const live=sdk.getFirestore(app)
    function listen(source,receive){
      const q=sdk.query(sdk.collection(live,source),sdk.where('players','array-contains',uid))
      return sdk.onSnapshot(q,{includeMetadataChanges:true},snapshot=>{
        if(accountChanged())return
        if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return receive('waiting')
        receive('ready',snapshot.docs.map(doc=>({...doc.data(),id:doc.id})))
      },error=>receive(alertFailure(error)))
    }
    function watch(room,receive){
      return thread(live,auth,room.kind,room.id).watch(rows=>receive('ready',rows),
        error=>receive(alertFailure(error)),()=>receive('waiting'))
    }
    stopAlerts=watchAlerts(uid,listen,watch,update)
  }catch{update({checking:false,failed:true})}
}
await auth.authStateReady()
onAuthStateChanged(auth,accountChanged)
window.addEventListener('pageshow',accountChanged)
await start().catch(report)
