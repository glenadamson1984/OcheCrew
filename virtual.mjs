import {completed} from './report-play.mjs'
import { setupHint, practiceHistory, singleFallback,visitShortcuts,repeatTotal,finishPractice,practiseTurn,practiceLine,finishOptions,selectedFinish,chooseFinish,clearFinish} from './checkout-choice.mjs'
import {pausedPreview,isBustBalance,bustPrompt,balanceShortcuts,balanceConversion,balanceDraft,readVisitDraft,writeVisitDraft,clearVisitDraft,pauseWithDraft,resumeParked} from './visit-draft.mjs'
import {protectPracticeExit,checkoutPracticeCall,practiceDetailCall,recoveryCall,boardCall,scoringReminder,careerCheckout,pendingTraining,trainingJournal,guide,guardNextTap,careerTargets,targetAdvice} from './guided-drills.mjs'
import {qualifyingTrials,continueProResult,proSession,proStakes,pathway,proScout,preparePro,startPro,settlePro} from './virtual-school.mjs'
import {tourPace,draftPace,local,localMeetings,localRecord,localMatch,shortlist,withBudget,balance,entryCost,tourRoute,enter,pauseFixture,pubMatch,pubPrize,settleBudget} from './virtual-budget.mjs'
import {compareRival,openingPairs,opponentPreview,rankings,eventDraw,rivalForm} from './virtual-rankings.mjs'
import {leaguePreview,leagueMeetings,newLeague,playWeek,confirmWeek,standings,archiveLeague} from './virtual-league.mjs'
import {openingField,replayCup,cups,stage,drawCup,startTie,confirmTie,closeCup,cupRecord} from './virtual-cup.mjs'
import {cabinet,newlyEarned,startSeason} from './virtual-trophies.mjs'
import {qualifyingInvitation,inboxReports,trainingIndex,trainingSummary,briefingStatus,halfwayReview,fixtureMail,inboxPage,inboxMatches,formReport,reaction,reviseTraining,reviewTraining,openSeason,openingSession,advanceOpening,continueTour,readMessage,rivalry} from './virtual-inbox.mjs'
import {focusReason,drillRecord,draftTraining,trainingStops,validTotal,fixturePlan,dateLabel,drills,scores,scheduleTraining} from './virtual-calendar.mjs'
import {checkout,visitStats,visitQuestion,previewVisit} from './score.mjs'
import { practiceResult, confirmPractice, practiceBenchmark, quickForm, restoreQuickSetup, hasGameProgress,readStandalone,careerFinish,checkoutReport,checkoutSummary,cardStats,legSummary,finishWindow,legComparison,visitEdit,correctionUndoLabel,undoCorrection,correctionLine,undoVisit,redoVisit,canRedoVisit,unfinishedChances,nextChance,replaySteps,replayFrames,replayLine,rivalSample,rivalScoring,practiceForm,practiceRival,repeatFormat,rivalStyle,tour,rounds,prizes,fixture,nextLeg,play,legHistory,confirmQuick} from './virtual-game.mjs'

const game=document.querySelector('#game')
const params=new URLSearchParams(location.search)
const mode=params.get('mode')
const destinations=document.querySelector('#destinations')
const careerMode=mode==='career'
const leagueMode=mode==='league'
const cupMode=mode==='cup'
const practice501=mode==='practice501'
const rehearsal=practice501&&practiceRival(params.get('rival'),Number(params.get('average')))
const key=practice501?'ochecrew.practice.501.v1':leagueMode?'ochecrew.virtual.league.v1':cupMode?'ochecrew.virtual.cup.v1':'ochecrew.virtual.quick.v1'
const fresh={season:1,results:[],round:0,target:null,match:null,result:null,quick:50,start:501,goal:1,titles:0}
let snapshot,conflict=false
let state=fresh,upload,legacy,loadFailed=false,temporary=false
const savedMessage=document.querySelector('#save').textContent
let removeExitWarning
function guardGame(unsaved){
  if(unsaved)removeExitWarning??=protectPracticeExit(window)
  else if(removeExitWarning){
    removeExitWarning()
    removeExitWarning=null
  }
}
function warning(){
  document.querySelector('#save').textContent='Storage unavailable. Progress may be lost on reload.'
}
try{
  if(!careerMode)snapshot=localStorage.getItem(key)
  let saved=careerMode?null:readStandalone(snapshot,mode)
  if(saved&&!Array.isArray(saved.results))throw Error('Missing results')
  if(!practice501&&!cupMode&&!leagueMode&&!saved){
    const old=JSON.parse(localStorage.getItem('ochecrew.virtual.v1'))
    if(Array.isArray(old?.results)){
      const quick=old.match?.career===false&&!old.match.pub
      if(quick&&!careerMode)saved={...fresh,quick:old.quick,start:old.start,goal:old.goal,match:old.match}
      if(old.target||old.results.length||old.titles||old.match?.career||old.match?.pub||old.match?.pro||old.ledger?.length>1||old.hideTraining){
        legacy=quick?{...old,match:null}:old
      }
    }
  }
  if(saved&&Array.isArray(saved.results)){
    state=practice501||cupMode||leagueMode?saved:restoreQuickSetup(saved,fresh)
  }
}catch{
  loadFailed=!careerMode
  warning()
}

if(!practice501&&!cupMode&&!leagueMode)state=withBudget(state)

// Keep the scorer mounted so a retry cannot clear a draft or repeat a visit.
let retryPanel
function offerRetry(){
  if(retryPanel){
    retryPanel.querySelector('p').textContent='Still unable to save. Free up space and retry.'
    return
  }
  retryPanel=document.createElement('section')
  retryPanel.innerHTML='<p role="alert">Game updated here but not saved. Free up space and retry before leaving.</p><button type="button">Retry saving</button>'
  retryPanel.querySelector('button').onclick=()=>persist(state)
  game.before(retryPanel)
}
function clearRetry(){
  retryPanel?.remove()
  retryPanel=null
}

function persist(next){
  const previous=state
  state=next
  if(careerMode)return upload?.(next)
  if(loadFailed||temporary)return guardGame(hasGameProgress(state))
  try{
    if(conflict||localStorage.getItem(key)!==snapshot){
      state=previous
      clearRetry()
      conflict=true
      render()
      return false
    }
    const raw=JSON.stringify(state)
    localStorage.setItem(key,raw)
    snapshot=raw
    clearRetry()
    guardGame(false)
    document.querySelector('#save').textContent=savedMessage
  }catch{
    guardGame(hasGameProgress(state))
    offerRetry()
    warning()
  }
}
function save(next){
  if(persist(next)!==false)render()
}
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const button=(action,label,primary=false)=>`<button type="button" data-action="${action}" class="${primary?'primary':''}">${label}</button>`
const cup=`<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" aria-hidden="true">
<circle cx="60" cy="60" r="55" opacity=".18"/><circle cx="60" cy="60" r="46" opacity=".18"/>
<path d="M34 26H16Q16 62 42 62M86 26H104Q104 62 78 62M60 79V95M40 97H80"/>
<path fill="currentColor" d="M33 21H87Q86 77 60 77Q34 77 33 21"/>
<path stroke="none" fill="#175842" d="M60 30L64 40L75 41L66 48L69 59L60 53L51 59L54 48L45 41L56 40Z"/></svg>`
function slider(id,title,n){
  return `<label>${title}<output for="${id}">${escape(n)}</output>
    <input type="range" id="${id}" min="25" max="100" value="${escape(n)}"></label>`
}
function select(id,title,options,current){
  return `<label>${title}<select id="${id}">${options.map(n=>`<option ${n===current?'selected':''}>${n}</option>`).join('')}</select></label>`
}
function scheduleView(){
  const schedule=fixturePlan(state)
  if(!schedule)return ''
  const {days,rows}=schedule
  return `<section class="fixture-plan" aria-label="Training and fixture dates">
    <b>${days?days+' virtual '+(days===1?'day':'days')+' to match day':'Match day is here'}</b>
    <ol>${rows.map(row=>`<li ${row.current?'aria-current="date"':''}>
      <div><small>${dateLabel(row.day)}</small><br>${row.name}
        ${row.comparison?`<br><small>${escape(row.comparison)}</small>`:''}</div>
      <span>${row.status}</span>
    </li>`).join('')}</ol>
    ${days?'<p>Advance whenever you’re ready. Skipping has no penalty.</p>':''}
  </section>`
}

function trainingOptions(session){
  if(state.plan.length<2)return ''
  return `<details id="training-options" ${state.hideTraining||session.attempts?.length||validTotal(session.draft)?'hidden':''}>
    <summary>Swap today’s drill</summary>
    <p>Choose a later drill for today. ${drills[session.id].name} takes its place. Dates stay the same.</p>
    ${state.plan.slice(1).map(({day,id})=>{
      const last=scores(state,id).at(-1)
      return `<p>${dateLabel(day)} · ${last===undefined?'No score yet':'Last score '+last+'/10'}</p>
        <button type="button" data-action="swap-drill" data-current="${session.id}" data-requested="${id}">Do ${drills[id].name} today</button>`
    }).join('')}
  </details>`
}

function updateTrainingOptions(){
  const resume=game.querySelector('#pending-training')
  if(resume){
    const info=pendingTraining(state.plan[0])
    resume.hidden=!info
    resume.classList.toggle("training",!!info)
    resume.innerHTML=info?`<b>${escape(info.name)} · In progress</b>
      ${info.guide?button('resume-guide',escape(info.guide)):''}
      ${info.manual?button('resume-total',escape(info.manual)):''}
      <p>${info.guide&&info.manual?'Choose one result to save. Saving it clears the other draft.':'Your training record changes only when you confirm.'}</p>`:''
  }
  const options=game.querySelector('#training-options')
  if(!options)return
  const field=game.querySelector('#drill input')
  options.hidden=state.hideTraining||!!state.plan[0].attempts?.length||field.value!==''||field.validity.badInput
}

function saveTrainingLabel(){
  return 'Save score and continue · '+trainingStops(state).next
}

function trainingNext(){
  const {next,skipAll}=trainingStops(state)
  const fee=state.results.length<tour.length?entryCost(state):0
  const gap=fee-balance(state)
  return `${fee?`<p>Match day entry · ${euros(fee)} virtual. ${gap>0?
    `You need ${euros(gap)} more. <a href="#career-wallet">See free match options</a>`:
    'You decide whether to pay on match day.'}</p>`:''}
    ${button('done','I did the training · '+next)}
    ${button('skip','Skip training · '+next)}
    ${skipAll?button('skipAll','Skip to match · '+skipAll):''}
    ${state.hideTraining&&state.plan.length>1?'<p>Finish or skip today’s session to go straight to match day. Turn prompts back on now to restore the remaining dates.</p>':''}`
}

