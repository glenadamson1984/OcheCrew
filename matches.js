import {invitationAccess,directoryFilters,directoryPeople} from './league/invitations.mjs'
import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js'
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'
import {getFirestore,collection,doc,getDocFromServer as getDoc,getDocsFromServer as getDocs,query,where,addDoc,onSnapshot,runTransaction,Timestamp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
import {undo,checkout,recordLine,visitStats,replayLeg,previewVisit,visitQuestion,invalidConfirmations} from './score.mjs'
import {seriesTable,formats,resultRecords,seriesRecord} from './series.mjs'
import {fixtureCalendar,upcomingCalendar,fixtureFromHash,pairFromHash,fixtureUrl,reminderMinutes,updateSignInLinks} from './calendar.mjs'
import {bookingKey,rearrange,counterTimes,checkBookingUpdate} from './rearrange.mjs'
import {mountChat} from './chat.mjs'
import {unreadShortcut} from './chat-view.mjs'
import {invitationTimeIssue,sharedWelcomeTimes,weekBounds,inWeek,moveTimes,reviewAfter,weeklyAction,weeklyOffers,missedStart,closedOffer,protectsOpeningVisit} from './availability.mjs'
import {documentId} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
import {attachRoom,closeRoom,updateRoom} from './room.mjs'
import {setDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
import {fixtureClock as clock,available,repeatedIrishHour,times,reservedTimes,blocksAcceptance,rankTimes,suggestExtras,quickStart,overlaps,weeklyBooked,weeklySlots,noWeeklySlotsLeft,lastWeeklyOffer} from './availability.mjs'

const counties='Antrim|Armagh|Carlow|Cavan|Clare|Cork|Derry/Londonderry|Donegal|Down|Dublin|Fermanagh|Galway|Kerry|Kildare|Kilkenny|Laois|Leitrim|Limerick|Longford|Louth|Mayo|Meath|Monaghan|Offaly|Roscommon|Sligo|Tipperary|Tyrone|Waterford|Westmeath|Wexford|Wicklow'.split('|')
const app=initializeApp({
  apiKey:'AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',
  authDomain:'ochecrew.firebaseapp.com',projectId:'ochecrew',
  appId:'1:431060381379:web:c61c2422628e0719653c76'
})
const auth=getAuth(app), db=getFirestore(app), fixtures=collection(db,'fixtures')
const $=id=>document.getElementById(id)
let syncWarning='',canInvite=false,awaitingApproval=false
function setSyncWarning(message){
  if(message===syncWarning)return
  syncWarning=message
  for(const form of document.querySelectorAll('#active form[data-visit]'))
    form.dispatchEvent(new Event('scoreconnection'))
}
const notice=s=>$('notice').textContent=s||syncWarning
// One timer for all open pickers. Recheck on return from a suspended tab.
let pickerTimer,pickerWake=Infinity
function schedulePicker(at){
  if(at>=pickerWake)return
  clearTimeout(pickerTimer)
  pickerWake=at
  pickerTimer=setTimeout(refreshExpiredPickers,Math.min(2147483647,Math.max(0,at-Date.now())))
}
function refreshExpiredPickers(){
  clearTimeout(pickerTimer)
  pickerWake=Infinity
  if(sessionEnded||document.hidden)return
  const now=Date.now()
  for(const select of document.querySelectorAll('details[open] select[data-refresh-at]')){
    const panel=select.closest('details')
    if(!panel.open||panel.inert)continue
    const deadline=Number(select.dataset.refreshAt)
    if(deadline>now)schedulePicker(deadline)
    else if(panel===$('book'))reopenInvitation()
    else timeEditors.get(panel.closest('article'))?.refreshTimes()
  }
}
function fillTimes(select,ignoreId,weekOf,shared=null){
  const hour=3600000, now=Date.now()
  const [start,end]=weekOf?weekBounds(weekOf):[now,now+14*24*hour+60000]
  const first=Math.ceil(Math.max(now+60000,start)/hour)*hour
  // Hourly starts require at least one minute of lead time.
  const cutoff=first-60000+1
  select.dataset.refreshAt=String(cutoff)
  schedulePicker(cutoff)
  const preferred=document.createElement('optgroup'), other=document.createElement('optgroup')
  const both=document.createElement('optgroup')
  both.label='Shared available hours'
  preferred.label=shared?'Your saved hours only':'Your saved hours'
  other.label='Other times'
  const reserved=new Set(records.flatMap(r=>r.id===ignoreId?[]:reservedTimes(r.data(),Date.now(),uid)))
  for(let i=0;i<14*24;i++){
    const at=first+i*hour
    if(at>=end||at>=now+31*24*hour)break
    if(overlaps(reserved,at)||repeatedIrishHour(at))continue
    const group=shared?.has(at)?both:available(profile.hours,at)?preferred:other
    group.append(new Option(clock.format(at),String(at)))
  }
  select.replaceChildren(...[both,preferred,other].filter(g=>g.childElementCount))
  return preferred.childElementCount+both.childElementCount
}
// A retained alternative is disabled in the other lists to prevent duplicates.
// Let the player move it directly into an empty required slot.
const promoteButtons=new WeakMap()
function updatePromotion(first,alternative){
  let button=promoteButtons.get(alternative)
  if(first.value||!alternative.value){
    if(button)button.hidden=true
    return
  }
  if(!button){
    button=document.createElement('button')
    button.type='button'
    alternative.closest('label').after(button)
    promoteButtons.set(alternative,button)
    button.onclick=()=>{
      if(first.value||!alternative.value)return
      first.value=alternative.value
      if(!first.value)return
      alternative.value=''
      first.onchange()
      first.focus()
    }
  }
  button.textContent='Use '+clock.format(Number(alternative.value))+' as first choice'
  button.hidden=false
}
function distinctTimes(fields){
  const chosen=new Set(fields.map(field=>field.value).filter(Boolean))
  for(const field of fields)for(const option of field.options)
    option.disabled=option.value!==field.value&&chosen.has(option.value)
  for(const alternative of fields.slice(1))updatePromotion(fields[0],alternative)
}
function updateInvitationTimes(){
  const extras=[$('second'),$('third')]
  distinctTimes([$('time'),...extras])
  const count=extras.filter(field=>field.value).length
  $('suggest').disabled=count===extras.length
  $('moreTimes').querySelector('summary').textContent=count?
    count+(count===1?' additional time selected':' additional times selected'):'Offer up to two other times'
}
function addQuickOption(select,at){
  select.querySelector('[data-quick]')?.remove()
  const option=new Option(clock.format(at)+' · Quick start',String(at))
  option.dataset.quick='true'
  select.prepend(option)
  select.dataset.refreshAt=String(Math.min(at,Number(select.dataset.refreshAt)))
  schedulePicker(at)
}
// Keep the shared-hours snapshot only for the current welcome invitation.
let welcomeDraft=null
function offerTimes(pair=null,welcome=null){
  welcomeDraft=welcome
  const shared=welcome?.checked?new Set(welcome.slots):null
  const select=$('time')
  const preferredCount=fillTimes(select,null,pair?.weekOf,shared)
  if(shared){
    const availableTimes=new Set(Array.from(select.options,o=>Number(o.value)))
    for(const at of shared)if(!availableTimes.has(at))shared.delete(at)
  }
  $('soon').hidden=!!pair
  const welcomeOnly=$('opponent').selectedOptions[0]?.dataset.welcome==='true'
  $('format').disabled=!!pair||welcomeOnly
  $('format').options[0].text=pair?'One leg · Weekly fixture':'One leg · Friendly or welcome'
  $('purposeHint').textContent=pair?'Weekly pre-season · One leg. Start before '+clock.format(pair.closes.toMillis())+' (Ireland). No league points.':'A friendly leaves any weekly pairing open.'
  if(welcomeOnly){
    $('format').options[0].text='One leg · Welcome match'
    $('purposeHint').textContent='Awaiting approval. Only an admin can invite this player for a welcome leg.'
  }
  if(pair||welcomeOnly){$('format').value='one';$('formatHint').hidden=true}
  for(const id of ['second','third']){
    $(id).replaceChildren(new Option('No extra time',''),...Array.from(select.children,g=>g.cloneNode(true)))
    $(id).onchange=()=>{
      if(welcome)select.onchange()
      else{updateInvitationTimes();$('suggestion').textContent=''}
    }
  }
  if(!pair){
    select.prepend(new Option('Choose a start time',''))
    select.value=''
  }
  $('moreTimes').open=false
  $('suggestion').textContent=''
  $('soon').onclick=()=>{
    const draft=[select,$('second'),$('third')].filter(field=>field.value&&!field.selectedOptions[0].hasAttribute('data-quick'))
    if(draft.length&&!confirm('Replace these times with a quick start?\n'+draft.map(field=>'• '+clock.format(Number(field.value))).join('\n')))return
    const at=quickStart(Date.now())
    if(records.some(r=>overlaps(reservedTimes(r.data(),Date.now(),uid),at)))
      return notice('Another match or invitation overlaps the next hour. Choose a later time.')
    addQuickOption(select,at)
    select.value=String(at)
    $('second').value=$('third').value=''
    $('moreTimes').open=false
    select.onchange()
    notice('')
  }
  $('suggest').textContent=shared?'Suggest shared hours':'Suggest from my saved hours'
  $('suggest').hidden=!!welcome&&!shared
  $('suggest').onclick=()=>{
    if(!select.value)return notice('Choose your first start time before adding alternatives.')
    const now=Date.now()
    const reserved=new Set(records.flatMap(r=>reservedTimes(r.data(),now,uid)))
    const candidates=Array.from(select.options,o=>Number(o.value))
      .filter(at=>at>now&&!overlaps(reserved,at)&&at%3600000===0&&(shared?shared.has(at):available(profile.hours,at)))
    const fields=[$('second'),$('third')]
    const existing=fields.filter(field=>field.value).map(field=>Number(field.value))
    const extras=suggestExtras(Number(select.value),candidates,existing)
    if(!extras.length){
      $('suggestion').textContent=shared?'No other shared times are available. Agree any alternatives in chat.':'No other saved hours are free. You can still pick a time below.'
      return
    }
    const empty=fields.filter(field=>!field.value)
    extras.forEach((at,i)=>empty[i].value=String(at))
    if(welcome)select.onchange()
    else updateInvitationTimes()
    $('suggestion').textContent='Review the suggested times below before sending your invitation.'
  }
  const normalHint=preferredCount
    ? 'Your saved hours appear first. Existing fixtures and invitations are excluded. Your opponent still needs to accept.'
    : 'No free slots in your saved hours over the next fortnight. Choose another time or edit your hours in the player area.'
  select.onchange=()=>{
    updateInvitationTimes()
    $('suggestion').textContent=''
    const fields=[select,$('second'),$('third')]
    for(const field of fields){
      if(welcome&&field.value&&!shared?.has(Number(field.value)))field.dataset.unmatched='true'
      else delete field.dataset.unmatched
    }
    const hint=!welcome?normalHint:!shared?'Couldn’t check both calendars. Choose a time you’ve agreed with the player.':
      !shared.size?'No shared hours in the next 14 days. Agree a time with the player before sending.':
      fields.some(field=>field.dataset.unmatched)?'Some choices fall outside shared availability. Agree these times in chat before sending.':
      !select.value?'Choose a start time. Shared available hours appear first.':
      'Welcome leg · All selected times fit both calendars when checked. The player must accept one to book.'
    $('hoursHint').textContent=select.selectedOptions[0]?.hasAttribute('data-quick')
      ? 'Send the invitation now. Your opponent must accept in My Fixtures before '+clock.format(Number(select.value))+'.'
      : hint
  }
  select.onchange()
}
let uid,profile,records=[],busy=false,timer,sessionEnded=false
function channel(record,other){
  const mine=doc(record.ref,'signals',uid)
  return {
    send:data=>setDoc(mine,{...data,created:serverTimestamp()}),
    watch:(receive,fail)=>onSnapshot(doc(record.ref,'signals',other),{includeMetadataChanges:true},s=>{
      if(s.metadata.fromCache)return
      const data=s.data()
      // Old connection details cannot start a call. Keep the session ID so
      // a returning guest can request a fresh offer from the active host.
      if(data&&Date.now()-data.created.toMillis()>=180000){
        receive({stale:true,session:data.session})
      }else receive(data)
    },fail),
    clear:token=>runTransaction(db,async tx=>{
      if((await tx.get(mine)).data()?.token===token)tx.delete(mine)
    })
  }
}
function node(parent,tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
async function act(task){
  if(busy)return
  if(syncWarning||!navigator.onLine){
    notice(syncWarning||'Offline. Reconnect and check the score before trying again.')
    return
  }
  busy=true
  notice('Saving…')
  try{await task();notice('')}
  catch(e){notice(syncWarning||(e.code?'Could not save. Check your connection, match time and turn, then refresh.':e.message))}
  finally{busy=false}
}
function button(parent,label,fn,primary=false){
  const b=node(parent,'button',label)
  if(primary)b.className='primary'
  b.onclick=()=>act(fn)
  return b
}
let clashReturn
function updateClashReturn(){
  if(!clashReturn)return
  const {source,target,back,at}=clashReturn
  const card=fixtureCard(target),origin=fixtureCard(source)
  if(!card||!origin){
    back.remove()
    clashReturn=null
    return
  }
  const link=Array.from(origin.querySelectorAll('[data-clash]')).find(el=>
    el.dataset.clash===target&&el.dataset.proposed===String(at))
  back.textContent='Back to '+origin.querySelector('h3').textContent+(link?' · '+clock.format(at):'')
  back.onclick=()=>{
    back.remove()
    clashReturn=null
    // A live change may have freed this time. Return to the updated fixture instead.
    if(!link)return focusFixture(source)
    link.focus({preventScroll:true})
    link.scrollIntoView({block:'center'})
  }
  if(back.parentElement!==card)card.prepend(back)
}
function showClashes(parent,at,conflicts){
  for(const {id,opponent,kind,start} of conflicts){
    const jump=node(parent,'button','View '+kind+' with '+opponent+' · '+clock.format(start))
    jump.type='button'
    jump.setAttribute('aria-label',jump.textContent+' · Clashes with '+clock.format(at))
    jump.dataset.clash=id
    jump.dataset.proposed=String(at)
    jump.onclick=()=>{
      const origin=jump.closest('article[data-fixture]')
      if(!fixtureCard(id))return notice('Refresh My Fixtures to check this booking.')
      clashReturn?.back.remove()
      const source=origin.dataset.fixture
      const back=document.createElement('button')
      back.type='button'
      clashReturn={source,target:id,at,back}
      updateClashReturn()
      focusFixture(id)
    }
  }
}
function movePanel(card,record,m,change,now,confirmFixture,clashes,draft){
  const others=()=>records.filter(r=>r.id!==record.id).map(r=>r.data())
  const save=(action,values=[])=>change(rearrange(m,uid,action,values,others(),Date.now(),t=>Timestamp.fromMillis(t)))
  const mine=m.move?.by===uid
  if(m.move){
    const box=node(card,'div','')
    box.className='request'
    node(box,'strong',mine?'Your time change request':'Your opponent wants to rearrange')
    node(box,'p','Still booked for '+clock.format(m.at.toMillis())+' unless you both agree.')
    const options=moveTimes(m,now)
    if(!options.length)node(box,'p','These proposed times have passed.')
    else if(mine)node(box,'p','Your proposed times are reserved until they expire, your opponent replies or you withdraw the request.')
    for(const at of options){
      if(mine)node(box,'p',clock.format(at))
      else if(clashes.get(at)?.length){
        node(box,'p',clock.format(at)+' · Clashes with another fixture')
        showClashes(box,at,clashes.get(at))
      }
      else{
        const fits=available(profile.hours,at)&&available(profile.hours,at+3599999)
        const label=clock.format(at)
        const hint=fits?'Fits your saved hours':'Outside your saved hours'
        node(box,'p',label+' · '+hint)
        button(box,'Accept '+label,()=>{
          if(confirmFixture('Move this booking to '+label+' (Irish time)?\n'+hint+'. Both players will lose the original slot.'))
            return save('accept',[at])
        },fits)
      }
    }
    button(box,mine?'Withdraw request':'Keep original time',()=>{
      const question=mine?'Withdraw your proposed times?':'Decline the proposed times?'
      if(confirmFixture(question+' The original booking will stay in place.'))return save('dismiss')
    })
  }
  const panel=node(card,'details','')
  node(panel,'summary',m.move?(mine?'Edit proposed times':'Suggest other times'):'Rearrange match')
  node(panel,'p','Choose up to three times in Ireland. This replaces any earlier request. Your booking stays in place until the other player accepts.')
  const form=node(panel,'form','')
  const choices=timeChoices(panel,form,record,m,draft,mine?m.move.options:[])
  node(form,'button','Send request').className='primary'
  form.onsubmit=e=>{
    e.preventDefault()
    const values=choices()
    act(()=>{
      const patch=rearrange(m,uid,'propose',values,others(),Date.now(),t=>Timestamp.fromMillis(t))
      const question=m.move?'Replace the current request with these times?':'Request a new start time?'
      const lines=values.map(at=>'• '+clock.format(at)).join('\n')
      if(confirmFixture(question+'\n'+lines+'\n\nThe original booking stays in place until your opponent accepts.'))
        return change(patch)
    })
  }
}
// A clash can change while the player is editing a different fixture.
const timeEditors=new WeakMap()
function timeChoices(panel,form,record,m,restored,selected=[]){
  node(panel,'p','Your saved hours appear first. Scroll to Other times for more options.')
  if(m.move&&m.move.by!==uid&&moveTimes(m,Date.now()).length)
    node(panel,'p','To use a time your opponent suggested, choose Accept above. Only new times are listed here.')
  const fields=['New time','Second choice','Third choice'].map(label=>node(node(form,'label',label),'select',''))
  fields[0].required=true
  const updateOptions=()=>distinctTimes(fields)
  for(const field of fields)field.onchange=()=>{
    warning.textContent=''
    updateOptions()
  }
  const controls=()=>[panel.querySelector('summary'),...fields,form.querySelector('button.primary')]
  let initial=restored?.values??selected.map(t=>String(t.toMillis()))
  const snapshot=()=>({
    key:bookingKey(m),status:m.status,open:panel.open,
    values:initial??fields.map(field=>field.value),
    focus:controls().indexOf(document.activeElement)
  })
  if(restored?.open)panel.open=true
  const empty=node(form,'p',m.weeklyId?'No other free start times remain in this week. Contact the league admin for help.':'No other times are available in the next fortnight.')
  const warning=node(form,'small','')
  warning.setAttribute('role','status')
  function refreshTimes(){
    if(!panel.open)return
    const draft=initial??fields.map(field=>field.value)
    const focus=initial?restored?.focus:-1
    initial=null
    fillTimes(fields[0],record.id,m.weekOf)
    const excluded=times(m)
    if(m.move&&m.move.by!==uid)excluded.push(...moveTimes(m,Date.now()))
    for(const o of Array.from(fields[0].options))if(excluded.includes(Number(o.value)))o.remove()
    empty.hidden=fields[0].options.length>0
    form.querySelector('button.primary').disabled=!empty.hidden
    for(const field of fields.slice(1))field.replaceChildren(new Option('Optional',''),...Array.from(fields[0].children,g=>g.cloneNode(true)))
    fields[0].prepend(new Option('Choose a time',''))
    fields.forEach((field,i)=>{
      field.value=draft[i]||''
      if(field.selectedIndex<0)field.value=''
    })
    warning.textContent=draft.some((value,i)=>value&&value!==fields[i]?.value)?
      'A previous choice is no longer available. Check your remaining times before sending.':''
    updateOptions()
    if(focus>=0&&document.activeElement===document.body)
      controls()[focus].focus({preventScroll:true})
  }
  panel.ontoggle=refreshTimes
  timeEditors.set(panel.closest('article'),{snapshot,refreshTimes})
  return ()=>fields.map(f=>f.value).filter(Boolean).map(Number)
}
function counterOffer(card,record,match,review,draft){
  const panel=node(card,'details','')
  node(panel,'summary','Suggest a different time')
  const form=node(panel,'form','')
  node(form,'p','Offer up to three new times in Ireland. This replaces the invitation in My Fixtures. No email is sent. Your opponent must accept one time and you will throw first.')
  const choices=timeChoices(panel,form,record,match,draft)
  node(form,'button','Send new times').className='primary'
  form.onsubmit=e=>{
    e.preventDefault()
    const values=choices()
    const opponent=Array.from($('opponent')?.options||[]).find(o=>o.value===match.players[0])
    if(!opponent)return notice('Opponent unavailable. Refresh to check your county roster.')
    if(busy||!review('Replace the current invitation with these times?',values,
      'Your opponent must accept a time. You will throw first. No email is sent.'))return
    const replacement=match.weeklyId?record.ref:doc(fixtures)
    act(()=>runTransaction(db,async tx=>{
      const current=(await tx.get(record.ref)).data()
      if(current?.status!=='invited'||bookingKey(current)!==bookingKey(match))throw Error('This invitation has changed. Check your fixtures.')
      const others=records.filter(r=>r.id!==record.id).map(r=>r.data())
      const offer=counterTimes(current,uid,values,others,Date.now(),t=>Timestamp.fromMillis(t))
      if(!match.weeklyId)tx.update(record.ref,{status:'cancelled'})
      tx.set(replacement,{players:[uid,opponent.value],names:[profile.alias,opponent.dataset.alias],
        ...(match.weeklyId?{weeklyId:match.weeklyId,weekOf:match.weekOf}:{}),
        ...offer,status:'invited',visits:[],left:[501,501],confirmed:[]})
    }))
  }
}
let weekly=[],weekTimer,weeklyVerified=false
function hasWeeklyFixture(id){
  return records.some(r=>{
    const match=r.data()
    return match.weeklyId===id&&match.status!=='cancelled'
  })
}
function purposes(selected=''){
  const select=$('purpose')
  if(!select)return
  const previous=new Set(Array.from(select.options,o=>o.value))
  select.replaceChildren(new Option('Friendly or welcome',''))
  let newPair=false
  for(const pair of weekly){
    if($('opponent').selectedOptions[0]?.dataset.welcome)break
    if(pair.players.includes($('opponent').value)&&pair.opens&&pair.closes?.toMillis()>Date.now()&&Date.now()<=lastWeeklyOffer(pair.weekOf)){
      const linked=hasWeeklyFixture(pair.id)
      const option=new Option('Weekly · '+pair.weekOf+(linked?' · Existing fixture':''),pair.id)
      option.disabled=linked
      select.add(option)
      if(!previous.has(pair.id))newPair=true
    }
  }
  select.value=selected??''
  if(needsPurpose()||selected===null||(!selected&&newPair)){
    const available=Array.from(select.options).some(o=>o.value&&!o.disabled)
    const linked=Array.from(select.options).some(o=>o.value&&o.disabled)
    const prompt=new Option('Choose a match type','')
    prompt.disabled=true
    select.prepend(prompt)
    select.selectedIndex=0
    $('purposeHint').textContent=linked?
      'Review the existing weekly fixture in My Fixtures.'+(available?' Select another week or a separate friendly.':' Choose Friendly or welcome only for a separate game.'):
      available?'Select the week to play your fixture, or choose a separate friendly.':
      'This weekly pairing is no longer available. Choose a match type again.'
  }
  $('invite').classList.toggle('choosing',needsPurpose())
}
function needsPurpose(){
  const option=$('purpose').selectedOptions[0]
  return !option||option.disabled
}
function choosePurpose(){
  if(needsPurpose())return
  $('invite').classList.remove('choosing')
  const pair=weekly.find(p=>p.id===$('purpose').value)
  offerTimes(pair)
  if(!pair)return
  const allowed=new Set(Array.from($('time').options,o=>Number(o.value)))
  const [first,second,third]=weeklySlots(pair,profile.hours,records.map(r=>r.data()),Date.now(),uid).filter(t=>allowed.has(t))
  for(const [id,at] of [['time',first],['second',second],['third',third]])$(id).value=at?String(at):''
  updateInvitationTimes()
  $('moreTimes').open=!!second
  $('hoursHint').textContent=first?'These times matched both players when paired. Check them before sending.':'Choose an available time in this week. If none remain, play a separate friendly.'
}
function reopenInvitation(){
  if(needsPurpose())return
  const fields=[$('time'),$('second'),$('third')]
  const draft=fields.map(field=>field.value)
  if(!fields[0].options.length)return choosePurpose()
  const quick=fields[0].selectedOptions[0]?.hasAttribute('data-quick')
  const expanded=$('moreTimes').open
  const pair=weekly.find(p=>p.id===$('purpose').value)
  const welcome=!pair&&welcomeDraft?.target===$('opponent').value?welcomeDraft:null
  offerTimes(pair,welcome)
  // A quick start keeps its original instant. Never move it forward on reopen.
  const now=Date.now(), at=Number(draft[0])
  if(quick&&!pair&&!invitationTimeIssue([at],records.map(r=>r.data()),uid,now)){
    addQuickOption(fields[0],at)
  }
  if(pair)fields[0].prepend(new Option('Choose a start time',''))
  fields.forEach((field,i)=>{
    field.value=draft[i]
    if(field.selectedIndex<0)field.value=''
  })
  $('moreTimes').open=expanded
  fields[0].onchange()
  if(fields.some((field,i)=>field.value!==draft[i])){
    $('moreTimes').open=true
    const guidance=welcome?' '+$('hoursHint').textContent:''
    $('hoursHint').textContent='A selected time is no longer available and was removed. Review the remaining choices before sending.'+guidance
  }
}
function focusChat(card){
  if(new URLSearchParams(location.search).get('chat')!=='1')return false
  const panel=card.querySelector('.private-chat')
  if(!panel)return false
  panel.open=true
  panel.dispatchEvent(new Event('open-unread'))
  panel.querySelector('summary').focus({preventScroll:true})
  panel.scrollIntoView({block:'start'})
  return true
}
function fixtureCard(id){
  return Array.from(document.querySelectorAll('article[data-fixture]')).find(el=>el.dataset.fixture===id)
}
function focusFixture(id,chat=false){
  const target=fixtureCard(id)
  if(!target)return false
  if(target.parentElement===$('history'))$('history').closest('details').open=true
  if(chat&&focusChat(target))return true
  target.tabIndex=-1
  target.focus({preventScroll:true})
  target.scrollIntoView({block:'start'})
  return true
}
function showWeek(){
  const box=$('weekly')
  const old=new Map(Array.from(box.children,el=>[el.dataset.pair,el]))
  for(const el of [...box.childNodes])if(el.nodeType===3)el.remove()
  let index=0
  clearTimeout(weekTimer)
  const now=Date.now()
  const purpose=$('purpose')
  if(purpose&&Array.from(purpose.options).some(o=>o.value&&
    (o.disabled!==hasWeeklyFixture(o.value)||weekly.some(p=>p.id===o.value&&now>lastWeeklyOffer(p.weekOf)))))
    purposes(needsPurpose()?null:purpose.value)
  let deadline=Infinity
  for(const pair of weekly){
    const end=weekBounds(pair.weekOf)[1]
    if(now>=end)continue
    deadline=Math.min(deadline,end)
    const side=1-pair.players.indexOf(uid),other=pair.players[side]
    if(!Array.from($('opponent')?.options||[]).some(o=>o.value===other))continue
    const booked=weeklyBooked(pair,uid,records.map(r=>r.data()),now)
    const linked=records.find(r=>r.data().weeklyId===pair.id)
    const existing=linked?.data()
    const action=weeklyAction(existing,uid,now)
    const offers=weeklyOffers(existing,uid,now)
    if(offers.length)deadline=Math.min(deadline,offers[0])
    const slots=booked?[]:weeklySlots(pair,profile.hours,records.map(r=>r.data()),now,uid)
    // Retire each advertised option as soon as the booking form drops it.
    for(const at of slots)deadline=Math.min(deadline,at-60000+1)
    const cutoff=lastWeeklyOffer(pair.weekOf)
    if(now<=cutoff)deadline=Math.min(deadline,cutoff+1)
    const version=JSON.stringify([pair,slots,action,offers,linked?.id,existing?.at?.toMillis(),now>cutoff])
    const previous=old.get(pair.id)
    old.delete(pair.id)
    if(previous?.dataset.version===version){
      if(box.children[index]!==previous)box.insertBefore(previous,box.children[index]||null)
      index++
      continue
    }
    previous?.remove()
    const card=document.createElement('article')
    card.dataset.pair=pair.id
    card.dataset.version=version
    box.insertBefore(card,box.children[index++]||null)
    node(card,'h3',(pair.group?pair.group+' · ':'')+'Week of '+pair.weekOf+' · '+pair.names[side])
    if(pair.closes&&existing?.confirmed?.length!==2)
      mountChat(card,db,auth,'weekly',pair.id,'Weekly chat with '+pair.names[side],pair.names[side],
        pair.closes.toMillis(),'Week of '+pair.weekOf)
    if(action){
      if(existing.status==='accepted')node(card,'p','Agreed start · '+clock.format(existing.at.toMillis())+' · Ireland')
      if(offers.length){
        const change=existing.status==='accepted'
        node(card,'p',(change?'Proposed change':'Offered times')+' · '+offers.map(t=>clock.format(t)).join(' or ')+
          (change?' · Ireland. The agreed start stands until both players accept a change.':' · Ireland. No time agreed yet.'))
      }
      const jump=node(card,'button',action)
      jump.type='button'
      jump.onclick=()=>{
        if(!focusFixture(linked.id))notice('Refresh My Fixtures to see the latest booking.')
      }
      continue
    }
    if(!pair.opens||!pair.closes){node(card,'p','This older pairing has no verified dates. Contact the league admin.');continue}
    if(now>cutoff){node(card,'p','No new start times remain this week. No automatic forfeit applies. Contact the league admin if you need help.');continue}
    node(card,'p',slots.length?'Suggested when paired · '+slots.map(at=>clock.format(at)).join(' or ')+' · Ireland. Both players still need to agree.':'Arrange a time together using a match invitation.')
    const open=node(card,'button','Review invitation')
    open.onclick=()=>{
      const book=$('book')
      if(!book.open)book.dataset.prefilled='true'
      book.open=true
      $('opponent').value=other
      purposes(pair.id)
      choosePurpose()
      notice('')
      $('time').focus()
    }
  }
  for(const card of old.values())card.remove()
  if(Number.isFinite(deadline))weekTimer=setTimeout(render,Math.min(2147483647,deadline-now+50))
}
function draftWelcome(welcome){
  const {target,slots}=welcome
  const current=records.find(r=>{
    const m=r.data(),now=Date.now()
    return !m.weeklyId&&m.players.includes(target)&&times(m,now).some(at=>at+3600000>now)
  })
  const card=current&&Array.from($('active').children).find(c=>c.dataset.fixture===current.id)
  if(card){
    card.prepend(document.createTextNode('You already have a match or invitation with this player. Review it here.'))
    card.scrollIntoView()
    return
  }
  const book=$('book')
  book.dataset.prefilled='true'
  book.open=true
  $('opponent').value=target
  purposes()
  offerTimes(null,welcome)
  $('format').value='one'
  $('format').onchange()
  const allowed=new Set(Array.from($('time').options,o=>Number(o.value)))
  const choices=slots.filter(at=>allowed.has(at))
  const first=choices[0]
  const [second,third]=first?suggestExtras(first,choices):[]
  $('time').value=first?String(first):''
  $('second').value=second?String(second):''
  $('third').value=third?String(third):''
  $('moreTimes').open=!!second
  $('time').onchange()
  book.scrollIntoView()
}
function cameraShortcut(card,heading,live){
  const target=card.querySelector(live?'.room':'.phone-camera')
  if(!target)return
  const shortcut=node(card,'button',live?'Go to camera controls':'Show phone camera code')
  shortcut.type='button'
  heading.after(shortcut)
  shortcut.onclick=()=>{
    if(!live)target.open=true
    const title=target.querySelector(live?'h4':'summary')
    if(live)title.tabIndex=-1
    title.focus({preventScroll:true})
    target.scrollIntoView({block:'start'})
  }
}
function phoneCamera(room,id,previous,description){
  if(!room||room.querySelector('.phone-camera')||!fixtureFromHash('#fixture='+id))return
  // Keep the same code visible during scoring updates, never across legs.
  const open=previous?.querySelector('.phone-camera[open]')
  if(open&&previous.dataset.fixture===id){
    const label=open.querySelector('[data-camera-booking]')
    if(label.textContent!==description)label.textContent=description
    room.append(open)
    return
  }
  const panel=node(room,'details','')
  panel.className='phone-camera'
  node(panel,'summary','Use your phone as the board camera')
  const booking=node(panel,'p',description)
  booking.dataset.cameraBooking=''
  booking.setAttribute('role','status')
  node(panel,'p','Scan this code with your phone and sign in with the same OcheCrew account. You can open the fixture early. At the agreed start, choose Join with camera on your phone and use this screen for scoring.')
  node(panel,'p','The call and opponent video stay on your phone. Join on one device only. To show the board, choose Switch camera (live) on your phone if needed. Keep the phone screen awake.')
  const hint=node(panel,'small','')
  hint.setAttribute('role','status')
  const copy=node(panel,'button','Copy match link for my phone')
  copy.type='button'
  const status=node(panel,'small','')
  status.setAttribute('role','status')
  copy.onclick=async()=>{
    const url=fixtureUrl(id)
    try{
      await navigator.clipboard.writeText(url)
      status.textContent='Link copied. Open it on your phone and sign in with the same account.'
    }catch{
      status.textContent='Copy this link to your phone manually.'
      const field=node(status,'input','')
      field.readOnly=true
      field.value=url
      field.setAttribute('aria-label','Match link for your phone')
      field.select()
    }
  }
  panel.ontoggle=async()=>{
    if(!panel.open||panel.querySelector('canvas'))return
    hint.textContent='Preparing your match code…'
    try{
      const {drawPhoneCode}=await import('./phone-camera.mjs')
      if(!panel.isConnected||!panel.open||panel.querySelector('canvas'))return
      const canvas=document.createElement('canvas')
      canvas.setAttribute('role','img')
      canvas.setAttribute('aria-label','QR code to open this fixture on your phone')
      drawPhoneCode(canvas,id)
      hint.before(canvas)
      hint.textContent='Can’t scan? Copy the link to your own device.'
    }catch{
      hint.textContent='Code unavailable. You can still copy the link.'
    }
  }
}
let reminderTimer
function updateCalendar(now){
  clearTimeout(reminderTimer)
  let nextAlert=Infinity
  const reminder=$('reminder').value
  const calendar=upcomingCalendar(records,now,reminder)
  $('calendarGroup').hidden=!calendar.count
  const all=$('calendarAll')
  all.hidden=calendar.count<2
  const url=content=>'data:text/calendar;charset=utf-8,'+encodeURIComponent(content)
  if(calendar.count>=2){
    all.textContent='Save all '+calendar.count+' upcoming bookings (.ics)'
    all.href=url(calendar.content)
  }else all.removeAttribute('href')
  const byId=new Map(records.map(r=>[r.id,r]))
  let covered=0,shorter=false
  for(const link of $('active').querySelectorAll('[data-calendar]')){
    const record=byId.get(link.dataset.calendar)
    const m=record?.data()
    if(!m||m.at.toMillis()<=now){link.removeAttribute('href');continue}
    const minutes=reminderMinutes(m.at.toMillis(),now,reminder)
    if(minutes.length)covered++
    else if(reminder!=='none'&&m.at.toMillis()>now+300000){
      shorter=true
      nextAlert=Math.min(nextAlert,m.at.toMillis()-300000)
    }
    const hint=link.nextElementSibling
    if(hint?.hasAttribute('data-alerts'))hint.textContent=minutes.length?
      (minutes.length===1?'Calendar alert for ':'Calendar alerts for ')+minutes.map(n=>clock.format(m.at.toMillis()-n*60000)).join(' and ')+' (Ireland).':
      reminder==='none'?'No reminders selected.':'The selected reminder times have passed. You can still save this booking.'
    if(minutes.length)nextAlert=Math.min(nextAlert,m.at.toMillis()-minutes[0]*60000)
    link.href=url(fixtureCalendar(record.id,m.at.toMillis(),now,m.prior?.length||0,reminder))
  }
  const coverage=$('alertCoverage')
  if(coverage)coverage.textContent=!calendar.count||reminder==='none'?'':
    'Bookings with at least one alert · '+covered+' of '+calendar.count+'.'+
    (shorter?' Choose 5 minutes to include more bookings in your reminders.':'')
  if(Number.isFinite(nextAlert))reminderTimer=setTimeout(()=>updateCalendar(Date.now()),Math.min(2147483647,nextAlert-now+50))
}
$('reminder').onchange=()=>updateCalendar(Date.now())
// A player may leave the page open past an alert or kick-off time.
document.addEventListener('click',event=>{
  const link=event.target.closest('a[data-calendar],a#calendarAll')
  if(!link)return
  updateCalendar(Date.now())
  if(!link.hasAttribute('href')){
    event.preventDefault()
    render()
  }
})
function openVisitLogs(...sections){
  const ids=new Set()
  for(const section of sections){
    for(const log of section.querySelectorAll('details[data-visits][open]')){
      const id=log.closest('[data-fixture]')?.dataset.fixture
      if(id)ids.add(id)
    }
  }
  return ids
}
function showVisits(card,m,name,open){
  const last=m.visits.length-1
  node(card,'p','Last visit · '+name(last%2)+' · '+m.visits[last])
  const log=node(card,'details','')
  log.dataset.visits=''
  node(log,'summary','Visit history · '+m.visits.length)
  const list=node(log,'ol','')
  const remaining=[501,501]
  const checked=[]
  const invalid=replayLeg(m,checked).error
  log.open=open
  m.visits.forEach((points,i)=>{
    const side=i%2
    remaining[side]-=points
    const balance=remaining[side]===0?'Checkout':remaining[side]+' left'
    const issue=invalid&&i===checked.length
    const detail=issue?'Check this visit':invalid&&i>checked.length?'Balance unverified':balance
    const row=node(list,'li',name(side)+' · '+points+' · '+detail)
    if(issue)row.style.color='#ffcca7'
  })
}
function needsResultReview(card,m,name){
  if(m.status!=='accepted'||!invalidConfirmations(m))return false
  const reason=replayLeg(m).error||'The confirmations don’t match a completed leg signed by its players'
  node(card,'p',reason+'. Scoring paused. Use Report a problem to request a review. This leg is excluded from statistics.').setAttribute('role','alert')
  if(m.visits.length)showVisits(card,m,name,true)
  return true
}
let lastReservations
function render(){
  if(sessionEnded)return
  clearTimeout(timer)
  // Keep the focused score field mounted across unrelated Firestore updates.
  showWeek()
  const active=$('active')
  const expandedLogs=openVisitLogs(active,$('history'))
  const existing=new Map(Array.from(active.children,card=>[card.dataset.fixture,card]))
  const liveIds=new Set(records.filter(r=>r.data().confirmed?.length!==2&&r.data().status!=='cancelled').map(r=>r.id))
  for(const [id,card] of existing)if(!liveIds.has(id))card.remove()
  let position=0
  const now=Date.now()
  // Pickers exclude incoming offers too, even though those don't block acceptance.
  // Include fixture IDs because a rearrangement ignores its own reservations.
  const slots=new Map(records.map(r=>[r.id,reservedTimes(r.data(),now,uid)]))
  const signature=JSON.stringify([...slots].filter(([,starts])=>starts.length))
  const availabilityChanged=lastReservations!==undefined&&signature!==lastReservations
  lastReservations=signature
  const book=$('book')
  if(availabilityChanged&&book?.open&&!book.inert)reopenInvitation()
  const reservations=records.flatMap(r=>{
    const m=r.data()
    if(!blocksAcceptance(m,uid))return []
    const opponent=m.names[1-m.players.indexOf(uid)]
    return slots.get(r.id).map(start=>({
      id:r.id,opponent,start,
      kind:m.status==='invited'?'invitation':start===m.at.toMillis()?'booking':'time change request'
    }))
  })
  const booked=new Set(reservations.map(slot=>slot.start))
  $('history').replaceChildren()
  const series=seriesTable(records)
  updateRoom(records,series,now,$('continuing'))
  $('series').replaceChildren()
  let next=Infinity
  for(const record of records){
    const m=record.data(), me=m.players.indexOf(uid), at=m.at.toMillis()
    const over=m.confirmed?.length===2, cancelled=m.status==='cancelled'
    const expired=missedStart(m,now)
    const unanswered=closedOffer(m,now)
    const finished=over||cancelled||expired||unanswered
    const previous=existing.get(record.id)
    const reviewAt=reviewAfter(m)
    const protectedVisit=protectsOpeningVisit(m,now)
    if(!finished&&m.weeklyId&&(reviewAt!==null||m.status==='invited'||m.visits.length===1)){
      const deadline=weekBounds(m.weekOf)[1]
      if(deadline>now)next=Math.min(next,deadline)
    }
    if(reviewAt!==null&&reviewAt>now)next=Math.min(next,reviewAt)
    const choices=m.status==='invited'?rankTimes(m,profile.hours,booked,now):null
    if(choices)for(const choice of choices)next=Math.min(next,choice.at)
    const offered=m.move&&!m.visits.length&&!finished?moveTimes(m,now):[]
    if(offered.length)next=Math.min(next,...offered)
    // A replacement start may overlap its own original booking.
    const blocked=choices&&me?choices.filter(c=>c.busy).map(c=>c.at):offered
    const clashes=new Map(blocked.map(start=>[start,reservations.filter(slot=>
      slot.id!==record.id&&overlaps([slot.start],start))]))
    const version=JSON.stringify([m.status,m.visits,m.left,m.confirmed,bookingKey(m),at<=now,now<at+4*3600000,choices,offered,[...clashes],protectedVisit])
    if(!finished && m.status==='accepted' && at>now)next=Math.min(next,at)
    if(!finished&&m.status==='accepted'&&now<at+4*3600000)next=Math.min(next,at+4*3600000)
    if(!finished && previous && previous.dataset.version===version){
      if(availabilityChanged)timeEditors.get(previous)?.refreshTimes()
      const prompt=previous.querySelector('[data-waiting]')
      if(prompt)prompt.hidden=now<reviewAt
      if(active.children[position]!==previous)active.insertBefore(previous,active.children[position]||null)
      position++
      continue
    }
    const saved=timeEditors.get(previous)?.snapshot()
    const draft=saved?.status===m.status&&saved.key===bookingKey(m)?saved:null
    previous?.remove()
    const card=document.createElement('article')
    card.dataset.fixture=record.id
    if(finished)$('history').append(card)
    else{
      card.dataset.version=version
      active.insertBefore(card,active.children[position++]||null)
    }
    const turn=m.visits.length%2, winner=m.left.indexOf(0)
    const name=i=>m.names[i]+(i===me?' (you)':'')
    const change=patch=>runTransaction(db,async tx=>{
      const snapshot=await tx.get(record.ref)
      const current=snapshot.data()
      if(!current||bookingKey(current)!==bookingKey(m)||['status','visits','left','confirmed'].some(k=>JSON.stringify(current[k])!==JSON.stringify(m[k])))
        throw Error('The match changed. Review the latest score and try again.')
      const checkedAt=Date.now()
      checkBookingUpdate(snapshot,patch,uid,records,checkedAt)
      if(missedStart(current,checkedAt))throw Error('The weekly deadline has passed. Start a separate friendly instead.')
      if(patch.visits?.length===0&&protectsOpeningVisit(current,checkedAt))
        throw Error('The weekly deadline passed. Removing the only visit would close scoring. Use Report a problem to request a review.')
      tx.update(record.ref,patch)
    })
    node(card,'h3',name(0)+' v '+name(1))
    const heading=node(card,'strong',m.weeklyId?'Weekly pre-season · '+m.weekOf+' · Start before '+clock.format(weekBounds(m.weekOf)[1]):'Friendly or welcome')
    if(!finished&&!m.weeklyId&&m.status==='accepted')
      mountChat(card,db,auth,'fixture',record.id,'Match chat with '+name(1-me),name(1-me),
        undefined,'Friendly or welcome · '+clock.format(at)+' (Irish time)')
    if(reviewAt!==null){
      const panel=node(card,'div','')
      panel.dataset.waiting='true'
      panel.className='request'
      panel.hidden=!expired&&now<reviewAt
      if(expired){
        node(panel,'strong','Weekly deadline passed · No score recorded')
        node(panel,'p','No automatic forfeit applies. Ask an admin to review this booking or send a separate friendly invitation to play now.')
      }else{
        node(panel,'strong','Still waiting for your opponent?')
        node(panel,'p','At least 15 minutes have passed without a recorded visit. You can wait, check another time in the same week or ask an admin to review the booking. No automatic forfeit applies.')
      }
      const draft=['Weekly fixture '+record.id,'Booked for '+clock.format(at)+' (Ireland)','My player name:','When I joined and how long I waited:','Any connection issues or attempts to rearrange:'].join('\n')
      node(panel,'a','Request a review by email ↗').href='mailto:info@ochecrew.com?subject=Weekly%20fixture%20review&body='+encodeURIComponent(draft)
      node(panel,'p','Complete the draft and press Send in your email app. This leaves the booking unchanged.')
    }
    const report=node(card,'details','')
    node(report,'summary','Report a problem')
    node(report,'p','Leave the call if you feel unsafe. Leave disputed scores unconfirmed. Describe what happened without sharing recordings or passwords.')
    node(report,'a','Open email report to info@ochecrew.com ↗').href='mailto:info@ochecrew.com?subject=OcheCrew%20match%20report&body='+encodeURIComponent('Fixture '+record.id+' · '+clock.format(at)+'\nWhat happened?\n')
    node(report,'p','Reference '+record.id+' · Review the email and press Send to submit.')
    if(needsResultReview(card,m,name)){
      node(card,'p','Booked · '+clock.format(at)+' · Ireland')
      continue
    }
    if(expired||unanswered){
      if(unanswered){
        node(card,'strong','Invitation closed · No time agreed')
        node(card,'p','The week ended without an accepted booking. No forfeit applies. You can still invite this player to a friendly.')
        for(const time of times(m))node(card,'p','Offered · '+clock.format(time)+' · Ireland')
      }else node(card,'p','Booked · '+clock.format(at)+' · Ireland')
      continue
    }
    const round=series.get(record.id)
    // Players can have a weekly match and a separate friendly with the same opponent.
    const kind=m.weeklyId?'Weekly pre-season · Week of '+m.weekOf:
      round?'Friendly · Best of '+round.bestOf+' · Leg '+round.number:'Friendly or welcome leg'
    const opponent='Against '+name(1-me)+' · '+clock.format(at)+' (Irish time)'
    const confirmFixture=question=>confirm(kind+'\n'+opponent+'\n\n'+question)
    const cameraBooking=kind+' · '+opponent
    if(round){
      const line='Best of '+round.bestOf+' · Leg '+round.number+' · '+round.names[0]+' '+round.score+' '+round.names[1]
      node(card,'p',line+(round.champion?' · '+round.champion+' won the match':''))
      if(round.next&&canInvite){
        const panel=node($('series'),'article','')
        node(panel,'h3',line)
        if(!me)node(panel,'p','Waiting for '+name(1)+' to invite you to the next leg.')
        else{
          node(panel,'p','You throw first next. If the call ended, rejoin at the start time.')
          button(panel,'Invite for leg '+(round.number+1)+' in 90 seconds',async()=>{
            const start=Date.now()+90000
            if(records.some(r=>overlaps(reservedTimes(r.data(),Date.now(),uid),start)))throw Error('Another booking overlaps. Try again later.')
            const other=Array.from($('opponent')?.options||[]).find(o=>o.value===m.players[0])
            if(!other)throw Error('Check that you still share a county or the all-island pool.')
            await setDoc(doc(fixtures,round.next),{players:[uid,other.value],names:[profile.alias,other.dataset.alias],
              at:Timestamp.fromMillis(start),alternatives:[],status:'invited',visits:[],left:[501,501],confirmed:[]})
          },true)
        }
      }
    }
    if(!choices)node(card,'p',clock.format(at)+' · Ireland')
    if(m.prior?.length){
      const history=node(card,'details','')
      node(history,'summary','Previous bookings ('+m.prior.length+')')
      for(const t of m.prior)node(history,'p',clock.format(t.toMillis()))
      node(history,'p','If you saved an earlier time to your calendar, remove it and save the latest booking.')
    }
    if(cancelled){node(card,'p','Cancelled');continue}
    if(m.status==='invited'){
      // The selected alternative may differ from the original fixture time.
      const review=(question,starts,detail)=>{
        const lines=starts.map(start=>'• '+clock.format(start)).join('\n')
        return confirm(kind+'\nAgainst '+name(1-me)+' · Irish time\n\n'+question+'\n'+lines+'\n\n'+detail)
      }
      if(canInvite&&!choices.length&&round?.retry){
        node(card,'p',me?'This invitation expired. '+name(0)+' can resend it and keep the series score.':'This invitation expired. Send another to keep the series score.')
        if(!me)button(card,'Retry leg '+round.number+' in 90 seconds',async()=>{
          const start=Date.now()+90000
          if(records.some(r=>overlaps(reservedTimes(r.data(),Date.now(),uid),start)))throw Error('Another booking overlaps. Try again later.')
          const other=Array.from($('opponent')?.options||[]).find(o=>o.value===m.players[1])
          if(!other)throw Error('Check that you still share a county or the all-island pool.')
          await runTransaction(db,async tx=>{
            const current=(await tx.get(record.ref)).data()
            if(current?.status!=='invited'||times(current,Date.now()).length)throw Error('Invitation changed. Check your fixtures.')
            tx.update(record.ref,{status:'cancelled'})
            tx.set(doc(fixtures,round.retry),{players:[uid,other.value],names:[profile.alias,other.dataset.alias],
              at:Timestamp.fromMillis(start),alternatives:[],status:'invited',visits:[],left:[501,501],confirmed:[]})
          })
        },true)
      }else if(!choices.length&&noWeeklySlotsLeft(m,now)){
        node(card,'p','The offered times have passed and no new start times remain this week. No automatic forfeit applies.')
      }else node(card,'p',!choices.length?(me?'All offered times have passed. Contact the sender or decline the invitation.':'All offered times have passed. Withdraw this invitation before proposing a new time.'):
        me?'Choose a start time · Ireland':'Waiting for your opponent to choose a time · Ireland')
      for(const choice of choices){
        const label=clock.format(choice.at)
        const line=node(card,'p',label)
        if(!me)continue
        if(choice.busy){
          line.append(' · Reserved by another match, invitation or time change')
          showClashes(card,choice.at,clashes.get(choice.at))
          continue
        }
        line.append(choice.fits?' · Fits your saved hours':' · Outside your saved hours')
        button(card,'Accept '+label,()=>{
          const detail=(choice.fits?'Fits your saved hours.':'Outside your saved hours.')+
            (choices.length>1?' The other offered times will be released.':'')
          if(!review('Book this start time?',[choice.at],detail))return
          if(choice.at<=Date.now())throw Error('This time has passed. Choose another time.')
          return change({status:'accepted',at:Timestamp.fromMillis(choice.at)})
        },choice.fits)
      }
      if(me&&awaitingApproval&&!round&&!m.weeklyId){
        node(card,'a','Ask the admin for another time').href='player.html#welcomeChat'
        node(card,'p','This opens welcome chat. Your invitation stays unchanged.')
      }
      if(me&&!round&&canInvite)counterOffer(card,record,m,review,draft)
      if(round)node(card,'p','Declining or cancelling ends this series. Send a new invitation to start over.')
      button(card,me?'Decline':'Withdraw invitation',()=>{
        const starts=choices.length?choices.map(choice=>choice.at):[at]
        const detail=round?'This ends the series.':'This closes the invitation for both players.'
        if(review(me?'Decline this invitation?':'Withdraw this invitation?',starts,detail))
          return change({status:'cancelled'})
      })
      continue
    }
    if(!m.visits.length&&!finished)movePanel(card,record,m,change,now,confirmFixture,clashes,draft)
    if(at>now){
      node(card,'p','Scheduled · Scoring opens at the start time.')
      if(m.status==='accepted'&&!finished&&!over)phoneCamera(card,record.id,previous,cameraBooking)
      cameraShortcut(card,heading,false)
      if(/^[a-zA-Z0-9_-]{1,48}$/.test(record.id)){
        const link=node(card,'a',m.prior?.length?'Save rearranged time (.ics)':'Save to calendar (.ics)')
        link.download='ochecrew-match.ics'
        link.dataset.calendar=record.id
        node(card,'small','').setAttribute('data-alerts','')
        node(card,'small',m.prior?.length?
          'If you saved the previous booking for '+clock.format(m.prior.at(-1).toMillis())+', remove it from your calendar before saving this time.':
          'Includes a link to this match. Remove the calendar entry if the match is cancelled.')
      }
    }else{
      const scores=node(card,'div','')
      scores.className='scores'
      m.left.forEach((value,i)=>{
        const side=node(scores,'div',name(i))
        node(side,'strong',String(value))
        const stats=visitStats(m.visits,i)
        node(side,'small',stats.count+' '+(stats.count===1?'visit':'visits')+' · '+stats.average+' per visit')
        if(stats.count)node(side,'small','Best '+stats.high+' · 180s '+stats.maximums)
      })
      if(!over&&now<at+4*3600000){
        next=Math.min(next,at+4*3600000)
        attachRoom(card,record.id,me===0,channel(record,m.players[1-me]),!!round)
        phoneCamera(card.querySelector('.room'),record.id,previous,cameraBooking)
        cameraShortcut(card,heading,true)
      }
      const review=replayLeg(m)
      if(protectedVisit)node(card,'p','The weekly deadline has passed. Your opening visit keeps this match open. If it’s wrong, pause play and use Report a problem.')
      if(review.error){
        const remedy=over||protectedVisit||!m.visits.length?'Use Report a problem.':
          turn===me?'Ask your opponent to check their last visit or use Report a problem.':
          'Check Visit history. Undo your last visit if needed or use Report a problem.'
        node(card,'p',review.error+'. Scoring paused. '+remedy+' This leg is excluded from statistics.').setAttribute('role','alert')
      }else if(winner>=0){
        const result=node(card,'div','')
        result.className='request'
        const outcome=name(winner)+' won the leg · '+m.visits.at(-1)+' checkout · '+name(1-winner)+' had '+m.left[1-winner]+' left'
        node(result,'strong',outcome)
        if(over)node(result,'p','Confirmed by both players')
        else{
          const mine=m.confirmed.includes(uid)
          const theirs=m.confirmed.includes(m.players[1-me])
          node(result,'p',mine?'You confirmed. Waiting for '+name(1-me)+'.':
            theirs?name(1-me)+' confirmed. Your confirmation will lock the result.':'Both players need to confirm this score.')
          if(!mine)button(result,'Confirm result',()=>{
            if(confirmFixture(outcome+'\n\nConfirm this score? Once both players confirm, the result is locked.'))
              return change({confirmed:[...m.confirmed,uid]})
          },true)
          node(result,'p','Score wrong? Check Visit history below. The player who checked out can undo the final visit until both players confirm.')
          const dispute=node(result,'button','Report a scoring issue')
          dispute.type='button'
          dispute.onclick=()=>{
            report.open=true
            report.querySelector('summary').focus()
            report.scrollIntoView({block:'center'})
          }
        }
      }else if(turn===me){
        if(m.left[me]<=170){
          const route=checkout(m.left[me])
          node(card,'p',route?'Checkout · '+route:'No three-dart finish. Set up a double for your next turn.')
        }
        const form=node(card,'form','')
        form.dataset.visit='true'
        const input=node(node(form,'label','Your visit · 0–180'),'input','')
        input.inputMode='numeric'
        input.pattern='[0-9]{1,3}'
        input.required=true
        const submit=node(form,'button','Record visit')
        submit.className='primary'
        const preview=node(form,'output','')
        preview.style.width='100%'
        preview.setAttribute('aria-live','polite')
        function saveVisit(draft,zeroButton=false){
          const question=visitQuestion(m,draft,input.value,zeroButton)
          if(question&&!confirmFixture(question))return
          return change(draft.patch)
        }
        const bust=button(card,'Bust · 0',()=>saveVisit(previewVisit(m,'0'),true))
        function checkVisit(){
          submit.disabled=true
          input.readOnly=bust.disabled=!!syncWarning
          if(syncWarning){
            preview.textContent=input.value?'Scoring paused. Check your last visit when you reconnect.':'Scoring paused until the connection returns.'
            return
          }
          preview.textContent=''
          if(!input.value)return
          try{
            const draft=previewVisit(m,input.value)
            preview.textContent=draft.label
            submit.disabled=false
            return draft
          }catch(error){preview.textContent=error.message}
        }
        input.oninput=checkVisit
        form.addEventListener('scoreconnection',checkVisit)
        checkVisit()
        form.onsubmit=e=>{
          e.preventDefault()
          const draft=checkVisit()
          if(!draft)return
          act(()=>saveVisit(draft))
        }
      }else node(card,'p','Waiting for '+name(turn)+' to throw.')
      if(m.visits.length){
        showVisits(card,m,name,!!review.error||expandedLogs.has(record.id))
        if(!over&&!protectedVisit&&turn!==me)button(card,'Undo my last visit',()=>{
          if(m.confirmed.length&&!confirmFixture('Undo the last visit of '+m.visits.at(-1)+' and clear the existing confirmation?'))return
          return change(undo(m))
        })
      }
    }
    if(!m.visits.length)button(card,'Cancel match',()=>confirmFixture('Cancel for both players?')&&change({status:'cancelled'}))
  }
  updateClashReturn()
  updateCalendar(now)
  $('record').textContent=recordLine(resultRecords(records,series).map(record=>record.data()),uid)
  const summary=seriesRecord(records,uid,series)
  if(summary)$('record').prepend(summary,document.createElement('br'))
  $('historyTitle').textContent='Match and invitation history ('+$('history').childElementCount+')'
  if(!$('active').childElementCount)node($('active'),'p',$('invite')?'No upcoming matches. Propose a time above or invite someone from your player area.':'No upcoming matches yet.')
  if(Number.isFinite(next))timer=setTimeout(render,Math.max(100,Math.min(2147483647,next-Date.now()+100)))
}
function checkAccess(){
  return invitationAccess(async group=>(await getDoc(doc(db,group,uid))).exists())
}
async function loadOpponents(admin){
  const roster=await getDocs(query(collection(db,'members'),...directoryFilters(where,profile.county,admin)))
  const inPool=(await getDoc(doc(db,'pool',uid))).exists()
  const entries=[...roster.docs]
  if(inPool){
    const pool=await getDocs(query(collection(db,'pool'),...directoryFilters(where,null,admin)))
    entries.push(...pool.docs)
  }
  const people=directoryPeople(entries,admin)
  const pending=new Set()
  if(admin){
    const approved=new Set((await getDocs(collection(db,'approvals'))).docs.map(d=>d.id))
    for(const id of people.keys())if(!approved.has(id))pending.add(id)
  }
  return {people,inPool,pending}
}
async function start(){
  await auth.authStateReady()
  if(!auth.currentUser?.emailVerified){
    notice(auth.currentUser?'Verify your email in the player area first. ':'')
    const link=node($('notice'),'a','')
    link.style.color='inherit'
    const nav=document.querySelector('nav a[href="player.html"]')
    const refresh=()=>updateSignInLinks(location.hash,!!auth.currentUser,link,nav)
    refresh()
    window.addEventListener('hashchange',refresh)
    return
  }
  uid=auth.currentUser.uid
  document.addEventListener('visibilitychange',refreshExpiredPickers)
  unreadShortcut(document.querySelector('main'),$('unreadChats'))
  // Another tab may sign out or change player during a live call.
  onAuthStateChanged(auth,user=>{
    if(sessionEnded||user?.uid===uid&&user.emailVerified)return
    sessionEnded=true
    clearTimeout(pickerTimer)
    document.removeEventListener('visibilitychange',refreshExpiredPickers)
    clashReturn=null
    clearTimeout(timer)
    clearTimeout(weekTimer)
    clearTimeout(reminderTimer)
    const main=document.querySelector('main')
    main.hidden=true
    main.replaceChildren()
    notice('Account changed. Returning to the player area…')
    try{closeRoom()}finally{location.replace('player.html')}
  })
  profile=(await getDoc(doc(db,'players',uid))).data()
  if(!profile)return notice('Join your county in the player area first.')
  // A failed directory lookup must not block a booked match or consume a welcome link.
  const access=await checkAccess()
  awaitingApproval=access==='pending'
  canInvite=access==='admin'||access==='approved'
  const directory=canInvite?await loadOpponents(access==='admin').catch(()=>null):null
  if(sessionEnded||auth.currentUser?.uid!==uid)return
  if(!canInvite){
    const card=document.createElement('article')
    $('book').replaceWith(card)
    node(card,'h3',access==='pending'?'Welcome match first':'Approval check unavailable')
    node(card,'p',access==='pending'?'An admin needs to approve your welcome match before you can arrange friendlies. You can still accept an admin invitation below.':'Reconnect and reload to check approval before inviting players.')
    node(card,'a','Message the league admin in your Player area').href='player.html#welcomeChat'
  }else if(!directory){
    const card=document.createElement('article')
    $('book').replaceWith(card)
    node(card,'p','Couldn’t load opponents for new invitations. You can still open existing fixtures. Reload before arranging a new match or after your call ends.')
    node(card,'button','Reload opponents').onclick=()=>{
      if(confirm('Reloading closes any active call and clears unsent scores. Reload now?'))location.reload()
    }
  }else $('opponent').add(new Option('Choose a player',''))
  for(const [id,p] of directory?.people??[])if(id!==uid){
    const option=new Option(p.alias+' · '+counties[p.county],id)
    if(directory.pending.has(id)){
      option.dataset.welcome='true'
      option.text+=' · Welcome leg only'
    }
    option.dataset.alias=p.alias
    $('opponent').add(option)
  }
  if($('opponent')?.length===1){
    const {inPool}=directory
    const name=counties[profile.county]
    const url=new URL('/counties/'+name.toLowerCase().replace('/','-')+'.html',location.origin)
    const card=document.createElement('article')
    $('book').replaceWith(card)
    node(card,'h3','Find your first opponent')
    node(card,'p',inPool?'You’re in the all-island pool. No approved opponents are listed yet.':'No approved opponents are listed in '+name+' yet. Choose Edit profile & hours in the player area to join the all-island pool.')
    if(!inPool)node(card,'a','Open player area').href='player.html'
    const copy=node(card,'button','Copy '+name+' invite link')
    copy.className='primary'
    const status=node(card,'p','')
    status.setAttribute('role','status')
    copy.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(url.href)
        status.textContent='Link copied. Share it with another adult player, then refresh once they join.'
      }catch{status.textContent='Share this link · '+url.href}
    }
    node(card,'a','Try the '+name+' checkout').href=url.href+'#challenge'
  }
  if($('invite')){
    $('opponent').onchange=()=>{purposes();choosePurpose()}
    $('purpose').onchange=choosePurpose
    $('book').ontoggle=()=>{
      const book=$('book')
      if(book.open&&!book.dataset.prefilled)reopenInvitation()
      delete book.dataset.prefilled
    }
  }
  if($('format'))$('format').onchange=()=>{$('formatHint').hidden=$('format').value==='one'}
  let welcome=null
  if(directory&&location.hash==='#welcome'){
    const target=sessionStorage.getItem('welcomePlayer')
    sessionStorage.removeItem('welcomePlayer')
    if(target&&$('opponent')&&Array.from($('opponent').options).some(o=>o.value===target)){
      welcome={target,slots:[],checked:false}
      try{
        const [guest,bookings]=await Promise.all([
          getDocs(query(collection(db,'players'),where(documentId(),'==',target))),
          getDocs(query(fixtures,where('players','array-contains-any',[uid,target])))
        ])
        const guestHours=guest.docs[0]?.data().hours
        if(guestHours){
          welcome.slots=sharedWelcomeTimes(profile.hours,guestHours,bookings.docs.map(d=>d.data()),Date.now(),[uid,target])
          welcome.checked=true
        }
      }catch{ /* A failed check must not leave a default time selected. */ }
    }else $('weekly').before(document.createTextNode('Welcome opponent unavailable. Both players must share a county or join the all-island pool.'))
  }
  let requestedPair=location.hash
  function focusPair(){
    if(!weeklyVerified||syncWarning||document.querySelector('main').hidden)return
    const id=pairFromHash(requestedPair)
    if(!id)return
    requestedPair=''
    const card=Array.from($('weekly').children).find(el=>el.dataset.pair===id)
    if(!card)return notice('This pairing is unavailable. Check the week and your player account.')
    if(focusChat(card))return
    card.tabIndex=-1
    card.focus({preventScroll:true})
    card.scrollIntoView({block:'start'})
  }
  onSnapshot(query(collection(db,'weekly'),where('players','array-contains',uid)),{includeMetadataChanges:true},snapshot=>{
    if(sessionEnded||auth.currentUser?.uid!==uid)return
    weeklyVerified=!snapshot.metadata.fromCache&&!snapshot.metadata.hasPendingWrites
    weekly=snapshot.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>a.weekOf.localeCompare(b.weekOf))
    if($('purpose'))purposes(needsPurpose()?null:$('purpose').value)
    showWeek()
    focusPair()
  },()=>{
    weeklyVerified=false
    $('weekly').textContent='Weekly pairings unavailable. Refresh to check your fixtures. You can still arrange a friendly or welcome leg.'
  })
  if($('invite'))$('invite').onsubmit=e=>{
    e.preventDefault()
    if(busy)return
    if(!$('time').value)return notice('Choose a start time.')
    const other=$('opponent').value, at=Number($('time').value)
    const extras=[$('second').value,$('third').value].filter(Boolean).map(Number)
    const proposed=[at,...extras]
    const pair=weekly.find(p=>p.id===$('purpose').value)
    const pending=directory.pending.has(other)
    if(!directory.people.has(other)||other===uid)return notice('Reload to check this opponent.')
    if(pending&&(pair||$('format').value!=='one'))return notice('Only a one-leg welcome match is available before approval.')
    if(!canInvite)return notice('Admin approval is required before sending invitations.')
    if(needsPurpose())return notice('Choose a match type again.')
    if($('purpose').value&&(!pair||!weeklyVerified))return notice('Waiting for the latest weekly pairing. Check your connection and try again.')
    if(pair){
      if(!pair.players.includes(other)||!proposed.every(t=>inWeek(pair.weekOf,t)))return notice('Choose times within your assigned week.')
      if(hasWeeklyFixture(pair.id))return notice('This weekly fixture already exists. Review it below or close an expired invitation first.')
    }
    const timeIssue=()=>invitationTimeIssue(proposed,records.map(r=>r.data()),uid,Date.now())
    const issue=timeIssue()
    if(issue)return notice(issue)
    const book=$('book')
    const format=$('format').value
    const bestOf=formats[format]
    const selections=()=>['opponent','purpose','format','time','second','third'].map(id=>$(id).value)
    const confirmed=selections()
    const opponent=$('opponent').selectedOptions[0].dataset.alias
    const kind=pending?'Welcome match · One leg':pair?'Weekly fixture · Week of '+pair.weekOf+' · One leg':
      'Friendly or welcome · '+($('format').value==='one'?'One leg':$('format').selectedOptions[0].text)
    const warning=pair?'':(weeklyVerified?'':'Weekly pairings could not be verified. ')+'This invitation leaves any weekly fixture open.\n\n'
    const options=[$('time'),$('second'),$('third')].filter(field=>field.value)
      .map(field=>'• '+clock.format(Number(field.value))+(field.dataset.unmatched?' · Agree in chat first':'')).join('\n')
    if(!confirm(warning+kind+'\n\nSend invitation to '+opponent+'?\nIrish time\n'+options+'\n\nYour opponent must accept one time to book the match.'))return
    if(pair&&Date.now()>lastWeeklyOffer(pair.weekOf))return notice('No new start times remain for this weekly fixture.')
    if(proposed.some(t=>t<=Date.now()))return notice('A proposed time has passed. Choose future start times.')
    act(async()=>{
      book.inert=true
      book.setAttribute('aria-busy','true')
      const latest=await checkAccess()
      if(!['approved','admin'].includes(latest)||auth.currentUser?.uid!==uid)
        throw Error('Could not verify approval. Reload before sending an invitation.')
      if(pending&&latest!=='admin')throw Error('Only an admin can arrange a welcome match.')
      if(latest!=='admin'){
        const eligible=await loadOpponents(false)
        if(!eligible.people.has(other)||auth.currentUser?.uid!==uid)
          throw Error('This opponent is no longer listed. Reload before inviting.')
      }
      if(sessionEnded||auth.currentUser?.uid!==uid||syncWarning||!navigator.onLine)
        throw Error('Connection or account changed. Review the invitation before sending.')
      if(selections().some((value,i)=>value!==confirmed[i])||needsPurpose())
        throw Error('The invitation changed. Review the details and confirm again.')
      if(pair&&(!weeklyVerified||!weekly.some(p=>p.id===pair.id&&p.weekOf===pair.weekOf&&p.players.includes(other))||
        hasWeeklyFixture(pair.id)||Date.now()>lastWeeklyOffer(pair.weekOf)))
        throw Error('Weekly fixture changed or closed. Review your fixtures before inviting.')
      const conflict=timeIssue()
      if(conflict)throw Error(conflict)
      const invitation={players:[uid,other],names:[profile.alias,opponent],
        at:Timestamp.fromMillis(at),alternatives:extras.map(t=>Timestamp.fromMillis(t)),status:'invited',visits:[],left:[501,501],confirmed:[]}
      if(pair)await setDoc(doc(fixtures,'wk_'+pair.id),{...invitation,weeklyId:pair.id,weekOf:pair.weekOf})
      else if(bestOf)await setDoc(doc(fixtures,'bo'+bestOf+'_'+doc(fixtures).id+'_1'),invitation)
      else await addDoc(fixtures,invitation)
      for(const id of ['time','second','third'])$(id).replaceChildren()
      welcomeDraft=null
      book.open=false
    }).finally(()=>{
      book.inert=false
      book.removeAttribute('aria-busy')
      if(book.open)refreshExpiredPickers()
    })
  }
  let requested=fixtureFromHash(location.hash)
  const mine=query(fixtures,where('players','array-contains',uid))
  let generation=0,unsubscribe,failed=false
  const current=()=>!sessionEnded&&!failed&&auth.currentUser?.uid===uid
  function openRequestedFixture(){
    if(!requested||syncWarning||document.querySelector('main').hidden)return
    const id=requested
    requested=null
    if(!focusFixture(id,true))notice('This booking is unavailable. Check that you’re signed in with the right player account.')
    else if(!busy)notice('')
  }
  // Calendar and phone links can reuse an open tab without reloading the page.
  window.addEventListener('hashchange',()=>{
    if(!current())return
    requested=fixtureFromHash(location.hash)
    requestedPair=location.hash
    focusPair()
    openRequestedFixture()
  })
  function offline(){
    if(!current())return
    generation++
    unsubscribe?.()
    unsubscribe=null
    setSyncWarning('Offline. Pause play until the latest score returns. Check your last visit before entering it again.')
    notice('')
  }
  function listen(){
    if(!current()||unsubscribe)return
    if(!navigator.onLine)return offline()
    const version=++generation
    setSyncWarning('Checking the latest fixtures. Wait for the score before throwing.')
    notice('')
    unsubscribe=onSnapshot(mine,{includeMetadataChanges:true},snapshot=>{
      if(current()&&version===generation)receive(snapshot)
    },()=>{
      if(!current()||version!==generation)return
      failed=true
      setSyncWarning('Fixtures unavailable. Check your sign-in and reload.')
      notice('')
      closeRoom()
    })
  }
  function receive(snapshot){
    if(snapshot.metadata.fromCache){
      setSyncWarning(document.querySelector('main').hidden?
        'Waiting for the latest fixtures. Check your connection.':
        'Reconnecting. Scores may be out of date. Wait for the latest score before your next throw.')
      if(!busy)notice('')
      return
    }
    if(snapshot.metadata.hasPendingWrites)return
    setSyncWarning('')
    records=snapshot.docs.sort((a,b)=>a.data().at.toMillis()-b.data().at.toMillis())
    const firstRender=document.querySelector('main').hidden
    render()
    document.querySelector('main').hidden=false
    if(welcome){draftWelcome(welcome);welcome=null}
    if(firstRender&&['#series','#weekly','#active'].includes(location.hash)){
      const section=$(location.hash.slice(1))
      if(section.childElementCount||location.hash==='#weekly')section.scrollIntoView()
    }
    if(!busy)notice('')
    focusPair()
    openRequestedFixture()
  }
  window.addEventListener('offline',offline)
  window.addEventListener('online',listen)
  listen()
}
start().catch(()=>{
  if(sessionEnded)return
  notice('Could not load your fixtures. Check your connection and try again. ')
  node($('notice'),'button','Retry fixtures').onclick=()=>location.reload()
})
