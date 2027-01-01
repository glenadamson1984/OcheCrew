import {welcomeReference,welcomeRoom} from './welcome-link.mjs'
import {loadActivity} from './virtual-activity.mjs'
import {signupReview} from './league/signup.mjs'
import {welcomeCandidate,approveReviewedLeg,welcomeBarrier,divisionMoves,nextDivisions,divisionThreshold,introduction} from './league/pool.mjs'
import {replayLeg,confirmedLeg,invalidConfirmations,visitStats} from './score.mjs'
import {mountChat} from './chat.mjs'
import {unreadShortcut} from './chat-view.mjs'
import {cleanExpired} from './chat-store.mjs'
import {weekBounds,bookingReview,lastWeeklyOffer} from './availability.mjs'
import {bookingReference,reviewFormat} from './calendar.mjs'
import {showReviewDemo} from './league/review-demo.mjs'
import {fixtureReservations,verifyDrawRoster,verifyDrawTimes,drawLeadMs,reviewedPlayers,previewDeadline,bookingGaps} from './league/round.mjs'
import {weeklyActivity,participationTrend,waitingProgress,weeklyRecords,welcomeBookings,resultFollowUps,unstartedBookings,unfinishedWeeks,currentIrishWeek,drawFollowUp} from './league/activity.mjs'
import {mentorDemo} from './league/mentors.mjs'
import {nextPlace,reservePlace,founderLimit,registrationOrder} from './membership.mjs'
import {setupTestCheckout} from './stripe-rehearsal.mjs'
import {serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
import {weekOffset,seedGroups,cycle,schedule,weeklyPlacement,projection,reviewOpening,introductionDraw,recentPairings} from './league/season.mjs'
import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js'
import {getAuth,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'
// A partial offline roster can look like an empty approval queue or a valid draw.
import {getFirestore,collection,doc,documentId,getDocFromServer as getDoc,getDocsFromServer as getDocs,query,where,runTransaction,Timestamp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
const app=initializeApp({
  apiKey:'AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',
  authDomain:'ochecrew.firebaseapp.com',projectId:'ochecrew',
  appId:'1:431060381379:web:c61c2422628e0719653c76'
})
const auth=getAuth(app), db=getFirestore(app)
const $=id=>document.getElementById(id)
const counties='Antrim|Armagh|Carlow|Cavan|Clare|Cork|Derry/Londonderry|Donegal|Down|Dublin|Fermanagh|Galway|Kerry|Kildare|Kilkenny|Laois|Leitrim|Limerick|Longford|Louth|Mayo|Meath|Monaghan|Offaly|Roscommon|Sligo|Tipperary|Tyrone|Waterford|Westmeath|Wexford|Wicklow'.split('|')
const form=document.querySelector('form'), main=document.querySelector('main')
const included=new Set()
const reviewedRoster=new Map()
const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
function add(parent,tag,text){
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
let previewTimer
function reset(){
  clearTimeout(previewTimer)
  $('publish').onclick=null
  $('preview').replaceChildren()
  $('season').replaceChildren()
  $('publish').hidden=true
  $('notice').textContent=''
}
function lock(value){
  for(const field of form.elements)field.disabled=value
  for(const field of $('introPlayers').querySelectorAll('input'))field.disabled=value
  $('publish').disabled=value
}
async function dashboard(user){
  if(!user?.emailVerified||!(await getDoc(doc(db,'admins',user.uid))).exists()){
    const prompt=()=>{
      if(!switchingAccount&&auth.currentUser?.uid===user?.uid)showAdminSignIn(user)
    }
    window.addEventListener('hashchange',prompt)
    prompt()
    return
  }
  cleanExpired(db).catch(()=>add(main,'p','Expired chat cleanup could not finish. Reopen the dashboard to retry.'))
  const bookingInput=$('bookingRef')
  bookingInput.oninput=()=>{$('bookingResult').replaceChildren()}
  bookingInput.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('lookupBooking').click()}
  }
  $('lookupBooking').onclick=async()=>{
    const ref=bookingReference(bookingInput.value),box=$('bookingResult')
    if(!ref){
      box.textContent='Enter the fixture reference or paste the OcheCrew match link. A weekly pairing link is not a booking.'
      return
    }
    $('lookupBooking').disabled=true
    bookingInput.readOnly=true
    box.textContent='Checking booking…'
    try{
      const result=await getDocs(query(collection(db,'fixtures'),where(documentId(),'==',ref)))
      if(auth.currentUser?.uid!==user.uid||bookingReference(bookingInput.value)!==ref)return
      const match=result.docs[0]?.data()
      if(!match){box.textContent='No fixture found for this reference.';return}
      const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',dateStyle:'medium',timeStyle:'short'})
      box.textContent=match.names.join(' v ')+' · '+match.status+' · Ireland time'
      add(box,'p','Fixture reference · '+ref)
      const format=reviewFormat(ref,match)
      if(!format){
        add(box,'strong','The reference and fixture details do not match. Check the assignment before reviewing this result.')
        return
      }
      if(match.weeklyId){
        add(box,'p',format+' · '+match.weekOf+' · Start before '+clock.format(weekBounds(match.weekOf)[1]))
      }else add(box,'p',format)
      for(const line of bookingReview(match,Date.now(),clock.format))add(box,'p',line)
      const invalid=invalidConfirmations(match)
      add(box,'p',match.visits.length+' visits recorded'+(invalid?'':' · '+match.confirmed.length+' of 2 confirmations'))
      if(invalid)add(box,'strong','Check result confirmations. This leg cannot count. Verify the score with both players.')
      if(match.status==='accepted'&&(match.visits.length||invalid||match.confirmed.length)){
        const rows=[],review=replayLeg(match,rows)
        const side=i=>match.names[i]+' (P'+(i+1)+')'
        if(review.error)add(box,'strong',review.error+'. Check with both players.')
        else if(review.winner<0)add(box,'p',invalid?'No checkout recorded.':'Leg still in progress.')
        else{
          add(box,'strong',side(review.winner)+' checked out'+(invalid?'':confirmedLeg(match)?' · Both players confirmed':' · Confirmation incomplete'))
          add(box,'p',match.visits.at(-1)+' checkout · '+side(1-review.winner)+' had '+match.left[1-review.winner]+' left')
          if(!invalid)for(const [i,id] of match.players.entries())
            add(box,'p',side(i)+(match.confirmed.includes(id)?' confirmed':' has not confirmed'))
        }
        if(rows.length){
          const log=add(box,'details','')
          add(log,'summary',review.error?'Visits before the issue':'Review recorded visits')
          add(log,'p','A zero can mean a miss or bust. Totals alone cannot verify a double.')
          const list=add(log,'ol','')
          for(const row of rows)add(list,'li',side(row.side)+' · '+row.points+' scored · '+row.remaining+' left')
        }
      }
    }catch{box.textContent='Booking unavailable. Check your admin sign-in and try again.'}
    finally{$('lookupBooking').disabled=false;bookingInput.readOnly=false}
  }
  fetch('/api/new-member',{method:'HEAD',cache:'no-store'}).then(response=>{
    $('checkMail').hidden=$('testWelcome').hidden=response.status!==204
    $('emailHealth').textContent=response.status===204?'Member alerts configured · Delivery unverified.':response.status===503?'Member alerts need email configuration. Check this roster for new players.':'Member alert settings unavailable.'
  }).catch(()=>{$('emailHealth').textContent='Member alert settings unavailable.'})
  $('checkMail').onclick=async()=>{
    const status=$('emailHealth')
    $('checkMail').disabled=true
    status.textContent='Checking the mailbox login without sending an email…'
    try{
      const token=await user.getIdToken()
      const response=await fetch('/api/new-member',{method:'POST',headers:{
        Authorization:'Bearer '+token,'X-OcheCrew-Check':'smtp'
      }})
      status.textContent=response.status===204?'Mailbox login successful. No message sent. Inbox delivery still needs a real registration.':
        response.status===503?'Member alerts need email configuration.':
        [401,403].includes(response.status)?'Sign in again with your verified admin account.':
        'Could not verify the mailbox. Check the IONOS login and try again.'
    }catch{status.textContent='Connection check unavailable. Try again later.'}
    finally{$('checkMail').disabled=false}
  }
  $('testWelcome').onclick=async()=>{
    const status=$('emailHealth')
    $('testWelcome').disabled=true
    status.textContent='Sending a welcome test to your verified admin email…'
    try{
      const token=await user.getIdToken()
      const response=await fetch('/api/new-member',{method:'POST',headers:{Authorization:'Bearer '+token,'X-OcheCrew-Check':'welcome'}})
      status.textContent=response.status===204?'Welcome test accepted by the mailbox for '+user.email+'. Check that inbox and spam/junk.':
        [401,403].includes(response.status)?'Sign in again with your verified admin account.':
        'Welcome test could not be sent. Check the mailbox connection and try again.'
    }catch{status.textContent='Welcome test unavailable. Try again later.'}
    finally{$('testWelcome').disabled=false}
  }
  const members=(await getDocs(collection(db,'members'))).docs
  if(user.email?.toLowerCase()==='info@ochecrew.com'){
    import('./pro-dashboard.mjs').then(({mountReport})=>{
      if(auth.currentUser?.uid===user.uid)mountReport(user,members,()=>auth.currentUser?.uid===user.uid)
    }).catch(()=>add(main,'p','Refresh to load the subscription report.'))
  }
  const counts=counties.map((_,i)=>members.filter(m=>m.data().county===i).length)
  for(const [label,value] of [['Players',members.length],['Active counties',counts.filter(Boolean).length],['Counties with 2+',counts.filter(n=>n>1).length]]){
    const block=add($('stats'),'div','')
    add(block,'strong',value)
    add(block,'span',label)
  }
  const [approvals,played,pool]=await Promise.all([
    getDocs(collection(db,'approvals')),getDocs(query(collection(db,'fixtures'),where('players','array-contains',user.uid))),getDocs(collection(db,'pool'))
  ])
  const ready=new Set(approvals.docs.map(d=>d.id))
  const opted=new Set(pool.docs.map(d=>d.id))
  // Older approvals predate the directory flag. Only publish on an explicit admin action.
  const poolById=new Map(pool.docs.map(d=>[d.id,d]))
  const missing=members.filter(m=>ready.has(m.id)&&
    (m.data().listed!==true||(opted.has(m.id)&&poolById.get(m.id).data().listed!==true)))
  function listApproved(tx,member){
    tx.update(member.ref,{listed:true})
    if(opted.has(member.id))tx.update(poolById.get(member.id).ref,{listed:true})
  }
  if(missing.length){
    const panel=document.createElement('article')
    $('stats').after(panel)
    const status=add(panel,'p',missing.length+(missing.length===1?' approved player needs':' approved players need')+' a directory update. This lists them in their county and any pool they joined. It does not approve new players.')
    status.setAttribute('role','status')
    const sync=add(panel,'button','Update approved player lists')
    sync.type='button'
    sync.onclick=async()=>{
      sync.disabled=true
      try{
        for(const member of missing){
          if(auth.currentUser?.uid!==user.uid)return
          await runTransaction(db,async tx=>{
            if(!(await tx.get(doc(db,'approvals',member.id))).exists())throw Error()
            listApproved(tx,member)
          })
        }
        status.textContent='Approved player lists updated.'
        sync.hidden=true
      }catch{
        status.textContent='Directory update incomplete. Check the published Firestore rules and refresh before retrying.'
        sync.disabled=false
      }
    }
  }
  let activityRecords,currentDraw,countyFilter='',stageFilter=''
  const loadFounders=$('loadFounders')
  if($('testCheckout'))setupTestCheckout(user)
  if(loadFounders)loadFounders.onclick=async()=>{
    const box=$('founderList'),status=$('founderStatus')
    box.replaceChildren()
    loadFounders.disabled=true
    status.textContent='Checking reserved places…'
    try{
      const selected=new Set(included)
      const [grants,dates]=await Promise.all([getDocs(collection(db,'founders')),
        registrationOrder(await user.getIdToken(),selected)])
      if(auth.currentUser?.uid!==user.uid)return
      if(selected.size!==included.size||[...selected].some(id=>!included.has(id))){
        status.textContent='Selection changed. Review founding places again.'
        return
      }
      const reserved=new Map(grants.docs.map(d=>[d.id,d.data()]))
      const place=nextPlace([...reserved.values()])
      status.textContent=reserved.size+' of '+founderLimit+' places reserved · '+included.size+' selected players'
      const ordered=members.filter(m=>selected.has(m.id)).sort((a,b)=>dates.get(a.id)-dates.get(b.id))
      const next=ordered.find(m=>!reserved.has(m.id))
      for(const member of ordered){
        const {alias,county}=member.data()
        const card=add(box,'article','')
        const name=alias+' · '+counties[county]
        add(card,'h3',name)
        add(card,'p','Registered '+new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',dateStyle:'medium',timeStyle:'short'}).format(dates.get(member.id)))
        if(reserved.has(member.id)){
          add(card,'p','Founding member · Place '+reserved.get(member.id).place)
          continue
        }
        if(!place){add(card,'p','All founding places taken.');continue}
        if(member!==next){add(card,'p','Waiting for earlier registrations to be reviewed.');continue}
        const grant=add(card,'button','Reserve six months of Pro')
        grant.type='button'
        grant.onclick=async()=>{
          if(!included.has(member.id)||!confirm('Reserve founding place '+place+' for '+name+'? Check this is a genuine player. This place cannot be reassigned.'))return
          box.replaceChildren()
          loadFounders.disabled=true
          try{
            await runTransaction(db,tx=>reservePlace(tx,doc(db,'founders',member.id),
              doc(db,'foundingPlaces',place),member.id,place,serverTimestamp()))
            status.textContent='Place '+place+' reserved for '+name+'. Review the list before reserving another.'
          }catch{status.textContent='Could not confirm this place. Reload the list and check eligibility before trying again.'}
          finally{loadFounders.disabled=false}
        }
      }
    }catch{status.textContent='Founding places unavailable. Check admin access and refresh.'}
    finally{loadFounders.disabled=false}
  }
  function showActivity(){
    if(!activityRecords)return
    const box=$('activity')
    box.replaceChildren()
    const now=Date.now()
    const stats=weeklyActivity(activityRecords,included,now)
    add(box,'p',stats.first+' of '+included.size+' players completed a weekly match · '+stats.returning+' played in at least two different weeks')
    add(box,'strong','This week · '+stats.current+' players · '+stats.matches+' confirmed matches')
    const trend=add(box,'details','')
    add(trend,'summary','First and second weeks played · Last four weeks')
    add(trend,'p','Each selected player counts once per week with a confirmed match. Earlier weeks count towards their total. This week is still in progress.')
    for(const row of participationTrend(activityRecords,included,now)){
      const card=add(trend,'article','')
      add(card,'h3','Week of '+row.week+' · '+row.matches+(row.matches===1?' match':' matches'))
      add(card,'p','First week '+row.first+' · Second week '+row.second+' · Third or later '+row.regular)
    }
    const totals=weeklyRecords(activityRecords,included,now)
    const area=$('countyRecords')
    area.replaceChildren()
    area.hidden=!included.size
    add(area,'summary','Weekly records by county')
    add(area,'p','Private pre-season records for the selected roster. Matches against other counties count. No points or championship places are awarded.')
    const filter=add(add(area,'label','County'),'select','')
    filter.add(new Option('All counties',''))
    const players=members.filter(m=>totals.has(m.id)).map(m=>({...m.data(),...totals.get(m.id),
      stage:!totals.get(m.id).played?'first':stats.singleWeek.has(m.id)?'second':'returning'}))
      .sort((a,b)=>a.alias.localeCompare(b.alias,'en'))
    counties.forEach((name,i)=>{
      if(players.some(p=>p.county===i))filter.add(new Option(name,String(i)))
    })
    filter.value=countyFilter
    if(filter.selectedIndex<0)filter.selectedIndex=0
    const stage=add(add(area,'label','Confirmed weekly play'),'select','')
    stage.add(new Option('All players',''))
    stage.add(new Option('Awaiting first week','first'))
    stage.add(new Option('Awaiting second week','second'))
    stage.add(new Option('Two or more weeks','returning'))
    stage.value=stageFilter
    const summary=add(area,'p','')
    summary.setAttribute('role','status')
    const table=add(area,'table','')
    const header=add(add(table,'thead',''),'tr','')
    for(const title of ['Player','Played','Won','Lost','Win %'])add(header,'th',title)
    const body=add(table,'tbody','')
    filter.onchange=stage.onchange=()=>{
      countyFilter=filter.value
      stageFilter=stage.value
      const roster=players.filter(p=>!countyFilter||String(p.county)===countyFilter)
      const selected=roster.filter(p=>!stage.value||p.stage===stage.value)
      const count=value=>roster.filter(p=>p.stage===value).length
      summary.textContent='No weeks played · '+count('first')+' · One week · '+count('second')+
        ' · Two or more weeks · '+count('returning')+'. Showing '+selected.length+' of '+roster.length+'.'
      table.hidden=!selected.length
      body.replaceChildren()
      for(const p of selected){
        const row=add(body,'tr','')
        const label=countyFilter?p.alias:p.alias+' · '+counties[p.county]
        for(const value of [label,p.played,p.won,p.lost,p.played?Math.round(100*p.won/p.played)+'%':'—'])add(row,'td',value)
      }
    }
    filter.onchange()
    function reviewButton(line,ref,week){
      const review=add(line,'button','Review week of '+week)
      review.type='button'
      review.style.display='block'
      review.onclick=()=>{
        const input=$('bookingRef')
        if($('lookupBooking').disabled)return
        input.closest('details').open=true
        input.value=ref
        input.focus()
        $('lookupBooking').click()
      }
    }
    const names=new Map(members.map(member=>[member.id,member.data().alias]))
    const name=id=>names.get(id)||'Player'
    const draw=drawFollowUp(currentDraw,activityRecords,included,now)
    if(draw){
      const panel=add(box,'details','')
      const expired=draw.offers.filter(o=>o.earliest===null).length
      add(panel,'summary','Introduction League · '+draw.week+' · '+draw.waiting.length+' without an invitation or booking · '+
        expired+' expired · '+(draw.offers.length-expired)+' awaiting a reply')
      for(const game of draw.waiting)add(panel,'p',game.players.map(name).join(' v ')+
        (game.cancelled?' · Cancelled':' · No weekly invitation recorded'))
      for(const offer of draw.offers){
        const detail=offer.earliest===null?'All offered times have passed':
          'Waiting for '+name(offer.reply)+' · Earliest offer '+clock.format(offer.earliest)+' (Ireland)'
        const line=add(panel,'p',offer.players.map(name).join(' v ')+' · '+detail)
        reviewButton(line,offer.ref,draw.week)
      }
      for(const id of draw.byes)add(panel,'p',name(id)+' · Bye this week')
      add(panel,'p','Only selected players are shown. Friendlies do not fulfil weekly pairings.')
    }else if(currentDraw===undefined||currentDraw?.mode==='intro'){
      add(box,'p','Could not verify this week’s draw. Refresh participation before following up.')
    }
    const issues=resultFollowUps(activityRecords,included,now)
    if(issues.length){
      const panel=add(box,'details','')
      add(panel,'summary','Weekly results needing review ('+issues.length+')')
      add(panel,'p','Oldest first. These matches are excluded from weekly records until the scores are valid and both players confirm.')
      for(const {players,missing,error,ref,week} of issues){
        const reason=error||(missing.length?'Waiting for confirmation from '+missing.map(name).join(' and '):'Check confirmations')
        const line=add(panel,'p',players.map(name).join(' v ')+' · '+reason)
        reviewButton(line,ref,week)
      }
    }
    const unfinished=unfinishedWeeks(activityRecords,included,now)
    if(unfinished.length){
      const panel=add(box,'details','')
      add(panel,'summary','Unfinished matches from earlier weeks ('+unfinished.length+')')
      add(panel,'p','These matches started before the deadline. Players can finish the original fixture and confirm the result. No forfeit applies.')
      for(const {players,left,visits,ref,week} of unfinished){
        const line=add(panel,'p',players.map((id,i)=>name(id)+' · '+left[i]+' left').join(' vs ')+
          ' · '+visits+(visits===1?' visit':' visits'))
        reviewButton(line,ref,week)
      }
    }
    const late=unstartedBookings(activityRecords,included,now)
    if(late.length){
      const panel=add(box,'details','')
      add(panel,'summary','Weekly bookings without a first score ('+late.length+')')
      add(panel,'p','A missing score doesn’t tell you who turned up. Check with both players about delays or connection problems. No automatic forfeit applies.')
      for(const {players,at,closed,ref,week,pending} of late){
        const status=closed?'Week closed':'At least 15 minutes past the agreed start'
        const line=add(panel,'p',players.map(name).join(' v ')+' · '+clock.format(at)+' · Irish time · '+status)
        if(pending)line.append(' · Waiting for '+name(pending.replyBy)+' to review a time change. Earliest offer is '+clock.format(pending.earliest)+' (Irish time). The agreed start still stands.')
        reviewButton(line,ref,week)
      }
    }
    function showWaiting(title,ids,firstWeeks){
      if(!ids.length)return
      const waiting=waitingProgress(activityRecords,included,ids,now,firstWeeks)
      const panel=add(box,'details','')
      add(panel,'summary',title+' ('+waiting.size+')')
      for(const member of members)if(waiting.has(member.id)){
        const {alias,county}=member.data()
        const {label,ref,week,at,invited,priority,pending}=waiting.get(member.id)
        const first=firstWeeks?' · First played the week of '+firstWeeks.get(member.id):''
        const line=add(panel,'p',alias+' · '+counties[county]+first+' · '+label)
        if(priority===1||priority===2||pending)line.append((invited?' · Earliest offer ':' · Agreed start ')+clock.format(at)+' (Irish time)')
        if(pending)line.append(' · Earliest proposed change '+clock.format(pending.earliest)+' (Irish time). The agreed start still stands.')
        if(ref)reviewButton(line,ref,week)
      }
    }
    showWaiting('Still to complete a first weekly match',stats.waiting)
    showWaiting('Played in one week so far',[...stats.singleWeek.keys()],stats.singleWeek)
  }
  $('loadActivity').onclick=async()=>{
    const button=$('loadActivity')
    button.disabled=true
    activityRecords=null
    $('countyRecords').hidden=true
    $('activity').textContent='Checking confirmed results…'
    try{
      const week=currentIrishWeek(Date.now())
      const [round,snapshot]=await Promise.all([
        getDoc(doc(db,'rounds','island_'+week)).then(d=>d.exists()?d.data():null).catch(()=>undefined),
        getDocs(query(collection(db,'fixtures'),where('weekOf','>','')))
      ])
      if(auth.currentUser?.uid!==user.uid)return
      currentDraw=round
      activityRecords=snapshot.docs
      showActivity()
    }catch{$('activity').textContent='Could not check results. Try again.'}
    finally{button.disabled=false}
  }
  function updateCount(){
    if(loadFounders){$('founderList').replaceChildren();$('founderStatus').textContent=''}
    showActivity()
    const left=divisionThreshold-included.size
    $('introCount').textContent=included.size+' eligible · '+(left>0?left+' more before division review':'Ready to review the division split')
    reset()
  }
  for(const member of members){
    if(member.id===user.uid||!ready.has(member.id)||!opted.has(member.id))continue
    reviewedRoster.set(member.id,member.data().alias)
    included.add(member.id)
    const row=add($('introPlayers'),'label','')
    row.style.display='block'
    const check=add(row,'input','')
    check.type='checkbox'
    check.checked=true
    check.style.width='auto'
    row.append(' '+member.data().alias+' · '+counties[member.data().county])
    check.onchange=()=>{
      if(check.checked)included.add(member.id)
      else included.delete(member.id)
      updateCount()
    }
  }
  updateCount()
  $('mode').onchange=()=>{
    $('roundLabel').hidden=$('mode').value==='intro'
    $('round').value=1
    reset()
  }
  const reviewed=new Map()
  const openLegs=welcomeBookings(played.docs,user.uid,Date.now())
  for(const record of played.docs){
    const opponent=welcomeCandidate(record,user.uid,Date.now())
    if(!opponent)continue
    if(!reviewed.has(opponent))reviewed.set(opponent,[])
    reviewed.get(opponent).push(record)
  }
  const pending=members.filter(m=>!ready.has(m.id)&&m.id!==user.uid)
  const waiting=pending.filter(m=>reviewed.has(m.id)).length
  const reviewLabel=pending.length+' awaiting approval · '+waiting+' ready for review · '+ready.size+' approved'
  $('reviewCount').textContent=reviewLabel
  $('review').addEventListener('chat-count',()=>{
    const newCount=Array.from($('review').querySelectorAll('[data-unread]')).reduce((n,el)=>n+Number(el.dataset.unread),0)
    $('reviewCount').textContent=reviewLabel+(newCount?' · '+newCount+' new '+(newCount===1?'message':'messages'):'')
  })
  const filter=$('reviewFilter')
  const search=$('reviewSearch')
  const normalise=value=>value.normalize('NFD').replace(/\p{M}/gu,'').replace(/['’]/g,'').toLowerCase()
  if(!pending.length)filter.value='all'
  filter.onchange=search.oninput=()=>{
    let shown=0
    const words=normalise(search.value).trim().split(/\s+/).filter(Boolean)
    for(const card of $('review').children){
      card.hidden=filter.value==='pending'?card.dataset.state==='done':
        filter.value==='reply'?!card.hasAttribute('data-reply'):
        filter.value==='check'?!card.hasAttribute('data-check'):
        filter.value!=='all'&&card.dataset.state!==filter.value
      if(!card.hidden&&words.length){
        const nameAndCounty=normalise(card.querySelector('h3').textContent)
        card.hidden=!words.every(word=>nameAndCounty.includes(word))
      }
      if(!card.hidden)shown++
    }
    $('reviewFound').textContent=words.length?(shown?shown+(shown===1?' player matches':' players match'):'No matches. Clear your search or change the player filter.'):''
    $('reviewEmpty').hidden=shown>0||words.length>0
  }
  const showSignup=signupReview({
    list:$('review'),sort:$('newestPlayers'),status:$('signupStatus'),
    current:()=>auth.currentUser?.uid===user.uid,
    loadDates:async()=>registrationOrder(await user.getIdToken(),new Set(members.map(m=>m.id))),
    loadActivity:id=>loadActivity(user,id),
    loadProfile:async id=>(await getDocs(query(collection(db,'players'),where(documentId(),'==',id)))).docs[0]?.data(),
    loadFixtures:async id=>(await getDocs(query(collection(db,'fixtures'),where('players','array-contains',id)))).docs.map(d=>({...d.data(),fixtureId:d.id}))
  })
  const hostCounty=members.find(member=>member.id===user.uid)?.data().county
  const welcomeCards=new Map()
  for(const member of [...members].sort((a,b)=>Number(reviewed.has(b.id))-Number(reviewed.has(a.id)))){
    const {alias,county}=member.data()
    const barrier=welcomeBarrier(hostCounty,county,opted.has(user.uid),opted.has(member.id))
    const card=add($('review'),'article','')
    card.dataset.state=ready.has(member.id)||member.id===user.uid?'done':
      reviewed.has(member.id)?'ready':openLegs.has(member.id)?'open':barrier?'access':'arrange'
    const heading=add(card,'h3','')
    const profile=add(heading,'button',alias+' · '+counties[county])
    profile.type='button'
    profile.className='profileName'
    add(card,'p',opted.has(member.id)?'All-island pool':'County only')
    showSignup(card,member.id,add,profile)
    if(card.dataset.state!=='done')
      add(card,'p','Welcome chat appears in the Player area. Check the email alert status after sending. Chat does not book a match.')
    if(card.dataset.state!=='done'){
      mountChat(card,db,auth,'welcome',member.id,'Welcome chat with '+alias,alias)
      welcomeCards.set(member.id,card)
    }
    // A confirmed leg can coexist with a newer invitation or unfinished result.
    // Keep those replies visible without changing which leg is reviewed.
    if(card.dataset.state!=='done'&&openLegs.has(member.id)){
      if(openLegs.get(member.id).some(leg=>leg.needsReply))card.dataset.reply='true'
      if(openLegs.get(member.id).some(leg=>leg.needsCheck))card.dataset.check='true'
      add(card,'p','Friendly or welcome leg with you · Check the existing fixture before arranging another.')
      for(const leg of openLegs.get(member.id)){
        const line=add(card,'p',leg.label+' · '+clock.format(leg.at)+' · Ireland ')
        if(leg.proposed)add(line,'strong','· Earliest proposed change '+clock.format(leg.proposed)+' · Ireland ')
        add(line,'a','Open fixture ↗').href='matches.html#fixture='+encodeURIComponent(leg.id)
      }
    }
    if(ready.has(member.id))add(card,'p','Approved')
    else if(member.id===user.uid)add(card,'p','Your account · Another admin must review you.')
    else if(reviewed.has(member.id)){
      const legs=reviewed.get(member.id).sort((a,b)=>b.data().at.toMillis()-a.data().at.toMillis())
      const label=add(card,'label','Welcome leg · Irish time')
      const choice=add(label,'select','')
      for(const leg of legs){
        const match=leg.data()
        const winner=match.left[match.players.indexOf(user.uid)]===0?'You':'Player'
        choice.add(new Option(clock.format(match.at.toMillis())+' · '+winner+' won',leg.id))
      }
      const inspect=add(card,'a','Review selected fixture ↗')
      inspect.target='_blank'
      inspect.rel='noopener'
      const details=add(card,'p','')
      details.setAttribute('role','status')
      function showSelectedLeg(){
        const match=legs[choice.selectedIndex].data()
        const guest=match.players.indexOf(member.id)
        const visits=visitStats(match.visits,guest).count
        const winner=match.left[guest]===0?alias:'You'
        details.textContent=alias+' took '+visits+(visits===1?' visit':' visits')+
          ' · '+winner+' won · Checkout '+match.visits.at(-1)
        inspect.href='matches.html#fixture='+encodeURIComponent(choice.value)
      }
      showSelectedLeg()
      add(card,'p','Both players confirmed the score. Check the selected leg before approving '+alias+'.')
      const checks=['I could see the board clearly','We could hear each other and record scores'].map(text=>{
        const row=add(card,'label',text)
        const box=document.createElement('input')
        box.type='checkbox'
        box.style.width='auto'
        row.prepend(box)
        return box
      })
      const approve=add(card,'button','Approve welcome match')
      const feedback=add(card,'p','')
      feedback.setAttribute('role','alert')
      approve.disabled=true
      choice.onchange=()=>{
        showSelectedLeg()
        feedback.textContent=''
        for(const box of checks)box.checked=false
        approve.disabled=true
      }
      for(const box of checks)box.onchange=()=>{approve.disabled=!checks.every(item=>item.checked)}
      approve.onclick=async()=>{
        if(!checks.every(item=>item.checked)||!confirm('Approve '+alias+' for league play?\n'+choice.selectedOptions[0].text))return
        const lock=value=>{for(const field of [choice,...checks,approve])field.disabled=value}
        lock(true)
        try{
          const selected=legs.find(leg=>leg.id===choice.value)
          const approval=doc(db,'approvals',member.id)
          const review=tx=>approveReviewedLeg(tx,approval,selected,user.uid,member.id,Date.now())
          try{
            await runTransaction(db,async tx=>{
              await review(tx)
              listApproved(tx,member)
            })
          }catch(error){
            // During rollout older rules allow the reviewed approval only.
            // Recheck the leg in a fresh transaction. The directory stays private.
            if(error.code!=='permission-denied'||auth.currentUser?.uid!==user.uid)throw error
            await runTransaction(db,review)
          }
          location.reload()
        }catch(error){
          lock(error.message==='Already approved'||error.message==='Welcome leg changed')
          for(const box of checks)box.checked=false
          approve.disabled=true
          feedback.textContent=error.message==='Already approved'?'This player is already approved. Refresh the player list.':
            error.message==='Welcome leg changed'?'The selected leg has changed. Refresh and review it again.':
            'Unable to confirm approval. Refresh to check the latest status.'
        }
      }
    }else if(openLegs.has(member.id))continue
    else if(barrier){
      add(card,'p',barrier)
      if((!opted.has(user.uid)&&opted.has(member.id))||!Number.isInteger(hostCounty))
        add(card,'a','Open my player profile ↗').href='player.html'
    }else{
      add(card,'p','Check both players’ saved hours and review up to three times before sending. Players can request another time in the welcome chat.')
      const arrange=add(card,'button','Arrange welcome leg')
      arrange.type='button'
      arrange.onclick=()=>{
        sessionStorage.setItem('welcomePlayer',member.id)
        location.assign('matches.html#welcome')
      }
    }
  }
  for(const option of filter.options){
    const count=option.value==='all'?members.length:option.value==='pending'?pending.length:
      option.value==='reply'?$('review').querySelectorAll('article[data-reply]').length:
      option.value==='check'?$('review').querySelectorAll('article[data-check]').length:
      $('review').querySelectorAll('article[data-state="'+option.value+'"]').length
    option.textContent+=' ('+count+')'
  }
  filter.onchange()
  const openChat=unreadShortcut($('review'),$('welcomeUnread'),panel=>{
    if(panel.closest('article').hidden){
      filter.value='pending'
      search.value=''
      filter.onchange()
    }
  })
  const today=new Date(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Dublin'}).format(new Date())+'T00:00:00Z')
  today.setUTCDate(today.getUTCDate()-(today.getUTCDay()+6)%7)
  for(let i=0;i<2;i++){
    const day=today.toISOString().slice(0,10)
    $('week').add(new Option(day,day))
    today.setUTCDate(today.getUTCDate()+7)
  }
  $('week').selectedIndex=1
  mentorDemo($('mentorCount'),$('mentorPlan'))
  showReviewDemo($('reviewScenario'),$('reviewOutcome'),$('reviewRows'),$('reviewSchedule'),$('reviewRound'),$('roundCount'))
  $('example').ontoggle=()=>{
    if(!$('example').open||$('demoCycle').childElementCount)return
    const sample=['A','B','C','D','E','F'].map((uid,i)=>({uid,level:['League player','Pub player','New player'][Math.floor(i/2)],hours:'0'.repeat(168)}))
    const aliases=new Map(sample.map(p=>[p.uid,'Player '+p.uid]))
    const draft=cycle(seedGroups(sample,true),sample)
    seasonPreview({...draft,start:$('week').value,round:1,aliases,placement:new Map()},$('demoCycle'))
  }
  if(auth.currentUser?.uid!==user.uid)return
  $('status').textContent='All-island pre-season · 32 counties'
  main.hidden=false
  async function followAlert(){
    const id=welcomeReference(location.hash)
    if(!id)return
    let room
    try{
      const entry=await getDoc(doc(db,'chatIndex',id))
      room=welcomeRoom(entry.data(),Date.now())
    }catch(error){
      if(auth.currentUser?.uid!==user.uid||welcomeReference(location.hash)!==id)return
      if(error.code!=='permission-denied'){
        $('status').textContent='Could not check the welcome message. Reconnect and reload to try again.'
        return
      }
    }
    if(auth.currentUser?.uid!==user.uid||welcomeReference(location.hash)!==id)return
    const panel=welcomeCards.get(room)?.querySelector('.private-chat')
    history.replaceState(history.state,'',location.pathname+location.search)
    if(panel){
      $('status').textContent='All-island pre-season · 32 counties'
      openChat(panel)
    }else{
      $('status').textContent='Welcome message unavailable. It may have expired or the player may already be approved.'
      $('welcomeUnread').focus()
    }
  }
  window.addEventListener('hashchange',followAlert)
  void followAlert()
}
function checkDrawTime(weekOf){
  if(Date.now()>lastWeeklyOffer(weekOf))throw Error('No start times remain for this week. Choose a later week and preview again.')
}
async function plan(){
  const weekOf=$('week').value,mode=$('mode').value,round=mode==='intro'?1:Number($('round').value)
  checkDrawTime(weekOf)
  if(!Number.isInteger(round)||round<1||round>999)throw Error('Choose a valid round number.')
  const start=weekOffset(weekOf,1-round)
  const key='island_'+weekOf
  const ref=doc(db,'rounds',key)
  if((await getDoc(ref)).exists())throw Error('Suggestions have already been published for this week.')
  const [roster,profiles,approvals]=await Promise.all(['pool','players','approvals'].map(name=>getDocs(collection(db,name))))
  const eligible=new Set(approvals.docs.map(d=>d.id))
  const aliases=new Map(roster.docs.map(d=>[d.id,d.data().alias]))
  const players=reviewedPlayers(profiles.docs,aliases,eligible,reviewedRoster,included,sessionUid)
  if(players.length<2)throw Error('At least two approved all-island players are needed.')
  const recent=await Promise.all([1,2,3,4].map(async n=>(await getDoc(doc(db,'rounds','island_'+weekOffset(weekOf,-n)))).data()))
  const running=recent.some(r=>r?.mode==='divisions')
  if(mode==='intro'&&running)throw Error('Ability divisions have started. Select the division format and check the round.')
  if(mode==='divisions'&&round===1&&!running&&players.length<divisionThreshold)
    throw Error('Keep the Introduction League until 30 approved players are ready.')
  const existing=new Map()
  const ids=players.map(p=>p.uid)
  while(ids.length){
    const matches=await getDocs(query(collection(db,'fixtures'),where('players','array-contains-any',ids.splice(0,30))))
    matches.docs.forEach(d=>existing.set(d.id,d.data()))
  }
  const reserved=fixtureReservations([...existing.values()])
  const first=round===1?null:await getDoc(doc(db,'rounds','island_'+start))
  const saved=first?.exists()?first.data():null
  const opening=reviewOpening(start,round,saved,recent[0])
  const seeds=opening.fixed?saved.seeds:seedGroups(players,mode==='divisions')
  const {divisions,limit,waiting}=cycle(seeds,players)
  const options={weekOf,notBefore:Date.now()+drawLeadMs,reserved}
  const rotation=mode==='intro'?introductionDraw(divisions[0],recent,options):round
  const records=Array.from(existing,([id,value])=>({id,data:()=>value}))
  const placement=weeklyPlacement(records,new Set(players.map(p=>p.uid)),Date.now())
  const pairs=[],byes=[],byeIds=[]
  if(round>limit)throw Error('Choose a round between 1 and '+limit+'.')
  for(const group of divisions){
    const name=group.name
    if(round>group.rounds){byes.push(name+' cycle complete');continue}
    const result=schedule(group,rotation,options)
    byeIds.push(...result.byes)
    byes.push(...result.byes.map(id=>aliases.get(id)))
    for(const f of result.fixtures)pairs.push({group:name,players:f.players,names:f.players.map(id=>aliases.get(id)),startsAt:f.startsAt,alternatives:f.alternatives})
  }
  const gaps=bookingGaps(pairs,players,options)
  const history=mode==='intro'?recentPairings(weekOf,pairs,byeIds,recent):null
  return {ref,key,weekOf,mode,rotation,byeIds,round,pairs,gaps,history,bye:byes.join(', '),limit,start,seeds,divisions,waiting,aliases,placement,...opening}
}
function seasonPreview({start,divisions,waiting,aliases,placement,round,fixed,limit},box=$('season')){
  const demo=box===$('demoCycle')
  const title=add(box,'article','')
  add(title,'h3',(demo?'Example':'Pre-season')+' · '+limit+(limit===1?' round':' rounds'))
  add(title,'p','Opening week '+start+' · Final week '+weekOffset(start,limit-1))
  if(!demo)add(title,'p',fixed?'Round one roster · '+waiting+' waiting for the next cycle.':round===1?'Draft roster · No pairings have been sent.':'Using the current pool for illustration only. Publishing is unavailable.')
  const tables=new Map(),names=divisions.map(g=>g.name)
  const moves=add(box,'article','')
  moves.hidden=!divisionMoves(names,tables).length
  add(moves,'h3','Promotion and relegation · Preview')
  add(moves,'p','One up and one down between neighbouring divisions. Complete both tables below to preview the swap. No players move during pre-season.')
  const changes=add(moves,'div','')
  changes.setAttribute('role','status')
  for(const group of divisions){
    const panel=add(box,'details','')
    panel.open=demo
    const name=id=>aliases.get(id)
    const ids=group.active.slice().sort((a,b)=>name(a).localeCompare(name(b),'en'))
    add(panel,'summary',group.name+' · '+ids.length+' players · '+ids.length*(ids.length-1)/2+' fixtures')
    const roster=add(panel,'article','')
    roster.hidden=demo
    add(roster,'h3','Placement review')
    add(roster,'p','Only confirmed weekly matches between selected players count here. Points per visit include busts. Welcome legs and friendlies are excluded. These figures do not assign divisions or earn league points.')
    for(const id of ids){
      const stats=placement.get(id)
      add(roster,'p',name(id)+' · '+(stats?.visits?stats.legs+(stats.legs===1?' leg':' legs')+' · '+(stats.points/stats.visits).toFixed(1)+' per visit':'Awaiting weekly results'))
    }
    if(ids.length<2)continue
    const sandbox=add(panel,'article','')
    add(sandbox,'h3','Try a season · Private preview')
    add(sandbox,'p','Pick possible winners to compare standings. Two points per win, equal points share a place. These choices disappear on refresh and are never published.')
    const table=add(sandbox,'table','')
    add(table,'caption','Projected standings')
    const header=add(add(table,'thead',''),'tr','')
    for(const label of ['Player','P','W','L','Pts'])add(header,'th',label)
    const body=add(table,'tbody','')
    const picks=new Map(),fixtures=[],weeks=[]
    for(let index=1;index<=group.rounds;index++){
      const week=schedule(group,index)
      weeks.push({offset:fixtures.length,...week})
      fixtures.push(...week.fixtures)
    }
    const progress=add(sandbox,'p','')
    progress.setAttribute('role','status')
    function standings(){
      body.replaceChildren()
      const rows=projection(ids,fixtures,picks)
      if(group.active.length===group.roster.length)tables.set(group.name,rows)
      changes.replaceChildren()
      for(const move of divisionMoves(names,tables)){
        add(changes,'p',move.status?move.upper+' / '+move.lower+' · '+move.status:
          name(move.up)+' up to '+move.upper+' · '+name(move.down)+' down to '+move.lower)
      }
      const draft=nextDivisions(names,tables)
      if(draft){
        add(changes,'strong','Next season · Projected groups')
        for(const group of draft)add(changes,'p',group.name+' · '+group.ids.map(name).join(', '))
      }
      for(const entry of rows){
        const tr=add(body,'tr','')
        for(const value of [(picks.size?entry.rank+'. ':'')+name(entry.id),entry.played,entry.won,entry.lost,entry.points])add(tr,'td',value)
      }
      const missing=weeks.map(({fixtures,offset})=>fixtures.filter((_,i)=>!picks.has(offset+i)).length)
      missing.forEach((count,i)=>{
        choose.options[i].text=roundLabels[i]+' · '+(count?count+' left':'Complete')
      })
      jump.hidden=!missing.some(Boolean)
      progress.textContent=picks.size+' of '+fixtures.length+' results selected · '+
        missing.filter(count=>!count).length+' of '+weeks.length+' rounds complete'
      showRun()
    }
    const choose=add(add(sandbox,'label','Preview round'),'select','')
    const roundLabels=weeks.map((week,i)=>'Round '+(i+1)+' · '+weekOffset(start,i))
    roundLabels.forEach((label,i)=>choose.add(new Option(label,i)))
    choose.selectedIndex=Math.min(round,group.rounds)-1
    const games=add(sandbox,'div','')
    function draw(){
      games.replaceChildren()
      const week=weeks[choose.selectedIndex]
      for(const id of week.byes)add(games,'p','Bye · '+name(id))
      week.fixtures.forEach(({players},i)=>{
        const key=week.offset+i
        const select=add(add(games,'label',players.map(name).join(' v ')),'select','')
        select.add(new Option('No result',''))
        players.forEach((id,j)=>select.add(new Option(name(id)+' wins',String(j))))
        select.value=picks.has(key)?String(players.indexOf(picks.get(key))):''
        select.onchange=()=>{
          if(select.value==='')picks.delete(key)
          else picks.set(key,players[Number(select.value)])
          standings()
        }
      })
    }
    choose.onchange=draw
    const jump=add(sandbox,'button','Find first missing result')
    jump.type='button'
    jump.onclick=()=>{
      const index=weeks.findIndex(week=>week.fixtures.some((_,i)=>!picks.has(week.offset+i)))
      if(index<0)return
      choose.selectedIndex=index
      draw()
      const target=Array.from(games.querySelectorAll('select')).find(select=>select.value==='')
      target?.focus()
    }
    const clear=add(sandbox,'button','Clear preview results')
    clear.type='button'
    clear.onclick=()=>{picks.clear();draw();standings()}
    const player=add(add(sandbox,'label','Preview one player’s season'),'select','')
    player.add(new Option('Choose a player',''))
    ids.forEach((id,i)=>player.add(new Option(name(id),String(i))))
    const run=add(sandbox,'div','')
    function showRun(){
      run.replaceChildren()
      if(player.value==='')return
      const id=ids[Number(player.value)]
      const summary=add(run,'p','')
      let wins=0,left=0
      weeks.forEach((week,index)=>{
        const game=week.fixtures.findIndex(f=>f.players.includes(id))
        if(game<0){
          add(run,'p',roundLabels[index]+' · Bye')
          return
        }
        const rival=week.fixtures[game].players.find(p=>p!==id)
        const winner=picks.get(week.offset+game)
        if(winner===id)wins++
        if(winner===undefined)left++
        const open=add(run,'button',roundLabels[index]+' · vs '+name(rival)+' · '+
          (winner===undefined?'Pick result':winner===id?'Won':'Lost'))
        open.type='button'
        open.onclick=()=>{
          choose.selectedIndex=index
          draw()
          games.querySelectorAll('select')[game].focus()
        }
      })
      summary.textContent='Preview · '+wins*2+' points · '+left+' left to play · '+(wins+left)*2+' maximum points'
    }
    player.onchange=showRun
    draw()
    standings()
  }
  if(!demo)add(box,'h2','Weekly suggestions')
}
function previewTimes(box,pairs,gaps,history,aliases){
  // Keep the original draw order for fixture IDs and transaction checks.
  const options=pair=>pair.startsAt?1+pair.alternatives.length:0
  const ordered=[...pairs].sort((a,b)=>options(a)-options(b))
  const counts=[0,0,0]
  for(const pair of ordered)counts[Math.min(2,options(pair))]++
  if(!ordered.length)return
  if(history){
    const n=history.repeats.size
    add(box,'p',n+(n===1?' pairing also appeared':' pairings also appeared')+' in the previous four weeks. This tracks draws only, regardless of whether the match was played.')
    for(const {id,last} of history.rests)
      add(box,'p',aliases.get(id)+' has a bye again. Previous bye in the week of '+last+'.')
  }
  add(box,'p',counts[0]+' with no shared time · '+counts[1]+' with one time · '+counts[2]+' with backup times')
  let previous=-1
  for(const pair of ordered){
    const band=Math.min(2,options(pair))
    if(band!==previous){
      add(box,'h2',['Arrange in weekly chat','One shared time','Backup times available'][band])
      previous=band
    }
    const card=add(box,'article','')
    add(card,'h3',pair.group+' · '+pair.names.join(' v '))
    if(history?.repeats.has(pair))add(card,'p','Last paired in the week of '+history.repeats.get(pair)+'.')
    add(card,'p',pair.startsAt?clock.format(new Date(pair.startsAt))+' · Ireland':
      (gaps.get(pair)||'No shared hour.')+' Players can agree a time in chat, then send and accept an invitation.')
    if(pair.alternatives.length)add(card,'p','Other shared times · '+pair.alternatives.map(at=>clock.format(new Date(at))).join(' or '))
  }
}
function describe(error){
  $('notice').textContent=error.code?'Check admin access and your connection, then try again.':error.message
}
form.oninput=reset
form.onsubmit=async e=>{
  e.preventDefault()
  reset()
  lock(true)
  $('notice').textContent='Checking shared hours and current fixtures…'
  try{
    const preview=await plan()
    if(preview.mode==='intro'){
      add($('season'),'h2',introduction)
      add($('season'),'p',preview.seeds[0].ids.length+' players · All abilities · Week of '+preview.weekOf)
    }else seasonPreview(preview)
    const {pairs,bye,limit,round,ref,key,weekOf}=preview
    const count=pairs.filter(p=>p.startsAt).length
    $('notice').textContent=(preview.mode==='intro'?'Weekly draw':'Round '+round+' of '+limit)+' · '+count+' with shared hours · '+(pairs.length-count)+' to arrange'+(bye?' · Bye for '+bye:'')
    previewTimes($('preview'),pairs,preview.gaps,preview.history,preview.aliases)
    if(preview.warning){
      $('notice').textContent=preview.warning
      $('publish').hidden=true
      $('publish').onclick=null
      return
    }
    if(preview.restart)add($('season'),'p',preview.restart)
    if(!pairs.length)return
    const deadline=previewDeadline(weekOf,pairs)
    const expiry=add($('preview'),'p','Preview valid until '+clock.format(deadline)+' (Irish time). Suggested starts need at least one hour’s notice.')
    function stale(){
      if(Date.now()<=deadline)return false
      $('publish').hidden=true
      $('publish').onclick=null
      $('notice').textContent=expiry.textContent='Preview expired. Preview pairings again to check the remaining times.'
      return true
    }
    if(stale())return
    function checkExpiry(){
      if(!stale())previewTimer=setTimeout(checkExpiry,Math.min(2147483647,deadline-Date.now()+1))
    }
    $('publish').hidden=false
    previewTimer=setTimeout(checkExpiry,Math.min(2147483647,deadline-Date.now()+1))
    $('publish').onclick=async()=>{
      if(stale())return
      const reminder=preview.restart?preview.restart+'\n\n':''
      if(!confirm(reminder+'Have you excluded test players? Publish '+pairs.length+' '+(preview.mode==='intro'?'Introduction League':'ability division')+' pairings for the week of '+weekOf+'?'))return
      if(stale())return
      clearTimeout(previewTimer)
      expiry.remove()
      lock(true)
      try{
        const fresh=await plan()
        if(fresh.warning)throw Error(fresh.warning)
        if(fresh.restart!==preview.restart||fresh.key!==key||fresh.round!==round||fresh.mode!==preview.mode||fresh.rotation!==preview.rotation||
          JSON.stringify(fresh.pairs)!==JSON.stringify(pairs)||fresh.bye!==bye||
          JSON.stringify(fresh.byeIds)!==JSON.stringify(preview.byeIds)||
          JSON.stringify(fresh.seeds)!==JSON.stringify(preview.seeds))throw Error('Week, roster or availability changed. Preview the round again.')
        await runTransaction(db,async tx=>{
          if((await tx.get(ref)).exists())throw Error('Already published.')
          await verifyDrawRoster(pairs,preview.byeIds,preview.aliases,async(kind,id)=>
            (await tx.get(doc(db,kind,id))).data())
          checkDrawTime(weekOf)
          verifyDrawTimes(weekOf,pairs,Date.now())
          tx.set(ref,{weekOf,round,mode:preview.mode,count:pairs.length,start:preview.start,...(round===1?{seeds:preview.seeds}:{}),
            ...(preview.mode==='intro'?{rotation:preview.rotation,games:pairs.map(({players})=>({players})),byes:preview.byeIds}:{})})
          const [opens,closes]=weekBounds(weekOf).map(t=>Timestamp.fromMillis(t))
          pairs.forEach(({players,names,startsAt,group,alternatives},i)=>tx.set(doc(db,'weekly',key+'_'+i),{
            opens,closes,
            players,names,weekOf,group,at:startsAt?Timestamp.fromDate(new Date(startsAt)):null,
            alternatives:alternatives.map(at=>Timestamp.fromDate(new Date(at)))
          }))
        })
        $('notice').textContent='Published. Players can now review their pairings in My fixtures.'
      }catch(error){describe(error)}
      finally{lock(false);$('publish').hidden=true}
    }
  }catch(error){describe(error)}
  finally{lock(false)}
}
let sessionUid,switchingAccount=false
function showAdminSignIn(user){
  const status=$('status')
  status.textContent='Sign in with a verified league admin account in the player area. '
  if(!welcomeReference(location.hash))return
  if(!user){
    add(status,'a','Sign in to open welcome chat').href='player.html'+location.hash
    return
  }
  const change=add(status,'button','Switch account to open chat')
  change.type='button'
  change.onclick=async()=>{
    if(switchingAccount||auth.currentUser?.uid!==user.uid)return
    const id=welcomeReference(location.hash)
    if(!id||!confirm('Sign out of OcheCrew in this browser? This can close games and discard unsaved edits in other tabs. Sign in with your admin account to continue to the chat.'))return
    switchingAccount=true
    change.disabled=true
    try{
      await signOut(auth)
    }catch{
      switchingAccount=false
      if(auth.currentUser?.uid!==user.uid)return location.reload()
      status.firstChild.textContent='Could not sign out. Check your connection and try again. '
      change.disabled=false
      return
    }
    location.replace('player.html#welcome-'+id)
  }
}
onAuthStateChanged(auth,user=>{
  const uid=user?.uid??null
  if(sessionUid!==undefined&&sessionUid!==uid){
    main.hidden=true
    $('welcomeUnread').hidden=true
    $('welcomeUnreadList')?.replaceChildren()
    if(switchingAccount&&!user)return
    location.reload()
    return
  }
  sessionUid=uid
  dashboard(user).catch(error=>{
    if(sessionUid!==uid)return
    const status=$('status')
    if(!navigator.onLine||['unavailable','deadline-exceeded'].includes(error.code)){
      status.textContent='Couldn’t load current league data. Check your connection and try again. '
      add(status,'button','Retry dashboard').onclick=()=>location.reload()
    }else{
      status.textContent='Could not load the admin dashboard. Check your access and try again. '
      add(status,'button','Retry dashboard').onclick=()=>location.reload()
    }
  })
})