function trainingCard(session){
  const {day,id}=session
  const drill=drills[id]
  const reason=focusReason(state,id)
  const history=scores(state,id)
  const previous=history.at(-1)
  const focus=targetAdvice(careerTargets(state,id))
  return `<section class="training" data-day="${Number(day)}">
    <small>${dateLabel(day)} · Manager Mick</small>
    <h2 tabindex="-1">${drill.name}</h2>
    ${trainingOptions(session)}
    ${reason?`<p class="focus-reason">${escape(reason)}</p>`:''}
    <p>${previous===undefined?'Let’s set a benchmark before Saturday.':previous===10?'You hit all ten last time. Can you repeat it?':'Last time you got '+previous+'/10. Aim for '+(previous+1)+' today.'}</p>
    ${focus?`<p><b>Mick’s tip</b> · ${escape(focus)}</p>`:''}
    <p>${drill.instructions}</p>
    ${id===2?'<a href="/darts-practice.html?drill=3#standalone">Practise T20, T19 and T18 separately</a>':''}
    <details ${session.attempts?.length||validTotal(session.draft)?'open':''}><summary>Start training</summary>
      <div class="guided" tabindex="-1" role="group" aria-label="Guided attempts"></div>
      <p>Already practised? Enter your total below instead.</p>
      <ul>${drill.targets.map(t=>`<li>${t}</li>`).join('')}</ul>
      <form id="drill"><label>Successes out of 10 (optional)
        <input type="number" min="0" max="10" required inputmode="numeric" name="hits" data-id="${id}" value="${validTotal(session.draft)?session.draft:''}" aria-describedby="draft-note"></label>
        <p id="draft-note">Totals from 0 to 10 autosave as drafts. Only saving the score counts it towards your results. Skipping or self-reporting clears the draft.</p>
        <button class="primary">${saveTrainingLabel()}</button>
      </form>
    </details>
    <div id="training-next" aria-live="polite">${trainingNext()}</div>
  </section>`
}
function targetRecord(id){
  const progress=careerTargets(state,id)
  if(!progress)return ''
  const {targets,count,size}=progress
  return `<details><summary>${drills[id].name} · Results by target</summary>
    <p>Last ${count} guided ${count===1?'session':'sessions'} · Career only</p>
    ${targets.map(t=>`<p><b>${escape(t.name)}</b> · ${t.total}/${count*size} overall<br>Latest · ${t.latest}/${size}${t.change===null?'':t.change===0?' · Unchanged':' · '+Math.abs(t.change)+(t.change>0?' more':' fewer')+' than last time'}</p>`).join('')}
    ${progress.focus?`<p>${escape(targetAdvice(progress))}</p>`:''}
  </details>`
}
function drillJournal(id){
  const rows=trainingJournal(state,id)
  if(!rows.length)return ''
  const name=drills[id].name
  return `<details data-journal="${id}"><summary>${name} · Recent sessions</summary>
    <p>Latest five sessions · Changes compare consecutive scores for this drill.</p>
    ${rows.map(({day,matchDay,status,score,change,targets})=>{
      const trend=change===null?'':change===0?' · Unchanged':change>0?' · Up '+change:' · Down '+Math.abs(change)
      return `<details><summary>${Number.isInteger(day)?dateLabel(day):'Earlier session'} · ${status}${score===null?'':' · '+score+'/10'+trend}</summary>
        ${Number.isInteger(matchDay)?`<p>Match day · ${dateLabel(matchDay)}</p>`:''}
        ${targets.length?`<ul>${targets.map(t=>`<li>${escape(t.name)} · ${t.latest}/${t.attempts}</li>`).join('')}</ul>`:
          `<p>${score===null?'Excluded from scoring trends.':'Only the total was recorded.'}</p>`}
      </details>`
    }).join('')}
    <p><a href="/darts-practice.html?drill=${id}#standalone">Practise ${name} again</a> · Separate practice keeps your career date and scores unchanged.</p>
  </details>`
}
function trainingRecord(){
  const entries=state.sessions||[]
  const records=drills.map((_,id)=>drillRecord(state,id))
  const reported=entries.filter(s=>s.choice==='done').length
  const measured=records.reduce((n,r)=>n+r.count,0)
  return `<details><summary>Training record · ${measured+reported} completed</summary>
    <p>${measured} measured · ${reported} self-reported without scores. Only recorded scores count towards trends.</p>
    ${drills.map((d,id)=>{
      const {count,recent,best}=records[id]
      const summary=count?`Career best · ${best}/10 · ${count} measured<br>Recent · ${recent.map(n=>n+'/10').join(' → ')}`:'No scores yet'
      return `<p><b>${d.name} · Career</b><br>${summary}</p>${targetRecord(id)}${drillJournal(id)}`
    }).join('')}
  </details>`
}
function rivalBreakdown(history,name){
  const sample=rivalSample(history,name)
  if(!sample.length)return ''
  return `<details class="rival-sample">
    <summary>Your scoring against ${escape(name)}</summary>
    <p>Latest measured meetings first. Your average uses total points divided by total visits.</p>
    ${sample.reverse().map(g=>{
      const {points,visits}=g.scoring
      const event=g.title||[tour[g.event],rounds[g.round]].filter(Boolean).join(' · ')||'Career match'
      const date=Number.isInteger(g.day)?dateLabel(g.day):'Date unrecorded'
      const score=Array.isArray(g.wins)&&g.wins.length===2?' '+escape(g.wins.join('–')):''
      return `<p><small>${Number.isInteger(g.season)?'Season '+g.season+' · ':''}${date}</small><br>
        <b>${escape(event)} · ${g.won?'Won':'Lost'}${score}</b><br>
        ${points} points in ${visits} ${visits===1?'visit':'visits'} · ${(points/visits).toFixed(1)} per visit</p>`
    }).join('')}
  </details>`
}

function rivalFormView(name){
  const form=rivalForm(state,name)
  if(!form)return ''
  return `<div class="rival-form">
    <p><small>Irish Tour · Recent finishes</small><br>${escape(form.note)}</p>
    ${form.finishes.map(f=>`<p>S${Number(f.season)} · ${tour[f.event]}<br><b>${f.label}</b> · ${euros(f.award)}</p>`).join('')}
    <p>Ranking total · ${euros(form.total)} in virtual prizes from up to four recorded events.</p>
    ${button('ranks','Compare virtual rankings')}
  </div>`
}
function openingDraw(){
  if(state.round!==0)return ''
  const pairs=openingPairs(state.season,state.results.length)
  return `<details class="opening-draw">
    <summary>Quarter-final draw · ${tour[state.results.length]}</summary>
    ${pairs.map(([a,b],i)=>`${i%2?'':'<h4>'+(i?'Other half':'Your half')+'</h4>'}
      <p>${escape(a)} vs ${escape(b)}</p>`).join('')}
    <small>The two winners in each half meet in the semi-finals.</small>
  </details>`
}

function routeView(){
  const route=tourRoute(state)
  if(!route)return ''
  const {stages,fee,paid,exit,advance}=route
  const opponentPath=opponentPreview(state)
  const net=amount=>amount===fee?'break even':euros(Math.abs(amount-fee))+(amount>fee?' gain':' loss')
  return openingDraw()+`<details class="tour-route">
    <summary>Road to the final · ${tour[state.results.length]}</summary>
    ${stages.map(stage=>`<div class="stop ${stage.current?'current':''}">
      <b>${stage.label}<br>${stage.name?escape(stage.name):stage.completed?'Advanced':'If you advance'}</b>
      <span>${stage.completed?'Won '+escape(stage.score||''):stage.current?'Next match':'Possible date'}
        ${Number.isInteger(stage.day)?'<br>'+dateLabel(stage.day):''}</span>
    </div>`).join('')}
    ${opponentPath?`<p class="finalist-route">${escape(opponentPath)}</p>`:''}
    <p>Entry · ${euros(fee)} ${paid?'paid':'due'}<br>
      Lose this round · ${euros(exit)} prize (${net(exit)})<br>
      Win this round · ${state.round===2?'Winner’s prize':'Minimum prize'} ${euros(advance)} (${net(advance)})</p>
    <small>One virtual prize when your run ends. Gains and losses include the entry fee. No cash value.</small>
  </details>`
}

function drawView({season,event}){
  const results=season===state.season?state.results:state.archives?.[season]
  const place=results?.[event]
  if(!Number.isInteger(event)||!tour[event]||!Number.isInteger(place)||place<0||place>3)return ''
  return `<details class="event-draw">
    <summary>Full draw · ${tour[event]} · Season ${Number(season)}</summary>
    ${drawBody(season,event,place)}
  </details>`
}

function drawBody(season,event,place){
  const stages=eventDraw(state,season,event,place)
  return `<p>Winners listed first. Matches between fictional rivals are simulated.</p>
    ${stages.map((ties,i)=>`<h4>${rounds[i]}</h4>
      ${ties.map(t=>`<p>${t.simulated?'':'<small>Your match</small> '}<b>${escape(t.winner)}</b> ${escape(t.score??'beat')} ${escape(t.loser)}${t.average?`<br>Your average · ${t.average} points per visit`:''}</p>`).join('')}`).join('')}
    <p>🏆 ${escape(stages[2][0].winner)} · ${euros(prizes[3])} virtual prize</p>`
}
function inboxView(){
  const messages=state.inbox||[]
  const unread=messages.filter(m=>!m.read).length
  return `<details class="mail">
    <summary>Career inbox · <span id="unread">${unread} unread</span></summary>
    ${messages.length?`<div class="mail-tools">
      <label>Show<select id="mail-filter">
        <option value="all">All messages</option><option value="unread">Unread</option>
        <option value="fixture">Current fixture</option>
        <option value="training">Training plans</option><option value="measured">Measured training</option>
        <option value="guided">Guided reports</option>
        <option value="manager">Manager</option><option value="news">Virtual News</option>
        <option value="draws">Draws</option>
      </select></label>
      <label>Search inbox<input id="mail-search" type="search" placeholder="Rival, event or report" autocomplete="off"></label>
    </div>
    <p id="mail-count" role="status"></p>
    <div id="mail-training"></div>
    <div id="mail-list"></div>
    <button type="button" id="mail-more" hidden>Show older messages</button>`:'<p>Your career invitations and reports will appear here.</p>'}
  </details>`
}

function updateInbox(append=false,limit=10){
  const list=game.querySelector('#mail-list')
  if(!list)return
  const messages=inboxReports(state)
  const current=fixtureMail(state)
  const index=trainingIndex(state)
  const filter=game.querySelector('#mail-filter').value
  const indices=inboxMatches(messages,filter,game.querySelector('#mail-search').value,current,state,index)
  if(!append){
    list.replaceChildren()
    const groups=['training','measured'].includes(filter)?trainingSummary(messages,indices,index):[]
    const panel=game.querySelector('#mail-training')
    const expanded=panel.querySelector('details')?.open
    panel.innerHTML=groups.length?`<details${expanded?' open':''}><summary>Compare matching drills</summary>
      ${groups.map(g=>`<p><strong>${drills[g.id].name}</strong> · ${g.measured} measured
        ${g.measured?`<br>Latest ${g.latest}/10${g.previous===null?'':' · Previous '+g.previous+'/10'} · Best ${g.best}/10`:''}
        ${filter==='training'?`<br>${g.reported} self-reported · ${g.skipped} skipped`:''}</p>`).join('')}</details>`:''
  }
  const offset=list.childElementCount
  const {page,total}=inboxPage(indices,Array.from(list.children,el=>Number(el.dataset.message)),limit)
  const html=page.map(i=>{
    const m=messages[i]
    const linked=!state.paused&&current(m)
    const status=briefingStatus(state,m,index)
    const today=state.plan?.[0]
    const trainingLink=Number.isInteger(m.drillId)&&today&&(m.day!==today.day||m.drillId!==today.id)
      ?'View today’s drill · '+drills[today.id].name:'View training'
    return `<details data-message="${i}">
      <summary><small>${m.read?'':'New · '}${escape(m.source)} · ${dateLabel(m.day)}</small>
        <b>${escape(m.title)}</b>${status?'<small>'+escape(status)+'</small>':''}</summary>
      <p>${escape(m.body)}</p>
      ${typeof m.guidedResults==='string'&&m.guidedResults?`<div class="mail-draw"><b>Guided results by target</b>
        <ul>${m.guidedResults.split('\n').map(row=>`<li>${escape(row)}</li>`).join('')}</ul></div>`:''}
      ${m.openingDraw?`<div class="mail-draw"><b>Quarter-final draw</b>
        <p>Your half<br>${escape(m.openingDraw.near)}</p>
        <p>Other half<br>${escape(m.openingDraw.far)}</p></div>`:''}
      ${m.drawProgress?`<div class="mail-draw"><b>Your route at the draw</b>
        <p>${escape(m.drawProgress).replaceAll('\n','<br>')}</p></div>`:''}
      ${m.draw?drawView(m.draw):''}
      ${Number.isInteger(m.drillId)&&drills[m.drillId]?`<p><a href="/darts-practice.html?drill=${m.drillId}#standalone">Practise ${drills[m.drillId].name.toLowerCase()} separately</a></p>`:''}
      ${linked&&state.openingDay!=null?'<a href="#opening">View invitation</a>':''}
      ${linked&&m.proNext?'<a href="#pro-next">View next pro fixture</a>':''}
      ${linked&&state.openingDay==null&&m.fixtureKey?`<a href="#career-next">${today?trainingLink:'View fixture'}</a>`:''}
    </details>`
  }).join('')
  list.insertAdjacentHTML('beforeend',html)
  const count=list.childElementCount
  game.querySelector('#mail-count').textContent=count?'Showing '+count+' of '+total:'No matching messages. Try another filter or search.'
  const more=game.querySelector('#mail-more')
  more.hidden=count>=total
  if(append&&limit>1)list.children[offset]?.querySelector('summary').focus()
}
game.addEventListener('toggle',e=>{
  const el=e.target
  if(!el.matches('[data-message]')||!game.contains(el))return
  if(!el.open){
    if(game.querySelector('#mail-filter').value==='unread'){
      const focused=document.activeElement===el.querySelector('summary')
      const previous=el.previousElementSibling
      const list=el.parentElement
      el.remove()
      updateInbox(true,1)
      if(focused){
        const target=previous?previous.nextElementSibling||previous:list.firstElementChild
        ;(target?.querySelector('summary')||game.querySelector('#mail-filter')).focus()
      }
    }
    return
  }
  const next=readMessage(state,Number(el.dataset.message))
  if(next===state)return
  persist(next)
  const label=el.querySelector('small')
  label.textContent=label.textContent.replace(/^New · /,'')
  game.querySelector('#unread').textContent=state.inbox.filter(m=>!m.read).length+' unread'
},true)
const euros=n=>'€'+n.toLocaleString('en-IE')
function movement(change){
  if(change===null)return '—'
  return change===0?'Even':change>0?'Up '+change:'Down '+Math.abs(change)
}
function comparisonView(table,name){
  const comparison=compareRival(table,name)
  if(!comparison)return ''
  const {gap,prizes}=comparison
  const lead=gap===0?'You are level with '+name:
    'You '+(gap>0?'lead ':'trail ')+name+' by '+euros(Math.abs(gap))
  return `<p><b>${escape(lead)}.</b> Virtual ranking prizes only.</p>
    ${prizes.map(p=>`<p><small>Season ${Number(p.season)} · ${tour[p.event]}</small><br>
      You ${euros(p.you)} · ${escape(name)} ${euros(p.rival)}
      ${p.expires?'<br>Both prizes drop out after your next Irish Tour event.':''}</p>`).join('')}`
}

function rankingView(){
  const table=rankings(state)
  const {rows,events,partial,player,update}=table
  const opponents=rows.filter(row=>row.name!=='You')
  const next=state.results.length<tour.length?fixture(state.results.length,state.round,0).name:opponents[0].name
  return `<dialog id="rankings" aria-labelledby="ranking-title">
    <div class="row"><h2 id="ranking-title">World Rankings</h2>${button('close-ranks','Close')}</div>
    <small>Virtual · Your Irish Tour</small>
    <h3>${player.rank?'Your rank · #'+player.rank+' · '+euros(player.total):'Finish a tour event to earn your first ranking'}</h3>
    ${update?`<p class="ranking-update">${escape(update)}</p>`:''}
    <p>Only your last four recorded Irish Tour events count, across seasons. Highest gross virtual earnings lead. Equal totals share a place. Movement compares the table before and after the latest event.</p>
    <p>Opponents are fictional. Other finishes are simulated. This table is private to your save and separate from live standings.</p>
    ${partial?'<p>Older saves may have gaps. Only recorded events are included.</p>':''}
    <table class="ladder"><caption>Virtual earnings · ${events.length} of 4 events</caption>
    <thead><tr><th>#</th><th>Player</th><th>Change</th><th>Total</th></tr></thead>
    <tbody>${rows.map(r=>`<tr class="${r.name==='You'?'current':''}"><td>${r.rank??'–'}</td><th scope="row">${escape(r.name)}</th><td>${movement(r.change)}</td><td>${euros(r.total)}</td></tr>`).join('')}</tbody></table>
    ${events.length?`<section class="training">
      <label>Compare virtual prizes with
        <select id="compare-rival">${opponents.map(({name})=>`<option ${name===next?'selected':''}>${escape(name)}</option>`).join('')}</select>
      </label>
      <div id="rival-prizes" aria-live="polite">${comparisonView(table,next)}</div>
    </section>`:''}
    ${events.map(({season,event,awards})=>`<details>
      <summary>S${Number(season)} · ${tour[event]} · ${euros(awards.You)}</summary>
      ${drawView({season,event})}
      ${Object.entries(awards).sort((a,b)=>b[1]-a[1]).map(([name,n])=>`<div class="stop"><b>${escape(name)}</b>${euros(n)}</div>`).join('')}
    </details>`).join('')}
  </dialog>`
}
function recordView({won,lost,visits,points,high,measured,rhythm},previousRate){
  if(!won&&!lost)return '<p>No matches recorded yet.</p>'
  return `<p class="match-record"><b>${won} won · ${lost} lost</b><br>
    ${visits?`${(points/visits).toFixed(1)} points per visit · Best visit ${high}<br>
    Scoring recorded in ${measured} of ${won+lost} matches · ${visits} visits`:'No visit scores recorded.'}</p>
    ${rhythm?`<p class="rhythm-record"><b>60+ visits · ${rhythm.hits} of ${rhythm.turns} (${(100*rhythm.hits/rhythm.turns).toFixed(1)}%)</b><br>
      Recorded in ${rhythm.matches} of ${won+lost} matches${previousRate===undefined?'':'<br>Previous season · '+previousRate.toFixed(1)+'%'}</p>`:''}`
}
function trophyRoom(){
  const {seasons,earnings,titles,partial,badges,pro,proHistory,record}=cabinet(state)
  const labels=['Last 8','Last 4','Runner-up','Winner']
  return `<dialog id="trophies" aria-labelledby="room-title">
    <div class="row"><h2 id="room-title">Trophy Room</h2>${button('close-room','Close')}</div>
    <div class="honours">
      <div><small>Titles</small><b>${titles+pro.masters+pro.worlds}</b></div>
      <div><small>${partial?'Recorded':'Lifetime'}</small><b>${euros(earnings+pro.prizes)}</b></div>
      <div><small>Season ${Number(state.season)}</small><b>${euros(seasons[0].earnings+seasons[0].pro.prizes)}</b></div>
    </div>
    <p>Irish Tour · ${titles} titles · ${euros(earnings)}</p>
    <p>Pro Masters · ${pro.masters} wins · World titles · ${pro.worlds}</p>
    <p>Professional prizes · ${euros(pro.prizes)}</p>
    <p>Gross tournament prizes exclude local side matches and entry fees. Only Irish Tour events count towards World Rankings. Virtual funds have no cash value.</p>
    ${partial?'<p>Some older results are missing. Your lifetime title count is preserved. Earnings cover recorded events only.</p>':''}
    <h3>Career match record</h3>
    ${recordView(record)}
    ${record.rhythm?'<p>60+ counts visits scoring at least 60 points when you started above 170. Older matches without this breakdown are excluded.</p>':''}
    <p>Recorded Irish Tour, Qualifying School and professional matches only. Open a season below to compare results.</p>
    <h3>Badges · ${badges.filter(b=>b.earned).length} of ${badges.length}</h3>
    <div class="medals">${badges.map(b=>`<div class="${b.earned?'earned':''}">
      <small>${b.earned?'★ Earned':'Locked'}</small><b>${b.name}</b><p>${b.rule}</p></div>`).join('')}</div>
    ${proRecord(proHistory)}
    <h3>Season history</h3>
    ${seasons.map(s=>`<details ${s.season===state.season?'open':''}>
      <summary>Season ${s.season} · ${s.wins+s.pro.masters+s.pro.worlds} titles · ${euros(s.earnings+s.pro.prizes)}</summary>
      ${recordView(s.record,s.previousRate)}
      ${trialView(proHistory,s.season)}
      ${s.pro.card?`<p>Tour card earned · Masters wins ${s.pro.masters} · World titles ${s.pro.worlds} · ${euros(s.pro.prizes)} professional prizes</p>`:''}
      ${tour.map((city,i)=>{
        const place=s.results[i]
        const status=s.season===state.season?(i===s.results.length?'Current':'Upcoming'):'Unrecorded'
        if(!Number.isInteger(place)||!labels[place])return `<div class="stop"><b>${city}</b>${status}</div>`
        return `<details class="event-draw" data-season="${Number(s.season)}" data-event="${i}" data-place="${place}">
          <summary>${city} · ${labels[place]} · ${euros(prizes[place])} · Full draw</summary>
        </details>`
      }).join('')}
    </details>`).join('')}
  </dialog>`
}
const practiceMode=practice501?'practice501':careerMode?'career':cupMode?'cup':leagueMode?'league':'quick'
const practiceLink='/darts-practice.html?from='+practiceMode+'#standalone'
document.querySelector('header nav a[href="/darts-practice.html"]')?.setAttribute('href',practiceLink)
const otherWays=`<nav class="other-ways" aria-label="Practice and live matches">
  <a href="${practiceLink}"><b>Train</b>Try a 10-attempt drill on your board. Practice scores stay separate.</a>
  <a href="/#how"><b>Play Live</b>Sign in with a free account (18+) to arrange a 501 match. Times depend on both players’ availability.</a>
</nav>`
const hubLink='<a href="/virtual.html">Back to Virtual</a>'
const cupLink='<a class="cup-link" href="/virtual.html?mode=cup">Tournaments</a>'
const leagueLink='<a class="league-link" href="/virtual.html?mode=league">Virtual Leagues</a>'
function leagueTable({fixtures,players,results},table,archived=false){
  const week=results.length
  return `
    <table class="ladder" style="width:100%"><caption>Standings · ${week} of 7 played</caption>
      <thead><tr><th>#</th><th>Player</th><th>W</th><th>L</th><th>+/−</th><th>Pts</th></tr></thead>
      <tbody>${table.map(r=>`<tr class="${r.id===0?'current':''}"><td>${week?r.rank:'–'}</td><th scope="row">${escape(r.name)}</th><td>${r.won}</td><td>${week-r.won}</td><td>${r.diff}</td><td>${r.points}</td></tr>`).join('')}</tbody>
    </table>
    <p>Two points per win. Ties go to leg difference, then legs won. Identical records share a place.</p>
    <h2>Fixtures &amp; results</h2>
    ${fixtures.map((pairs,i)=>`<details ${!archived&&i===week-1?'open':''}>
      <summary>Week ${i+1} · ${i<week?'Results':escape(players[pairs[0][1]].name)}</summary>
      ${pairs.map(([a,b],j)=>`<div class="tie"><b>${escape(players[a].name)}</b><span>${results[i]?escape(results[i][j].join(' – ')):'v'}</span><b>${escape(players[b].name)}</b></div>`).join('')}
    </details>`).join('')}
  `
}

// Render older tables only when requested, including on small screens.
game.addEventListener('toggle',e=>{
  const el=e.target
  if(!leagueMode||!el.open||!el.matches('[data-league-season]')||!game.contains(el)||el.querySelector('table'))return
  const season=state.archive[Number(el.dataset.leagueSeason)]
  if(!season?.fixtures)return
  const rows=standings(season)
  const leaders=rows.filter(row=>row.rank===1).map(row=>escape(row.name))
  el.insertAdjacentHTML('beforeend',`<p>${leaders.length>1?'Joint champions':'Champion'} · ${leaders.join(', ')}</p>
    ${leagueTable(season,rows,true)}`)
},true)

function leagueRecord(archive,name){
  const games=leagueMeetings(archive,name)
  if(!games.length)return ''
  const wins=games.filter(g=>g.won).length
  const last=games.at(-1)
  return `<p>League record against ${escape(name)} · ${wins} won, ${games.length-wins} lost.
    Last meeting · Season ${last.season} · You ${Number(last.you)}–${Number(last.rival)} ${escape(name)}</p>`
}

function leagueView(){
  const {archive=[],fixtures,results,players,goal,start}=state
  const history=archive.length?`<details><summary>Previous seasons · ${archive.length}</summary>
    ${archive.map((r,i)=>{
      const summary=`Season ${i+1} · #${Number(r.rank)} · ${Number(r.won)}/7 wins · ${Number(r.start)} · First to ${Number(r.goal)} · CPU base ${Number(r.pace)}`
      return r.fixtures?`<details data-league-season="${i}"><summary>${summary}</summary></details>`:`<p>${summary} · Summary only</p>`
    }).reverse().join('')}
    </details>`:''
  const title=`<small>Virtual Leagues · Season ${archive.length+1}</small>`
  if(!fixtures)return `<section class="match panel">${title}<h2>Seven weeks at the oche</h2>
    <p>Play seven rivals once each, at your pace. Your result settles each week and the other three matches are simulated. This league has its own save and standings.</p>
    ${slider('pace','CPU base average',state.quick)}
    <p>Rivals vary by up to five points either side.</p>
    <div class="fields">${select('start','Game',[301,501],start)}${select('goal','First to (legs)',[1,2,3],goal)}</div>
    ${button('league-create','Draw fixtures',true)}${history}${hubLink}</section>`
  const week=results.length
  const table=standings(state)
  const player=table.find(r=>r.id===0)
  const next=fixtures[week]
  const rival=next&&players[next[0][1]]
  const preview=leaguePreview(state,table)
  const champions=table.filter(r=>r.rank===1).map(r=>escape(r.name))
  return `<section class="match panel">
    ${title}
    <progress aria-label="Weeks played" max="7" value="${week}"></progress>
    ${next?`<h2>Week ${week+1} · ${escape(rival.name)}</h2>
      <p>CPU target ${Number(rival.average)} · ${Number(start)} · First to ${Number(goal)}</p>
      ${leagueRecord(archive,rival.name)}
      ${preview?`<p>${escape(preview.comparison)}</p>
        <details><summary>Match preview</summary>
          <p>${escape(preview.stakes)}</p>
          <b>${escape(rival.name)} · Recent results</b>
          ${preview.recent.map(line=>'<p>'+escape(line)+'</p>').join('')}
        </details>`:''}
      ${button('league-play','Play week '+(week+1),true)}`:
      `<div class="unlock"><small>Final position · #${player.rank}</small>
      <h2>${champions.length>1?'Joint champions':'Champion'} · ${champions.join(', ')}</h2></div>
      ${button('league-next','Archive and start next season',true)}`}
    ${week?`<p>Week ${week} · You ${escape(results[week-1][0].join(' – '))} ${escape(players[fixtures[week-1][0][1]].name)}</p>`:''}
    ${hubLink}
    ${week?otherWays:''}
    ${leagueTable(state,table)}
    ${history}
    ${next?button('league-reset','Discard current season'):''}</section>`
}
function bracket(){
  const rows=ties=>ties.map(({a,b,wins})=>`<div class="tie"><b>${escape(a)}</b><span>${wins?escape(wins.join(' – ')):'v'}</span><b>${escape(b)}</b></div>`).join('')
  const roundScores=results=>results.slice().reverse().map(ties=>`<div><small>${stage(ties.length*2)} results</small>${rows(ties)}</div>`).join('')
  const {archive=[]}=state
  const history=archive.length?`<div class="cup-history">
    <h2>Tournament history</h2>
    <p>Titles · ${archive.filter(c=>c.champion==='You').length} · Completed draws · ${archive.length} (this browser)</p>
    ${archive.slice().reverse().map((c,i)=>`<details class="event-draw">
      <summary>#${archive.length-i} · ${escape(cups[c.size])} · ${escape(c.place)}</summary>
      <p>Champion · ${escape(c.champion)}</p>
      <small>${Number(c.start)} · First to ${Number(c.goal)} · CPU base ${Number(c.pace)}</small>
      ${!state.size&&openingField(c)?`<p>Face ${escape(c.results[0][0].b)} again. Same opening pairs and base difficulty, fresh rival targets. Previous results stay saved.</p>
        <button type="button" class="primary" data-action="replay-cup" data-index="${archive.length-i-1}">Replay opening draw</button>`:''}
      ${roundScores(c.results)}
    </details>`).join('')}
  </div>`:''
  if(!state.size)return `<section class="match panel">
    <small>Standalone knockout</small><h1>Tournaments</h1>
    <p>Choose your field. Lose once and you’re out. Other results are simulated. Your Irish Tour stays untouched.</p>
    <label>Competition<select id="size">${Object.entries(cups).map(([n,name])=>`<option value="${n}">${name} · ${n} players</option>`).join('')}</select></label>
    ${slider('pace','CPU base average',state.quick)}
    <p>Rivals vary by up to five points either side.</p>
    <div class="fields">${select('start','Game',[301,501],state.start)}${select('goal','First to (legs)',[1,2,3],state.goal)}</div>
    ${button('draw','Make the draw',true)}${history}${hubLink}</section>`
  const {size,players,results,start,goal,champion}=state
  const record=!champion&&cupRecord(archive,players[1].name)
  const pending=[]
  for(let i=0;i+1<players.length;i+=2)pending.push({a:players[i].name,b:players[i+1].name})
  return `<section class="match panel">
    <small>Tournaments · ${Number(start)} · First to ${Number(goal)}</small><h2>${escape(cups[size])}</h2>
    ${champion?`<div class="unlock"><small>Champion</small><h2>${escape(champion)}</h2></div>`:
    `<p>Next opponent · ${escape(players[1].name)} · Target ${Number(players[1].average)}</p>
    ${record?`<p>Previous tournaments · ${record.wins}W ${record.losses}L · Last meeting ${escape(record.last.join('–'))} (your score first)</p>`:''}
    ${button('tie','Play '+stage(players.length).toLowerCase(),true)}`}
    ${hubLink}
    ${pending.length?`<div><small>${stage(players.length)} draw</small>${rows(pending)}</div>`:''}
    ${results.length?otherWays:''}
    ${roundScores(results)}
    ${button('reset-cup',champion?'New tournament':'Discard draw')}${history}</section>`
}
function localScout(venue){
  const {name,wins,losses,last,run}=localRecord(state,venue)
  const games=localMeetings(state,venue)
  const pace=rivalScoring(games)
  const record=run?'You '+wins+'–'+losses+' '+name:'No meetings yet'
  const streak=run>1?(last?'You have':name+' has')+' won the last '+run+' meetings.':''
  return `<details class="local-scout"><summary>Scout report · ${name}</summary>
    <p>${escape(rivalStyle(name))}</p>
    <p>Recorded head-to-head · ${record}. ${streak}</p>
    ${pace?`<p>${escape(pace)}</p>${rivalBreakdown(games,name)}`:''}</details>`
}

function finances(){
  const funds=balance(state)
  const {advice,available,risk}=shortlist(state)
  return `<section class="wallet" id="career-wallet" tabindex="-1">
    <div class="row"><b>Career balance</b><span>${euros(funds)}</span></div>
    <details><summary>View transactions</summary>
      ${state.ledger.slice().reverse().map(row=>`<div class="stop"><b>${escape(row.label)}</b>${row.amount<0?'−':'+'}${euros(Math.abs(row.amount))}</div>`).join('')}
    </details>
    <p>Virtual funds only. No purchases or cash value. Fees and local wins never change your ranking.</p>
    <small>Mick · Local options</small>
    <b>${escape(advice)}</b>
    ${button('pub',state.parkedPub?'Resume the Lantern · '+Number(state.parkedPub.board.left[state.parkedPub.human])+' left':'Play the Lantern · Free')}
    ${draftNote(state.parkedPub)}
    ${visitLog(state.parkedPub)}
    <p>One leg of 301 against Jo Lane (30 average). Win ${euros(pubPrize)} without risking your balance.</p>
    ${localScout('lantern')}
    ${available?`${button('local',state.parkedLocal?'Resume '+local.title+' · Entry paid':local.title+' · '+euros(local.fee))}
    ${draftNote(state.parkedLocal)}
    ${visitLog(state.parkedLocal)}
    <p>One leg of 501 against ${local.name} (${local.average} average). Win ${euros(local.prize)} for a net gain of ${euros(local.prize-local.fee)}. Lose and the ${euros(local.fee)} fee is gone.</p>
    ${risk?'<b>This fee would leave you short of your next tour entry.</b>':''}`:''}
    ${localScout('canal')}
    <p>Local matches keep your tour date and training plan in place.</p>
  </section>`
}
function rehearsalLink({name,average}){
  return `<p class="rehearsal" ${state.hideTraining?'hidden':''}>
    <a href="/virtual.html?mode=practice501&amp;rival=${encodeURIComponent(name)}&amp;average=${Number(average)}">Practise 501 against ${escape(name)}</a>
    · One optional leg at ${Number(average)}. Your fixture and head-to-head record stay unchanged.</p>`
}
function warmUp(){
  return `<p class="warm-up" ${state.hideTraining?'hidden':''}><a href="/darts-practice.html?drill=4#standalone">Optional grouping warm-up</a> · 30 darts. Your fixture stays ready.</p>`
}
function proAction(p){
  if(p.ready)return scheduleView()+(state.plan?.length?trainingCard(state.plan[0]):button('pro','Play · '+dateLabel(p.day),true)+warmUp())
  const session=proSession(state,p)
  const next=session?dateLabel(session.day)+' · '+drills[session.id].name:dateLabel(p.day)+' · Match day'
  return `<div class="training" data-pro-week="${p.id}">
    ${button('prepare-pro','Continue · '+next,true)}
    ${session?button('skip-pro','Skip to match · '+dateLabel(p.day)):''}
  </div>`
}
function proPanel(){
  const p=pathway(state)
  if(!p)return '<p>Finish all four Irish Tour events to unlock free Qualifying School. Two wins earn a tour card.</p>'
  const stakes=proStakes(p)
  return `<section class="training" id="pro-next" tabindex="-1">
    <small>Season ${Number(state.season)} · Road to the world title</small>
    <h2>${p.title||'World champion!'}</h2>
    ${p.stage<3?`<b>Trial ${p.attempt} · ${p.wins} won · ${p.losses} lost</b>
    <p>Win twice before two losses to earn a season tour card. After two losses, retry free. Your card unlocks the Pro Masters. Win there to reach the World Championship.</p>`:
    '<b>Tour card earned · Season '+Number(state.season)+'</b>'}
    ${p.id?`
    <b>${dateLabel(p.day)} · ${escape(p.name)} · CPU target ${p.average}</b>
    <p>Free entry · 501 · First to ${p.goal} · ${p.award?'Win €'+p.award+' in virtual funds':'No prize money'}. These matches stay outside Irish Tour rankings.</p>
    <div class="pro-stakes">
      <p><b>If you win</b> · ${escape(stakes.win)}</p>
      <p><b>If you lose</b> · ${escape(stakes.loss)}</p>
    </div>
    <p class="pro-scout"><small>Mick · Scout report</small><br>${escape(proScout(state,p.name))}</p>
    ${rivalBreakdown(state.proHistory,p.name)}
    ${rehearsalLink(p)}
    ${proAction(p)}`:'<p>You won the World Championship. Start a new season to defend your title.</p>'}
    ${proRecord(p.games)}
    ${trialView(p.games,state.season)}
  </section>`
}

function trialView(games,season){
  const trials=qualifyingTrials(games,season,state.season)
  if(!trials.length)return ''
  return `<details class="trial-history">
    <summary>Qualifying School · ${trials.length} ${trials.length===1?'trial':'trials'}</summary>
    ${trials.map((trial,i)=>`<section>
      <h4>Trial ${i+1} · ${trial.status}</h4>
      <p>${trial.wins} won · ${trial.losses} lost</p>
      ${trial.scoringNote?`<p>${escape(trial.scoringNote)}</p>`:''}
      <ol>${trial.matches.map(g=>`<li>${Number.isInteger(g.day)?dateLabel(g.day)+' · ':''}${escape(g.name||'Opponent unrecorded')} · ${g.won===true?'Won':g.won===false?'Lost':'Result missing'}</li>`).join('')}</ol>
    </section>`).reverse().join('')}
  </details>`
}

function proRecord(games=[]){
  if(!games.length)return ''
  const wins=stage=>games.filter(g=>g.stage===stage&&g.won).length
  return `<details><summary>Pro record · Masters wins ${wins(3)} · World titles ${wins(5)}</summary>
    <p>Virtual prizes · ${euros(games.reduce((sum,g)=>sum+Number(g.award??0),0))}</p>
    ${games.slice().reverse().map(g=>`<p>S${Number(g.season)} · ${Number.isInteger(g.day)?dateLabel(g.day):'Date unrecorded'} · ${escape(g.title||(g.stage<3?'Qualifying School':'Pro circuit'))}<br>You ${Array.isArray(g.wins)&&g.wins.length===2?escape(g.wins.join('–')):'vs'} ${escape(g.name||'Opponent unrecorded')}${g.scoring?.visits?`<br>${(g.scoring.points/g.scoring.visits).toFixed(1)} points per visit · Best ${Number(g.scoring.high)}`:''}</p>`).join('')}
  </details>`
}
function openingCard(){
  const session=openingSession(state)
  const day=session?.day??state.matchDay
  return `<section class="training" id="opening" tabindex="-1" data-opening="${Number(state.season)}">
    <small>Mick · Manager</small>
    <h2>${tour[0]} · Invitation</h2>
    <p>${dateLabel(state.matchDay)} · ${rounds[0]} · ${euros(entryCost(state))} virtual entry</p>
    <p>Continue to see the draw. You decide on Saturday whether to pay the entry fee.</p>
    ${button('opening','Continue · '+dateLabel(day)+(session?' · Optional '+drills[session.id].name.toLowerCase():' · Match day'),true)}
    ${state.hideTraining?'':button('direct','Skip to match')}
  </section>`
}
const practiceSets=new WeakMap()
function practiceButton(points,retry=false){
  return button('finish-start',(retry?'Retry ':'Practise ')+points+' checkout')
}
function finishPanel(points){
  return checkout(points)?`<div data-finish="${Number(points)}">${practiceButton(points)}</div>`:''
}
function practiseFinish(target,action,touch){
  const root=target.closest('[data-finish]')
  if(!root)return
  if(action==='hear'||action==='detail'){
    const set=practiceSets.get(root)
    if(!set)return
    const line=action==='detail'?practiceDetailCall(set):checkoutPracticeCall(set)
    if(line)readCall(line,root.querySelector('[data-practice-note]'))
    return
  }
  stopBoard()
  const points=Number(root.dataset.finish)
  if(action==='end'){
    practiceSets.delete(root)
    root.innerHTML=practiceButton(points,root.hasAttribute('data-retry'))
  }else{
    const previous=practiceSets.get(root)
    const set=previous?practiseTurn(previous,action):finishPractice(points)
    if(!set)return
    practiceSets.set(root,set)
    const done=set.attempts.length===3
    if(done&&previous?.attempts.length===2)completed('checkout')
    const fallback=singleFallback(points,set.routes[set.index])
    root.innerHTML=`<small>Checkout practice · Unsaved</small>
      <p role="status">${practiceLine(set)}</p>
      ${done?button('finish-repeat','Try again',true):`
        <p>Start each try on ${points}. Use up to three darts and finish on a double or bull.</p>
        <p><b>${escape(set.routes[set.index])}</b></p>
        ${fallback?'<p>'+escape(fallback)+'</p>':''}
        ${set.routes.length>1?'<div class="actions">'+button('finish-back','Previous route')+button('finish-route','Another route')+'</div>':''}
        <div class="actions">${button('finish-hit','Checked out',true)}${button('finish-miss','Missed')}</div>`}
      ${globalThis.speechSynthesis&&globalThis.SpeechSynthesisUtterance?
        button('finish-hear',done?'Hear result':'Hear route')+
        (done||fallback?button('finish-detail',done?'Hear all tries':'Hear recovery'):'')+
        '<span data-practice-note role="status"></span>':''}
      ${practiceHistory(set).map(line=>`<p>${escape(line)}</p>`).join('')}
      ${set.attempts.length?button('finish-undo','Undo try'):''}
      ${button('finish-end','End practice')}`
  }
  if(touch)guardNextTap(root)
  else (root.querySelector('[data-action="finish-'+action+'"]')||root.querySelector('button')).focus()
}

function legReplay(start,leg,rival='CPU'){
  const frames=replayFrames(start,leg)
  if(!frames.length)return ''
  return `<details class="visit-log" data-replay="${escape(JSON.stringify(frames))}" data-rival="${escape(rival)}" data-index="0">
    <summary>Replay leg ${leg.number}</summary>
    <label class="preference"><input type="checkbox" data-replay-mine>My visits only</label>
    <p role="status">Visit 1 of ${frames.length} · ${escape(replayLine(frames[0],rival))}</p>
    <div class="actions">${button('prior-visit','Last visit')}${button('next-visit','Next visit',true)}</div>
    ${unfinishedChances(frames).length?button('next-chance','Next unfinished checkout'):''}
    <div data-chance></div>
  </details>`
}

// Keep unsaved practice local to each replay and visit, even on repeated scores.
const replayPractice=new WeakMap()
function seekVisit(root,delta){
  const frames=JSON.parse(root.dataset.replay)
  const chances=unfinishedChances(frames)
  const current=Number(root.dataset.index)
  const mine=root.querySelector('[data-replay-mine]').checked
  const steps=replaySteps(frames,current,mine)
  const i=delta===0?nextChance(chances,current):delta===1?steps.next:delta===-1?steps.previous:steps.index
  if(i==null)return
  stopBoard()
  const chance=chances.find(c=>c.index===i)
  const jump=root.querySelector('[data-action=next-chance]')
  if(jump)jump.hidden=!!chance&&chances.length===1
  const slot=root.querySelector('[data-chance]')
  const panels=replayPractice.get(root)??new Map()
  replayPractice.set(root,panels)
  const previous=slot.querySelector('[data-finish]')
  if(previous&&practiceSets.has(previous))panels.set(current,previous)
  else panels.delete(current)
  slot.replaceChildren()
  if(chance){
    const note=document.createElement('p')
    note.textContent=`You started this visit on ${chance.points} and left ${frames[i].you}.`
    slot.append(note)
    if(panels.has(i))slot.append(panels.get(i))
    else slot.insertAdjacentHTML('beforeend',finishPanel(chance.points))
  }
  if(jump?.hidden&&delta===0)root.querySelector('[data-action=finish-start]')?.focus()
  root.dataset.index=i
  const {position,count}=replaySteps(frames,i,mine)
  root.querySelector('[role=status]').textContent=(mine?'Your visit ':'Visit ')+(position+1)+' of '+count+' · '+replayLine(frames[i],root.dataset.rival)
  root.querySelector('[data-action=prior-visit]').textContent=position?'Previous':'Last visit'
  root.querySelector('[data-action=next-visit]').textContent=position===count-1?'Restart':'Next visit'
}

function checkoutPanel(card){
  const report=checkoutReport(card)
  if(!report)return ''
  const {retry,retries=[]}=report
  const target=({points,count})=>`<p>${points} left at the start of ${count} unfinished ${count===1?'visit':'visits'}.</p>
    <div data-finish="${points}" data-retry>${practiceButton(points,true)}</div>`
  return `<section class="training">
    <small>Checkouts · Visits starting on a finish</small>
    <p>${checkoutSummary(report)}</p>
    <details><summary>Compare scoring</summary>
      ${report.scoring.map(line=>'<p>'+escape(line).replace('\n','<br>')+'</p>').join('')}
    </details>
    ${retry?target(retry):''}
    ${retries.length>1?`<details><summary>More unfinished checkouts · ${retries.length-1}</summary>
      ${retries.slice(1).map(target).join('')}</details>`:''}
  </section>`
}

function quickComparison(card){
  if(practice501||careerMode||leagueMode||cupMode)return ''
  const form=quickForm(state.quickHistory||[],card)
  if(!form)return ''
  return `<div class="stop"><small>Same format and CPU target · Last 10 matches</small>
    <p>Won ${form.wins} of ${form.count} · ${form.average} points per visit</p>
    ${form.best===null?'':`<p>Best winning leg · ${form.best} visits</p>`}
    <p>Oldest to latest · ${form.trend.join(' → ')}</p></div>`
}

function quickCard(card){
  if(!card?.legs)return '<p>Leg details unavailable in this save.</p>'
  const {start,goal,average,legs,wins,rival}=card
  const stats=cardStats(card)
  return `<div class="quick-card">
    <small>${start??'—'} · First to ${goal??'—'} · ${escape(rival||'CPU')} target ${average??'—'}</small>
    ${stats?`<p>Your scoring · ${stats.average} per visit · High ${stats.high} · Best checkout ${stats.finish||'—'}</p>`:'<p>Incomplete scorecard · Match averages unavailable.</p>'}
    ${checkoutPanel({start,legs,wins})}
    ${legs.map(l=>{
      const line=legSummary(start,l,rival||'CPU')
      return `<div class="stop"><b>Leg ${l.number??'—'}</b>${escape(line.finish)}</div>
        ${line.scoring?'<p>'+escape(line.scoring)+'</p>':''}${finishPanel(l.finish)}${legReplay(start,l,rival)}`
    }).join('')}
  </div>`
}

function completedLegs({start,goal,average,wins,quickLegs:legs}){
  if(!legs?.length||!checkoutReport({start,wins,legs}))return ''
  return `<details class="completed-legs">
    <summary>Review completed legs · ${legs.length}</summary>
    <p>Completed legs only</p>
    ${quickCard({start,goal,average,wins,legs})}
  </details>`
}

function repeatButton(card,index){
  const format=repeatFormat(card,practice501)
  if(!format)return ''
  const label=practice501?'Practise again · '+format.name+' · '+format.average:
    'Play again · '+format.start+' · First to '+format.goal+' · CPU '+format.average
  const play=(text,delta)=>`<button type="button" data-action="repeat-format" data-index="${index}" data-delta="${delta}">${escape(text)}</button>`
  if(practice501&&!format.rehearsal)return play(label,0)
  const alternatives=[-5,5].map(delta=>{
    const next=repeatFormat(card,practice501,delta)
    const pace=practice501?(delta<0?'Slower':'Faster'):(delta<0?'Easier':'Harder')
    return next?play(pace+' · CPU '+next.average,delta):''
  }).join('')
  return play(label,0)+'<div class="actions">'+alternatives+'</div>'
}

function recentQuick(){
  const cards=state.quickHistory||[]
  if(!cards.length)return ''
  return `<section class="cup-entry quick-history"><small>Last 10 ${practice501?'practice legs':'Quick Matches'} · This browser</small>
    ${cards.map((card,i)=>`<details><summary>${i===0?'Latest · ':''}You ${escape(card.wins.join('–'))} ${escape(card.rival||'CPU')} · ${card.start??'—'} game</summary>
      ${quickCard(card)}${quickComparison(card)}${repeatButton(card,i)}</details>`).join('')}
  </section>`
}

const practiceReturn='<a href="/darts-practice.html?from=practice501#standalone">Guided drills</a> · <a href="/virtual.html?mode=career">Return to Career Mode</a>'
function practiceComparison(average,rival){
  const form=practiceForm(state.quickHistory||[],average,rival)
  const opponent=escape(rival||'CPU')+' '+Number(average)
  if(!form)return `<p>No recent practice legs against ${opponent}. Play one to set a benchmark.</p>`
  const {wins,count,best,trend}=form
  return `<p>Against ${opponent} · ${wins} win${wins===1?'':'s'} in ${count} recent leg${count===1?'':'s'}${best?' · Best win in '+best+' visits':''}</p>
    <p>Your average · ${form.average} points per visit</p>
    ${trend.length>1?`<p>Last ${trend.length} leg averages · Oldest first<br>${trend.join(' → ')}</p>`:''}`
}
function practiceView(){
  const result=state.result
  const comparison=practiceResult(result)
  const rematch=repeatFormat(result?.card,true)
  const different=rematch?.rehearsal&&(rematch.name!==rehearsal?.name||rematch.average!==rehearsal?.average)
  return `<section class="match panel">
    <small>Train · Competitive 501</small>
    <h1>${result?(result.won?'Last leg won':'Last leg lost'):'Race to zero'}</h1>
    ${comparison?`<p>${escape(comparison)}</p>`:''}
    ${different?button('practice-rematch','Rematch · '+escape(rematch.name)+' · Target '+rematch.average,true):''}
    ${result?quickCard(result.card):'<p>One leg of 501. You throw first. Finish on a double or bull before the CPU checks out.</p>'}
    ${rehearsal?`<h2>${escape(rehearsal.name)} · Target ${rehearsal.average}</h2>
      <p>${escape(rivalStyle(rehearsal.name))}</p>
      ${button('practice-leg','Play practice leg against '+escape(rehearsal.name),true)}
      <a href="/virtual.html?mode=practice501">Choose a different CPU average</a>`:
      slider('pace','CPU average',state.quick)+button('practice-leg',result?'Play another leg':'Start practice leg',true)}
    <div id="practice-form" role="status">${practiceComparison(rehearsal?.average??state.quick,rehearsal?.name)}</div>
    <p>Practice only · Your last ten legs stay in this browser. Career and Quick Match saves stay separate.</p>
    <div>${practiceReturn}</div>
    ${recentQuick()}
  </section>`
}

function tourMatchDay(next){
  const {round,results,target}=state
  const fee=entryCost(state)
  const funds=balance(state)
  const short=fee>funds
  const prize=round===2?'Champion':'Minimum after a win'
  return `<section class="training match-day" aria-label="Irish Tour match day">
    <small>Match day · 501 · First to 2 legs</small>
    ${target||short?'':slider('base','Tour base average',tourPace(state))+
      '<p>Your choice saves as a draft until you enter. Entry locks it for this tour. Rivals range from 3 below to 9 above it.</p>'}
    ${!target&&short?'':`<b aria-live="polite">${escape(next.name)} · Target average <span id="tour-average">${Number(next.average)}</span></b>`}
    <p>Virtual balance · ${euros(funds)}<br>${fee?'Entry fee · '+euros(fee):'Entry paid · No further fee'}</p>
    <p>Prize if you lose · ${euros(prizes[round])}<br>${prize} · ${euros(prizes[round+1])}</p>
    ${round===0?'<p>One virtual prize per event. Runner-up €500 · Winner €1,000. No cash value.</p>':''}
    ${short?`<p>${escape(shortlist(state).advice)}</p>${button('pub-help','Find a free match',true)}`:
      button('career',fee?'Enter '+tour[results.length]+' · '+euros(fee):'Play '+rounds[round].toLowerCase(),true)}
    ${warmUp()}
  </section>`
}

function home(){
  const session=state.plan?.[0]
  const {results,round,target,season,titles}=state
  const event=results.length
  const complete=event===tour.length
  const next=fixture(event,round,tourPace(state))
  const exhibition=state.inbox?.find(m=>m.exhibition&&m.fixtureKey===[season,event,round].join('-'))
  return `<div class="hero"><small>${careerMode?'Career Mode':'Standalone · Quick Match'}</small>
    <h1>OcheCrew <span>Virtual</span></h1>
    <h2>Real darts. Virtual opponents. Your career.</h2>
    <p>Throw at your own board. Enter each visit and your rival throws back.</p></div>
    ${careerMode?'<div class="career">':`<div class="grid">
    <article><small>Play now</small><h2>Quick Match</h2>
    <p>Choose a rival’s target average. Expect streaks, missed doubles and the odd big finish.</p>
    ${slider('pace','CPU average',state.quick)}
    <div class="fields">${select('start','Game',[301,501],state.start)}${select('goal','First to (legs)',[1,2,3,5],state.goal)}</div>
    <p>Straight in · Double out<br>You start, then alternate each leg.</p>
    ${button('quick','Start quick match',true)}
    ${recentQuick()}
    <div class="cup-entry"><small>Standalone knockout</small><h2>${cupLink}</h2>
    <p>Choose a 4, 8 or 16-player draw or resume your saved bracket.</p></div>
    <div class="cup-entry"><small>Full season</small><h2>${leagueLink}</h2>
    <p>Face seven rivals, follow the weekly results and climb the table.</p></div></article>
    <article>
      <div class="banner">${cup}<small>Irish Tour</small><h2>Career Mode</h2></div>
      <p>Start on the local circuit and earn your tour card. Follow your rivals, collect trophies and chase the world title.</p>
      <p>Sign in with your free OcheCrew account to save your progress across devices. Ages 18+.</p>
      <a class="career-link" href="/virtual.html?mode=career">Open Career Mode →</a>
      <a href="/player.html?virtual=1#register">Create a free account</a>
    </article></div>
    ${otherWays}`}
    ${careerMode?`<article>
    <div class="banner">${cup}<small>Career Mode · Season ${escape(season)}</small><h2>Irish Tour</h2>
    <b>€${results.reduce((sum,r)=>sum+prizes[Number(r)],0)} virtual · ${Number(titles)} lifetime Irish Tour titles</b></div>
    <b class="today">Today · ${dateLabel(state.openingDay??session?.day??state.matchDay??0)}</b>
    ${session&&!state.match?'<div id="pending-training" tabindex="-1" hidden></div>':''}
    <div class="actions">${button('ranks','World Rankings')}${button('room','Trophy Room')}</div>
    ${inboxView()}
    ${state.match?`<p>Paused · Legs ${escape(state.match.wins.join('–'))} · First to ${Number(state.match.goal)}<br>
    You have ${Number(state.match.board.left[state.match.human])} left. ${escape(state.match.name)} has ${Number(state.match.board.left[1-state.match.human])} left.
    ${state.match.board.left.includes(0)?'Resume to review the finish.':'Your throw when you resume.'}</p>
    ${draftNote(state.match,readVisitDraft(state))}
    ${button('resume','Resume match',true)}
    ${visitLog(state.match)}
    ${routeView()}
    ${trainingRecord()}`:`
    ${state.openingDay!=null?openingCard():`
    ${!complete?`<b id="career-next" tabindex="-1">Next fixture · ${tour[event]} · ${rounds[round]} vs ${next.name} · ${dateLabel(state.matchDay||0)}</b>
    ${session?'':tourMatchDay(next)}
    ${routeView()}
    <details><summary>Scout report · ${next.name}</summary>
      <p>${escape(rivalStyle(next.name))}</p>
      <p>${escape(rivalry(state,next.name))}</p>
      ${rivalBreakdown(state.history,next.name)}
      ${rivalFormView(next.name)}
      ${target||(!session&&entryCost(state)<=balance(state))?rehearsalLink(next):''}
      ${exhibition?`<p><small>Recent form · ${dateLabel(exhibition.day)}</small><br>${escape(exhibition.body)}</p>`:''}
    </details>`:''}
    ${complete?proPanel():scheduleView()+(session?trainingCard(session):'')}
    ${complete?'':`<p>${session?'Complete or skip training to advance to your next date.':'Play your tour fixture and choose Continue after the result to advance the calendar. The Lantern is an optional pub game and keeps the same date.'}</p>`}
    <div>${tour.map((name,i)=>`<div class="stop ${i===event?'current':i>event?'muted':''}"><i>0${i+1}</i><b>${name}</b>${i===event?rounds[round]:i>event?'Locked':['Last 8','Last 4','Runner-up','🏆 Winner'][results[i]]}</div>`).join('')}</div>
    ${!complete?proPanel():''}
    ${trainingRecord()}
    ${complete?`<h2>Irish Tour complete</h2><p>You won ${results.filter(n=>n===3).length} of 4 cups. Keep your titles and choose a new pace next season.</p>${button('season','Start next season')}`:''}
    `}
    <label class="preference"><input type="checkbox" id="hideTraining" ${state.hideTraining?'checked':''}>Hide future training prompts</label>
    ${finances()}`}
    </article></div>`:''}`
}
function visitLog(m,active=false){
  if(!m?.board.visits?.length)return ''
  const editable=active&&!m.board.left.includes(0)
  const rows=legHistory(m)
  const scoring=legComparison(m)
  return `<details class="visit-log">
    <summary>Leg ${Number(m.wins[0])+Number(m.wins[1])+1} · Visit history (${rows.length})</summary>
    ${scoring?`<details><summary>Compare this leg</summary>
      ${scoring.map(line=>'<p>'+escape(line).replace('\n','<br>')+'</p>').join('')}
    </details>`:''}
    ${rows.length>1?'<label class="preference"><input type="checkbox" data-my-visits>My visits only</label>':''}
    <small>Latest first · ${Number(m.start)} start · <span data-visit-count aria-live="polite">Showing ${rows.length} of ${rows.length}</span></small>
    ${rows.map((r,i)=>`<div class="stop" ${r.player?'':'data-opponent-visit'}><b>${rows.length-i} · ${r.player?'You':escape(m.name)}</b>
      <span>${Number(r.points)} scored</span><i>${r.left===0?'Checked out':Number(r.left)+' left'}</i></div>
      ${r.player&&editable?`<button type="button" data-action="edit-visit" data-index="${rows.length-i-1}">Edit visit ${rows.length-i}</button>`:''}`).join('')}
    ${editable?'<div id="visit-edit"></div>':''}
  </details>`
}

function editPreview(field){
  const panel=field.parentElement
  const result=visitEdit(state.match,Number(panel.dataset.index),field.value,panel.dataset.mode==='left')
  const byLeft=panel.dataset.mode==='left'
  panel.querySelector('[data-action=toggle-correction]').textContent=result.alternate!=null
    ? 'Switch to '+result.alternate+(byLeft?' scored':' left')
    : byLeft?'Enter score instead':'Enter points left instead'
  panel.querySelector('[role=status]').textContent=result.label
  panel.querySelector('[data-action=apply-visit]').disabled=!result.match
  return result.match
}

function draftNote(match,entry){
  const note=pausedPreview(match,entry)
  return note?'<p>'+escape(note)+'</p>':''
}

let boardSpeech
function stopBoard(){
  if(!boardSpeech)return
  boardSpeech=null
  speechSynthesis.cancel()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopBoard()})
window.addEventListener('pagehide',stopBoard)

function hearBoard(m,recovery=false){
  if(!m||document.hidden)return
  const note=game.querySelector('#board-voice')
  if(!note)return
  const route=selectedFinish(m,(careerMode?careerCheckout(state)?.route:null)??checkout(m.board.left[m.human]))
  const line=recovery?recoveryCall(m.board.left[m.human],route):boardCall(m,route)
  if(line)readCall(line,note)
}

function readCall(text,note){
  if(!note||document.hidden)return
  note.textContent=''
  try{
    stopBoard()
    const line=new SpeechSynthesisUtterance(text)
    boardSpeech=line
    line.lang='en-GB'
    line.onend=()=>{if(boardSpeech===line)boardSpeech=null}
    line.onerror=()=>{if(boardSpeech===line)note.textContent='Speech unavailable. Check your device voice settings.'}
    speechSynthesis.speak(line)
  }catch{note.textContent='Speech unavailable. Check your device voice settings.'}
}

function visitButtons(m,locked,calculating){
  const remaining=m.board.left[m.human]
  const repeat=repeatTotal(m)
  const fill=(points,label)=>`<button type="button" data-action="fill-visit" data-total="${points}" ${locked?'disabled':''} aria-label="Fill ${label}">${label}</button>`
  if(calculating){
    const leaves=balanceShortcuts(m.board)
    return leaves.length?`<div class="visit-fills">${leaves.map(n=>fill(n,n+' left')).join('')}</div>`:''
  }
  return `<div class="visit-fills">
    ${visitShortcuts(remaining).map(n=>fill(n,n===remaining?'Out '+n:n)).join('')}
    ${repeat==null?'':fill(repeat,'Repeat last · '+repeat)}
  </div>`
}

function visitFields(m,{total='',left}={}){
  const calculating=left!=null
  const value=calculating?left:total
  return `<label>${calculating?'Points left after your throw':'Visit total · Finish on a double or bull'}
    <input type="text" name="${calculating?'left':'points'}" value="${escape(value)}" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="0–${calculating?m.board.left[m.human]:180}"></label>
    ${visitButtons(m,!!value,calculating)}
    <p role="status" id="visit-preview"></p><p role="alert"></p>
    <div class="actions"><button class="primary">${calculating?'Fill total':'Score'}</button>
      ${button('zero','Bust / 0')}${calculating?button('cancel-left','Cancel'):''}</div>
    ${calculating?'':`<button type="button" data-action="enter-left" ${total?'disabled':''}>Enter points left</button>`}`
}

function showFallback(){
  const hint=game.querySelector('#single-fallback')
  if(hint)hint.hidden=!hint.textContent||!!game.querySelector('input[name=left]')||!!game.querySelector('input[name=points]')?.value
  const recovery=game.querySelector('#recovery-control')
  if(recovery)recovery.hidden=!hint||hint.hidden
}

function previewField(field,filled=false){
  field.dataset.filled=filled?field.value:''
  showFallback()
  const form=field.form
  game.querySelector('#visit-edit')?.replaceChildren()
  game.querySelectorAll('[data-action=undo],[data-action=redo],[data-action=undo-correction],[data-action=edit-visit]').forEach(control=>{
    control.disabled=field.name==='left'||!!field.value
  })
  const convert=form.querySelector('[data-action=enter-left]')
  if(convert){
    const option=!filled&&balanceConversion(state.match.board,field.value)
    convert.disabled=!!field.value&&!option
    convert.textContent=filled?field.value+' scored':option?.label||'Enter points left'
  }
  form.querySelectorAll('[data-total]').forEach(b=>b.disabled=!!field.value)
  form.querySelector('[role=alert]').textContent=''
  const note=form.querySelector('#visit-preview')
  const calculating=field.name==='left'
  try{
    note.textContent=field.value?(calculating?balanceDraft:previewVisit)(state.match.board,field.value).label:
      calculating?'Fill total prepares the score for review. Use Bust / 0 for a bust.':''
  }catch(error){note.textContent=error.message}
}

function changeEntry(form,draft){
  form.innerHTML=visitFields(state.match,draft)
  const field=form.querySelector('input')
  previewField(field,draft.total!=null)
  field.focus()
}

function matchView(m){
  const {board,human,wins}=m
  const winner=board.left.indexOf(0)
  const hint=careerMode?careerCheckout(state):null
  const scoring=careerMode?scoringReminder(state):''
  const suggested=hint?.route??checkout(board.left[human])
  const route=selectedFinish(m,suggested)
  const fallback=winner<0?(route?singleFallback(board.left[human],route):setupHint(board.left[human])):''
  const options=winner<0?finishOptions(board.left[human],suggested):[]
  const benchmark=practice501?practiceBenchmark(state.quickHistory,m):''
  const players=['You',escape(m.name)]
  return `<section class="match panel">
    <small>${practice501?'Practice · Competitive 501':m.pro?escape(m.title):m.local?local.title:m.pub?'The Lantern · Free pub match':leagueMode?'League · Week '+(state.results.length+1):cupMode?stage(state.players.length):m.career?tour[state.results.length]+' · '+rounds[state.round]:'Quick match'} · First to ${Number(m.goal)}</small>
    ${rehearsal&&m.name!==rehearsal.name?`<p>Practice leg in progress. Finish it or discard it before practising against ${escape(rehearsal.name)}.</p>`:''}
    <div class="row"><b>Leg ${Number(wins[0])+Number(wins[1])+1} · ${Number(wins[0])} – ${Number(wins[1])}</b><p>CPU target ${Number(m.average)}</p></div>
    ${benchmark?`<p>${benchmark}</p>`:''}
    <div class="scores">${players.map((name,i)=>{
      const side=i===0?human:1-human
      const finish=winner<0?finishWindow(board.left[side]):''
      const stats=visitStats(board.visits,side)
      const last=board.visits.filter((_,j)=>j%2===side).at(-1)
      return `<div><b>${name}</b><strong>${Number(board.left[side])}</strong><p>${finish?finish+'<br>':''}Last ${escape(last??'—')}<br>${stats.average} / visit</p></div>`
    }).join('')}</div>
    <b id="turn-status" role="status">${winner>=0?(winner===human?'You win the leg!':players[1]+' wins the leg'):'Your throw'+(route?' · '+route:'')}</b>
    ${(route||fallback)&&winner<0?`<p id="single-fallback" ${fallback?'':'hidden'}>${escape(fallback)}</p>`:''}
    ${scoring?'<p class="scoring-practice">'+escape(scoring)+'</p>':''}
    ${hint?.note?`<p class="checkout-practice" ${route!==suggested?'hidden':''}>${escape(hint.note)}</p>`:''}
    ${options.length>1?`<label>Checkout route · This visit only
      <select id="finish-choice">${options.map((option,i)=>`<option value="${escape(option)}" ${route===option?'selected':''}>${i?'':'Suggested · '}${escape(option)}</option>`).join('')}</select></label>`:''}
    ${winner>=0?button('accept',wins[winner===human?0:1]+1===m.goal?'Confirm match result':'Next leg',true):`
      <form>${visitFields(m,readVisitDraft(state))}</form>`}
    ${globalThis.speechSynthesis&&globalThis.SpeechSynthesisUtterance?button('hear-board','Hear board')+(route&&winner<0?'<span id="recovery-control" hidden>'+button('hear-recovery','Hear recovery')+'</span>':'')+'<span id="board-voice" role="status"></span>':''}
    ${practice501?practiceReturn:careerMode?button('pause','Pause · Career & Inbox'):'<a href="/virtual.html?mode=career">Career Mode & Inbox</a>'}
    ${correctionUndoLabel(m)?button('undo-correction',correctionUndoLabel(m)):''}
    ${m.previous||canRedoVisit(m)?`<p>${escape(correctionLine(m)).replace('\n','<br>')}</p>
      <div class="actions">${m.previous?button('undo','Undo visit'):''}${canRedoVisit(m)?button('redo','Redo visit'):''}</div>`:''}
    ${button('leave','Abandon match')}
    ${visitLog(m,true)}
    ${completedLegs(m)}
    <p>Undo steps back one turn at a time in this leg. Redo restores both until you score again or reload. Close the page to resume here later.</p>
    ${practice501||cupMode||leagueMode?hubLink:cupLink+leagueLink}
    </section>`
}
function matchReview(form){
  if(!form||!Number.isInteger(form.drillId)||!drills[form.drillId])return ''
  return `<section class="training"><small>Mick · Match review</small><p>${escape(form.body)}</p>
    <a href="/darts-practice.html?drill=${form.drillId}#standalone">Optional practice · ${drills[form.drillId].name}</a></section>
    <a href="/virtual.html?mode=practice501">Train under pressure · Competitive 501</a>`
}
function proResultNext(){
  const p=pathway(state)
  if(!p?.id||p.ready)return ''
  return `<section class="training result-next">
    <small>Next fixture · ${dateLabel(p.day)}</small>
    <h2>${escape(p.title)} · ${escape(p.name)}</h2>
    <p>Free entry · 501 · First to ${p.goal}. You choose when to start.</p>
    ${proAction(p)}
  </section>`
}
function finalLegPractice(result){
  if(state.hideTraining)return ''
  const points=careerFinish(result)
  if(!points)return ''
  return `<section class="training"><small>Mick · Final leg practice</small>
    <p>Try this finish from the last leg three times. Optional and unsaved. Your date and training plan stay the same.</p>
    ${finishPanel(points)}</section>`
}

function summary(r){
  if(r.pro)return `<section class="match panel"><small>Virtual News · ${dateLabel(state.matchDay)}</small>
    <h2>${escape(r.title)}</h2><p>${escape(r.body)}</p>
    <b>Career balance · ${euros(balance(state))}</b>
    ${r.unlocks?.length?`<div class="unlock"><small>Badge unlocked</small><b>${escape(r.unlocks.join(' · '))}</b></div>`:''}
    ${button('room','Trophy Room')}
    ${proResultNext()}
    ${button('home','Return to career',!pathway(state)?.id)}
    ${finalLegPractice(r)}
    ${matchReview(r.form)}
    ${otherWays}</section>`
  const career=r.event!==undefined
  const form=career?formReport(state,r):r.pub?r.form:null
  const calendar=scheduleTraining(state)
  const invitation=qualifyingInvitation(state)
  const upcoming=career&&state.results.length<tour.length
  const session=upcoming&&calendar.plan[0]
  const nextDay=session?.day??calendar.matchDay
  const preview=invitation?`<section class="training result-next">
    <small>Mick · Manager</small>
    <h2>${escape(invitation.title)}</h2>
    <p>${escape(invitation.body)}</p>
  </section>`:upcoming?`<section class="training result-next">
    <small>Next fixture · ${dateLabel(calendar.matchDay)}</small>
    <h2>${tour[state.results.length]} · ${rounds[state.round]}</h2>
    <p>You vs ${escape(fixture(state.results.length,state.round,state.target).name)} · ${state.round===0?'Choose whether to enter on match day.':'Entry paid.'}</p>
    ${session?`<p>${calendar.plan.length===1?'One optional session':'Three optional sessions'}. Skip without penalty or keep your training plan.</p>`:''}
  </section>`:''
  const waiting=r.pub&&state.plan?.[0]
  const draft=waiting&&pendingTraining(waiting)
  const label=waiting?'Return to '+drills[waiting.id].name+' · '+dateLabel(waiting.day):
    r.pub?'Return to tour':!career?'Play again':invitation?'View Qualifying School':state.results.length===tour.length?'View tour':
    'Continue · '+dateLabel(nextDay)+(session?' · '+drills[session.id].name:' · Match day')
  const review=career&&halfwayReview(state)
  const trophy=career&&r.won&&r.round===2
  return `<section class="match panel"><small>${r.local?local.title:r.pub?'The Lantern':career?tour[r.event]+' · '+rounds[r.round]:'Quick match'}</small>
    <h1>${trophy?'🏆 Champion!':r.won?'You won!':'Defeat'}</h1>
    <h2>You ${Number(r.wins[0])} – ${Number(r.wins[1])} ${escape(r.name)}</h2>
    <p>${r.pub?(r.won?'Virtual prize · '+euros(r.local?local.prize:pubPrize):r.local?'Entry fee spent. The Lantern is free to play.':'No entry fee lost. Try again anytime.'):career?(r.award?'€'+Number(r.award)+' added to your virtual earnings.':'Through to the '+rounds[state.round].toLowerCase()+'!'):'Match complete'}</p>
    ${career?`<p>${escape(reaction(state,r))}</p>`:''}
    ${career||r.pub?`<b>Career balance · ${euros(balance(state))}</b>`:''}
    ${review?`<section class="training halfway"><small>Mick · ${dateLabel(review.day)}</small>
      <h2>${escape(review.title)}</h2><p>${escape(review.body)}</p></section>`:''}
    ${career&&r.award?drawView({season:state.season,event:r.event}):''}
    ${career&&r.award?button('ranks','World Rankings · #'+rankings(state).player.rank):''}
    ${career&&r.unlocks?.length?`<div class="unlock"><small>Badge unlocked</small><b>${escape(r.unlocks.join(' · '))}</b></div>`:''}
    ${!careerMode&&r.card?quickCard(r.card)+quickComparison(r.card):''}
    ${preview}
    ${draft?`<p class="waiting-drill">Training in progress<br>${[draft.guide,draft.manual].filter(Boolean).map(escape).join('<br>')}</p>`:''}
    ${button('home',label,true)}
    ${session?button('skip-gap','Skip to match · '+dateLabel(calendar.matchDay)):''}
    ${finalLegPractice(r)}
    ${matchReview(form)}
    ${!careerMode?'<a href="/virtual.html?mode=career">Sign in to start a career →</a>':''}
    ${otherWays}</section>`
}
function showRecord(view){
  if(!careerMode||!upload||game.inert)return
  game.querySelector('dialog')?.remove()
  game.insertAdjacentHTML('beforeend',view==='ranks'?rankingView():trophyRoom())
  const room=game.querySelector('dialog')
  // Build archived brackets on demand, even for careers spanning many seasons.
  for(const draw of room.querySelectorAll('.event-draw[data-season]')){
    draw.ontoggle=()=>{
      if(!draw.open)return
      const {season,event,place}=draw.dataset
      draw.insertAdjacentHTML('beforeend',drawBody(Number(season),Number(event),Number(place)))
      draw.ontoggle=null
    }
  }
  room.onclose=()=>room.remove()
  room.showModal()
}

for(const link of destinations.querySelectorAll('a')){
  const target=new URL(link.href).searchParams
  if(!link.dataset.view&&target.get('mode')===mode)link.setAttribute('aria-current','page')
  if(careerMode&&link.dataset.view)link.addEventListener('click',e=>{
    if(!upload||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
    e.preventDefault()
    showRecord(link.dataset.view)
  })
}

function render(){
  stopBoard()
  game.querySelector('.guided')?.stopTrainingVoice?.()
  if(conflict){
    game.innerHTML=`<section role="alert"><h2>Game changed elsewhere</h2>
      <p>This action was not saved. Reload to open the latest game in this browser.</p>
      ${button('reload-game','Reload latest game',true)}
      ${hasGameProgress(state)?`<p>Or keep your position from before this action. Temporary progress ends when you leave or reload.</p>
        ${button('keep-local','Play without saving')}`:''}</section>`
    const reload=game.querySelector('[data-action=reload-game]')
    reload.onclick=()=>location.reload()
    const keep=game.querySelector('[data-action=keep-local]')
    if(keep)keep.onclick=()=>{
      temporary=true
      conflict=false
      guardGame(true)
      document.querySelector('#save').textContent='The newer browser save is untouched.'
      render()
    }
    reload.focus()
    return
  }
  destinations.open=!mode&&!state.match&&!state.result
  game.innerHTML=state.match&&!(careerMode&&state.paused)?matchView(state.match):practice501?practiceView():leagueMode?leagueView():cupMode?bracket():state.result?summary(state.result):home()
  if(temporary)game.insertAdjacentHTML('afterbegin','<p role="status">Temporary game · Progress ends when you leave or reload.</p>')
  const more=game.querySelector('#mail-more')
  if(more){
    updateInbox()
    more.onclick=()=>updateInbox(true)
  }
  const visitField=game.querySelector('.match form input')
  if(visitField)previewField(visitField,readVisitDraft(state).filled)
  const root=game.querySelector('.guided')
  if(root){
    const session=state.plan[0]
    updateTrainingOptions()
    guide(root,session.id,session.attempts,attempts=>{
      persist({...state,plan:[{...state.plan[0],attempts},...state.plan.slice(1)]})
      updateTrainingOptions()
    },score=>advance(root,'log',score,true),saveTrainingLabel,careerTargets(state,session.id))
  }
}
function score(raw,zero=false){
  const field=game.querySelector('.match form input')
  if(zero){
    const m=state.match
    const balance=field.name==='left'?field.value:null
    const prompt=bustPrompt(balance===null?field.value:'',m.board.left[m.human],balance)
    if(!confirm(prompt.label)){
      field.focus()
      return
    }
  }
  try{
    const match=play(state.match,raw,draft=>{
      const question=visitQuestion(state.match.board,draft,field.value)
      return !question||confirm(question)
    })
    if(match!==state.match)save(clearVisitDraft({...state,match:clearFinish(match)}))
  }catch(error){game.querySelector('[role=alert]').textContent=error.message}
  game.querySelector('input')?.focus()
}
game.oninput=e=>{
  if(e.target.name==='replacement')return editPreview(e.target)
  if(['points','left'].includes(e.target.name))previewField(e.target)
  if(e.target.name==='hits'){
    const day=Number(e.target.closest('[data-day]').dataset.day)
    const next=draftTraining(state,day,Number(e.target.dataset.id),e.target.valueAsNumber)
    if(next!==state)persist(next)
    updateTrainingOptions()
  }
  if(e.target.id==='base'){
    const rival=fixture(state.results.length,state.round,e.target.valueAsNumber)
    game.querySelector('#tour-average').textContent=rival.average
    const practice=game.querySelector('.rehearsal')
    if(practice)practice.outerHTML=rehearsalLink(rival)
  }
  if(e.target.id==='mail-search')updateInbox()
  if(practice501&&e.target.id==='pace'){
    game.querySelector('#practice-form').innerHTML=practiceComparison(e.target.valueAsNumber)
  }
  if(e.target.type==='range')e.target.previousElementSibling.value=e.target.value
}
game.onchange=e=>{
  if(e.target.hasAttribute('data-replay-mine'))return seekVisit(e.target.closest('[data-replay]'))
  if(e.target.matches('[data-my-visits]')){
    const log=e.target.closest('.visit-log')
    const opponents=log.querySelectorAll('[data-opponent-visit]')
    const total=log.querySelectorAll('.stop').length
    for(const row of opponents)row.hidden=e.target.checked
    log.querySelector('[data-visit-count]').textContent='Showing '+(e.target.checked?total-opponents.length:total)+' of '+total
    return
  }
  if(e.target.id==='finish-choice'){
    const m=state.match
    const suggested=(careerMode?careerCheckout(state)?.route:null)??checkout(m.board.left[m.human])
    const match=chooseFinish(m,suggested,e.target.value)
    if(match===m)return
    stopBoard()
    // The restored draft may have been edited or cleared since resume.
    const field=game.querySelector('.match form input[name=points],.match form input[name=left]')
    const next=writeVisitDraft({...state,match},field?.name==='points'?field.value:undefined,
      field?.name==='left'?field.value:undefined,!!field?.value&&field.dataset.filled===field.value)
    if(persist(next)===false)return
    game.querySelector('#turn-status').textContent='Your throw · '+e.target.value
    const fallback=game.querySelector('#single-fallback')
    fallback.textContent=singleFallback(m.board.left[m.human],e.target.value)
    showFallback()
    const note=game.querySelector('.checkout-practice')
    if(note)note.hidden=e.target.value!==suggested
    return
  }
  if(e.target.id==='base'){
    const next=draftPace(state,e.target.valueAsNumber)
    if(next!==state)persist(next)
  }
  if(e.target.id==='compare-rival'){
    game.querySelector('#rival-prizes').innerHTML=comparisonView(rankings(state),e.target.value)
  }
  if(e.target.id==='mail-filter')updateInbox()
  if(e.target.id==='hideTraining'){
    persist({...state,hideTraining:e.target.checked})
    for(const prompt of game.querySelectorAll('.warm-up,.rehearsal'))prompt.hidden=state.hideTraining
    if(state.openingDay!=null)game.querySelector('[data-opening]').outerHTML=openingCard()
    const upcoming=game.querySelector('#training-next')
    if(upcoming){
      upcoming.innerHTML=trainingNext()
      for(const saveButton of game.querySelectorAll('#drill button,.guided [data-drill="finish"]')){
        saveButton.textContent=saveTrainingLabel()
      }
      game.querySelector('.fixture-plan').outerHTML=scheduleView()
      updateTrainingOptions()
    }
    const week=game.querySelector('[data-pro-week]')
    if(week)week.outerHTML=proAction(pathway(state))
  }
}
function saveDecision(next){
  if(next===state)return
  save(next)
  guardNextTap(game)
}

function advance(el,choice,score,guided=false){
  const next=reviewTraining(state,Number(el.closest('[data-day]').dataset.day),choice,score,guided)
  if(next!==state){
    if(choice==='log'||choice==='done')completed(guided?'training':'reported')
    saveDecision(next)
    if(choice==='log'||choice==='done'){
      const mail=game.querySelector('.mail')
      mail.open=true
      mail.querySelector('summary').focus({preventScroll:true})
    }
    game.querySelector('.banner').scrollIntoView()
  }
}
game.onsubmit=e=>{
  e.preventDefault()
  if(e.target.id==='drill')return advance(e.target,'log',e.target.elements.hits.valueAsNumber)
  const left=e.target.elements.left
  if(left){
    if(isBustBalance(left.value,state.match.board.left[state.match.human]))return score('0',true)
    try{changeEntry(e.target,balanceDraft(state.match.board,left.value));guardNextTap(e.target)}
    catch(error){e.target.querySelector('[role=alert]').textContent=error.message}
    return
  }
  score(e.target.elements.points.value.trim())
}
game.onclick=e=>{
  const action=e.target.dataset.action
  const m=state.match
  const value=id=>Number(document.getElementById(id).value)
  if(careerMode&&state.paused&&!['ranks','room','close-ranks','close-room','resume'].includes(action))return
  if(action?.startsWith('finish-'))return practiseFinish(e.target,action.slice(7),e.detail)
  switch(action){
    case 'enter-left':{
      const form=e.target.form
      const raw=form.elements.points.value
      if(!raw)return changeEntry(form,{left:''})
      const option=balanceConversion(m.board,raw)
      if(option){
        changeEntry(form,{total:option.total})
        guardNextTap(form)
      }
      return
    }
    case 'cancel-left':return changeEntry(e.target.form,{})
    case 'fill-visit':{
      const field=e.target.form.elements.left||e.target.form.elements.points
      if(field.value)return
      field.value=e.target.dataset.total
      previewField(field,true)
      field.form.querySelector('button.primary').focus({preventScroll:true})
      return
    }
    case 'resume-guide':
    case 'resume-total':{
      const target=game.querySelector(action==='resume-guide'?'.guided':'#drill input')
      if(!target)return
      target.closest('details').open=true
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'center'})
      return
    }
    case 'swap-drill':{
      const card=e.target.closest('[data-day]')
      if(!card||card.querySelector('#training-options').hidden)return
      const next=reviseTraining(state,Number(card.dataset.day),Number(e.target.dataset.current),Number(e.target.dataset.requested))
      if(next===state)return
      saveDecision(next)
      game.querySelector('[data-day] h2').focus()
      return
    }
    case 'opening':
    case 'direct':{
      const card=e.target.closest('[data-opening]')
      if(!card)return
      const next=advanceOpening(state,Number(card.dataset.opening),action==='direct')
      if(next===state)return
      saveDecision(next)
      game.querySelector('.today').scrollIntoView()
      return
    }
    case 'pause':
      if(!careerMode||!m)return
      const scoreField=game.querySelector('input[name=points]')
      const points=scoreField?.value.trim()
      const left=game.querySelector('input[name=left]')?.value
      save(pauseWithDraft(state,points,left,pauseFixture,!!points&&scoreField.dataset.filled===points))
      game.querySelector('.mail summary').focus()
      return
    case 'resume':
      if(!careerMode||!state.paused||!m)return
      save({...state,paused:false})
      break
    case 'league-create':save(newLeague(state.archive||[],value('pace'),value('start'),value('goal')));break
    case 'league-play':save(playWeek(state));break
    case 'league-next':save(archiveLeague(state));break
    case 'league-reset':
      if(!confirm('Discard this season’s fixtures and scores? Past seasons stay saved.'))return
      save({...fresh,archive:state.archive,quick:state.pace,start:state.start,goal:state.goal})
      break
    case 'draw':save({...drawCup(value('size'),value('pace'),value('start'),value('goal')),archive:state.archive||[]});break
    case 'replay-cup':{
      if(!cupMode)return
      const next=replayCup(state,Number(e.target.dataset.index))
      if(next===state)return
      save(next)
      break
    }
    case 'tie':save(startTie(state));break
    case 'reset-cup':
      if(!state.champion&&!confirm('Discard this unfinished draw? Completed tournaments stay saved.'))return
      save(closeCup(state))
      break
    case 'ranks':
    case 'room':return showRecord(action)
    case 'close-ranks':
    case 'close-room':return e.target.closest('dialog').close()
    case 'done':
    case 'skip':
    case 'skipAll':return advance(e.target,action)
    case 'prepare-pro':
    case 'skip-pro':{
      const id=e.target.closest('[data-pro-week]')?.dataset.proWeek
      const prepare=state.result?.pro?continueProResult:preparePro
      const next=prepare(state,id,action==='skip-pro')
      if(next===state)return
      saveDecision(next)
      game.querySelector('.today').scrollIntoView()
      return
    }
    case 'pro':save(startPro(state));break
    case 'pub-help':return game.querySelector('[data-action=pub]').focus()
    case 'local':{
      const {available,risk}=shortlist(state)
      if(!available)return
      if(!state.parkedLocal&&!confirm('Enter '+local.title+' for '+euros(local.fee)+' in virtual funds? You’ll have '+euros(balance(state)-local.fee)+' left. Win '+euros(local.prize)+' or lose the fee.'+(risk?' You would be short of your next tour entry.':'')))return
      save(resumeParked(localMatch(state,true)))
      break
    }
    case 'pub':save(resumeParked(pubMatch(state)));break
    case 'practice-rematch':
    case 'repeat-format':{
      if(m||careerMode||cupMode||leagueMode)return
      const rematch=action==='practice-rematch'
      const format=rematch?repeatFormat(state.result?.card,true):
        repeatFormat(state.quickHistory?.[Number(e.target.dataset.index)],practice501,Number(e.target.dataset.delta))
      if(rematch&&(!practice501||!format?.rehearsal))return
      if(!format)return
      const match=nextLeg({...format,career:false,wins:[0,0]})
      const {start,goal,average}=format
      saveDecision({...state,start,goal,quick:format.rehearsal?state.quick:average,result:null,match})
      break
    }
    case 'practice-leg':{
      if(!practice501||m)return
      const quick=rehearsal?state.quick:value('pace')
      const opponent=rehearsal||{name:'CPU',average:quick}
      const match=nextLeg({...opponent,career:false,start:501,goal:1,wins:[0,0]})
      save({...state,result:null,quick,match})
      break
    }
    case 'quick':
    case 'career':{
      const career=action==='career'
      let ready=state
      if(career){
        const fee=entryCost(state)
        ready=enter(state,!fee||confirm('Spend '+euros(fee)+' in virtual funds to enter '+tour[state.results.length]+'? You will have '+euros(balance(state)-fee)+' left. The fee covers all rounds and retries.'))
        if(!ready)return
      }
      const {quick,start,goal}=career?state:{quick:value('pace'),start:value('start'),goal:value('goal')}
      const target=career?state.target||value('base'):state.target
      const rival=career?fixture(state.results.length,state.round,target):{name:'CPU',average:quick}
      const match=nextLeg({...rival,career,start:career?501:start,goal:career?2:goal,wins:[0,0]})
      const started={...ready,quick,start,goal,target,match}
      if(career)delete started.paceDraft
      save(started)
      break
    }
    case 'next-chance':return seekVisit(e.target.closest('[data-replay]'),0)
    case 'prior-visit':return seekVisit(e.target.closest('[data-replay]'),-1)
    case 'next-visit':return seekVisit(e.target.closest('[data-replay]'),1)
    case 'hear-board':return hearBoard(m)
    case 'hear-recovery':return hearBoard(m,true)
    case 'zero':return score('0',true)
    case 'toggle-correction':
    case 'edit-visit':{
      const panel=game.querySelector('#visit-edit')
      const alternate=action==='toggle-correction'
        ? visitEdit(m,Number(panel.dataset.index),panel.querySelector('input').value,panel.dataset.mode==='left').alternate
        : undefined
      if(action==='edit-visit')panel.dataset.index=e.target.dataset.index
      const byLeft=action==='toggle-correction'&&panel.dataset.mode!=='left'
      panel.dataset.mode=byLeft?'left':'score'
      panel.innerHTML=`<b>Edit visit ${Number(panel.dataset.index)+1} · ${Number(m.board.visits[panel.dataset.index])} scored</b>
        <p>Later scores stay the same. Applying clears redo.</p>
        ${button('toggle-correction',byLeft?'Enter score instead':'Enter points left instead')}
        <p>${byLeft?'Points left immediately after this visit':'New visit total · Enter 0 for a bust'}</p>
        <input type="text" aria-label="${byLeft?'Points left after visit':'New visit total'}" name="replacement" inputmode="numeric" maxlength="3" autocomplete="off">
        <p role="status"></p><div class="actions">${button('apply-visit','Apply correction',true)}${button('cancel-edit','Cancel edit')}</div>`
      const field=panel.querySelector('input')
      field.value=alternate??''
      editPreview(field)
      field.focus()
      return
    }
    case 'cancel-edit':{
      const panel=game.querySelector('#visit-edit')
      panel.replaceChildren()
      game.querySelector('[data-index="'+panel.dataset.index+'"][data-action=edit-visit]')?.focus()
      return
    }
    case 'apply-visit':{
      if(game.querySelector('input[name=left]')||game.querySelector('input[name=points]')?.value)return
      const match=editPreview(game.querySelector('[name=replacement]'))
      if(match){
        save(clearVisitDraft({...state,match:clearFinish(match)}))
        game.querySelector('[name=points]')?.focus()
      }
      return
    }
    case 'undo-correction':
    case 'undo':
    case 'redo':{
      if(!m||game.querySelector('input[name=left]')||game.querySelector('input[name=points]')?.value)return
      const match=action==='undo-correction'?undoCorrection(m):action==='undo'?undoVisit(m):redoVisit(m)
      if(match===m)return
      save(clearVisitDraft({...state,match:clearFinish(match)}))
      const control=game.querySelector('[data-action='+action+']')||game.querySelector('[data-action=undo],[data-action=redo]')
      if(e.detail&&control){
        const row=control.parentElement
        row.inert=true
        setTimeout(()=>{row.inert=false},350)
      }else control?.focus()
      return
    }
    case 'accept':{
      const next=m?.pro?settlePro(state):leagueMode?confirmWeek(state):cupMode?confirmTie(state):
        careerMode?settleBudget(state):practice501?confirmPractice(state):confirmQuick(state)
      if(!m?.pro&&!leagueMode&&!cupMode&&next.result?.event!==undefined){
        next.result.unlocks=newlyEarned(state,next)
      }
      save(next)
      if(m&&state===next&&!next.match&&!temporary&&!loadFailed)
        completed(careerMode?'career':leagueMode?'league':cupMode?'cup':practice501?'practice501':'quick')
      break
    }
    case 'leave':
      if(confirm(practice501?'Discard this practice leg? Previous results stay saved.':m?.local?'Abandon this challenge and forfeit your virtual entry fee? Pause instead to resume for free.':leagueMode?'Discard this match and return to the same league week?':cupMode?'Discard this match and return to the same draw?':'Discard this match? Completed tour rounds stay saved.'))save(clearVisitDraft({...state,match:null}))
      break
    case 'skip-gap':
    case 'home':{
      const returningToTraining=state.result?.pub&&state.plan?.length
      const pro=state.result?.pro||qualifyingInvitation(state)
      const career=state.result?.event!==undefined
      if(action==='skip-gap'&&(!careerMode||!career))return
      if(careerMode)saveDecision(continueTour(state,action==='skip-gap'))
      else save(continueTour(state))
      if(returningToTraining){
        const target=game.querySelector('#pending-training:not([hidden])')||game.querySelector('[data-day] h2')
        if(target){
          target.focus({preventScroll:true})
          return target.scrollIntoView({block:'center'})
        }
      }
      if(pro)return game.querySelector('#pro-next').scrollIntoView()
      if(career)return game.querySelector('.banner').scrollIntoView()
      break
    }
    case 'season':
      if(pathway(state)?.id&&!confirm('End this season and leave its pro fixtures behind? Earn a new card after your next Irish Tour.'))return
      saveDecision(openSeason(startSeason(state)))
      break
    default:return
  }
  window.scrollTo(0,0)
}
if(careerMode){
  document.querySelector('#cloud').hidden=false
  document.querySelector('#save').textContent='Private career · Virtual results never affect live standings.'
  document.querySelector('#sync').textContent='Checking your account…'
  import('./career-sync.mjs').then(({connect})=>connect(game,(saved,write)=>{
    state=withBudget(saved)
    upload=write
    render()
    const view=new URLSearchParams(location.search).get('view')
    if(view==='ranks'||view==='room'){
      showRecord(view)
      history.replaceState(null,'','/virtual.html?mode=career')
    }
  },()=>{state=fresh;upload=null},openSeason(withBudget(fresh)),legacy)).catch(()=>{
    document.querySelector('#sync').textContent='Sign-in unavailable. Reconnect and reload to open Career Mode.'
  })
}else if(loadFailed){
  document.querySelector('#save').textContent='Your original browser save is untouched.'
  game.innerHTML=`<section class="panel"><h2>Could not load this game</h2>
    <p>Retry or play a temporary game. Temporary progress ends when you leave or reload.</p>
    ${button('retry-load','Retry loading',true)}${button('temporary','Play without saving')}</section>`
  game.querySelector('[data-action=retry-load]').onclick=()=>location.reload()
  game.querySelector('[data-action=temporary]').onclick=()=>{
    temporary=true
    render()
  }
}else render()

window.addEventListener('pageshow',event=>{
  if(event.persisted)location.reload()
})
