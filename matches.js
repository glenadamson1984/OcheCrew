import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js'
import {getAuth} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'
import {getFirestore,collection,doc,getDoc,getDocs,query,where,addDoc,onSnapshot,runTransaction,Timestamp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
import {visit,undo,checkout,playerRecord} from './score.mjs'
import {fixtureCalendar} from './calendar.mjs'

const app=initializeApp({
  apiKey:'AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',
  authDomain:'ochecrew.firebaseapp.com',projectId:'ochecrew',
  appId:'1:431060381379:web:c61c2422628e0719653c76'
})
const auth=getAuth(app), db=getFirestore(app), fixtures=collection(db,'fixtures')
const $=id=>document.getElementById(id)
const notice=s=>$('notice').textContent=s
const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'})
const localSlot=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',weekday:'short',hour:'2-digit',hourCycle:'h23'})
function offerTimes(){
  const select=$('time')
  const hour=3600000, first=Math.ceil((Date.now()+60000)/hour)*hour
  const preferred=document.createElement('optgroup'), other=document.createElement('optgroup')
  preferred.label='Your saved hours'
  other.label='Other times'
  const reserved=new Set(records.filter(r=>r.data().status!=='cancelled').map(r=>r.data().at.toMillis()))
  for(let i=0;i<14*24;i++){
    const at=first+i*hour
    if(reserved.has(at))continue
    const parts=localSlot.formatToParts(at)
    const day=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.find(p=>p.type==='weekday').value)
    const slot=day*24+Number(parts.find(p=>p.type==='hour').value)
    const group=profile.hours?.[slot]==='1'?preferred:other
    group.append(new Option(clock.format(at),String(at)))
  }
  select.replaceChildren(...[preferred,other].filter(g=>g.childElementCount))
  $('hoursHint').textContent=preferred.childElementCount
    ? 'Your saved hours appear first. Existing fixtures and invitations are excluded. Your opponent still needs to accept.'
    : 'No free slots in your saved hours over the next fortnight. Choose another time or edit your hours in the player area.'
}
let uid,profile,records=[],busy=false,timer
function node(parent,tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
async function act(task){
  if(busy)return
  busy=true
  notice('Saving…')
  try{await task();notice('')}
  catch(e){notice(e.code?'Could not save. Check your connection, match time and turn, then refresh.':e.message)}
  finally{busy=false}
}
function button(parent,label,fn,primary=false){
  const b=node(parent,'button',label)
  if(primary)b.className='primary'
  b.onclick=()=>act(fn)
}
function render(){
  clearTimeout(timer)
  // Keep the focused score field mounted across unrelated Firestore updates.
  const active=$('active')
  const existing=new Map(Array.from(active.children,card=>[card.dataset.fixture,card]))
  const liveIds=new Set(records.filter(r=>r.data().confirmed.length<2&&r.data().status!=='cancelled').map(r=>r.id))
  for(const [id,card] of existing)if(!liveIds.has(id))card.remove()
  let position=0
  const now=Date.now()
  $('history').replaceChildren()
  let next=Infinity
  for(const record of records){
    const m=record.data(), me=m.players.indexOf(uid), at=m.at.toMillis()
    const over=m.confirmed.length===2, cancelled=m.status==='cancelled'
    const finished=over||cancelled
    const previous=existing.get(record.id)
    const version=JSON.stringify([m.status,m.visits,m.confirmed,at,at<=now])
    if(!finished && m.status==='accepted' && at>now)next=Math.min(next,at)
    if(!finished && previous && previous.dataset.version===version){
      if(active.children[position]!==previous)active.insertBefore(previous,active.children[position]||null)
      position++
      continue
    }
    previous?.remove()
    const card=document.createElement('article')
    if(finished)$('history').append(card)
    else{
      card.dataset.fixture=record.id
      card.dataset.version=version
      active.insertBefore(card,active.children[position++]||null)
    }
    const turn=m.visits.length%2, winner=m.left.indexOf(0)
    const name=i=>m.names[i]+(i===me?' (you)':'')
    const change=patch=>runTransaction(db,async tx=>{
      const current=(await tx.get(record.ref)).data()
      if(['status','visits','confirmed'].some(k=>JSON.stringify(current[k])!==JSON.stringify(m[k])))
        throw Error('The match changed. Review the latest score and try again.')
      tx.update(record.ref,patch)
    })
    node(card,'h3',name(0)+' v '+name(1))
    node(card,'p',clock.format(at)+' · Ireland')
    if(cancelled){node(card,'p','Cancelled');continue}
    if(m.status==='invited'){
      node(card,'p',me?'You’ve been invited.':'Waiting for your opponent to accept.')
      if(me)button(card,'Accept match',()=>{
        if(records.some(r=>r.id!==record.id&&r.data().status==='accepted'&&r.data().at.toMillis()===at))
          throw Error('You already have an accepted match at this hour.')
        return change({status:'accepted'})
      },true)
      button(card,me?'Decline':'Withdraw invitation',()=>change({status:'cancelled'}))
      continue
    }
    if(at>now){
      node(card,'p','Scheduled · Scoring opens at the start time.')
      if(/^[a-zA-Z0-9_-]{1,48}$/.test(record.id)){
        const link=node(card,'a','Save to calendar (.ics)')
        link.download='ochecrew-match.ics'
        link.href='data:text/calendar;charset=utf-8,'+encodeURIComponent(fixtureCalendar(record.id,at))
        node(card,'small','Includes a 15-minute reminder. Remove the calendar entry yourself if the match is cancelled.')
      }
    }else{
      const scores=node(card,'div','')
      scores.className='scores'
      m.left.forEach((value,i)=>node(node(scores,'div',name(i)),'strong',String(value)))
      if(winner>=0){
        node(card,'p',name(winner)+' won · '+(over?'Confirmed by both players':m.confirmed.includes(uid)?'Waiting for opponent confirmation':'Check the score before confirming'))
        if(!m.confirmed.includes(uid))button(card,'Confirm result',()=>change({confirmed:[...m.confirmed,uid]}),true)
      }else if(turn===me){
        if(m.left[me]<=170){
          const route=checkout(m.left[me])
          node(card,'p',route?'Checkout · '+route:'No three-dart finish. Set up a double for your next turn.')
        }
        const form=node(card,'form','')
        const input=node(node(form,'label','Your visit · 0–180'),'input','')
        input.inputMode='numeric'
        input.pattern='[0-9]{1,3}'
        input.required=true
        node(form,'button','Record visit').className='primary'
        form.onsubmit=e=>{
          e.preventDefault()
          const points=Number(input.value)
          if(points===m.left[me]&&!confirm('Did you finish on a double or bull? If not, cancel and use Bust.'))return
          act(()=>change(visit(m,points,true)))
        }
        button(card,'Bust · 0',()=>change(visit(m,0)))
      }else node(card,'p','Waiting for '+name(turn)+' to throw.')
      if(m.visits.length){
        const log=node(card,'details','')
        node(log,'summary','Visit history · '+m.visits.length)
        const list=node(log,'ol','')
        m.visits.forEach((points,i)=>node(list,'li',name(i%2)+' · '+points))
        if(!over&&turn!==me)button(card,'Undo my last visit',()=>change(undo(m)))
      }
    }
    if(!m.visits.length)button(card,'Cancel match',()=>confirm('Cancel for both players?')&&change({status:'cancelled'}))
  }
  const stats=playerRecord(records.map(record=>record.data()),uid)
  $('record').textContent=stats.played
    ? 'Confirmed legs · '+stats.wins+' won · '+stats.losses+' lost · Highest visit '+stats.highVisit+' · Best checkout '+(stats.highFinish||'—')
    : 'Your personal record will appear once both players confirm a result.'
  $('historyTitle').textContent='Results and cancellations ('+$('history').childElementCount+')'
  if(!$('active').childElementCount)node($('active'),'p','No upcoming matches. Propose a time above or invite someone from your player area.')
  if(Number.isFinite(next))timer=setTimeout(render,Math.max(100,Math.min(2147483647,next-Date.now()+100)))
}
async function start(){
  await auth.authStateReady()
  if(!auth.currentUser?.emailVerified)return notice('Sign in and verify your email in the player area first.')
  uid=auth.currentUser.uid
  profile=(await getDoc(doc(db,'players',uid))).data()
  if(!profile)return notice('Join your county in the player area first.')
  const roster=await getDocs(query(collection(db,'members'),where('county','==',profile.county)))
  $('opponent').add(new Option('Choose a player',''))
  for(const p of roster.docs)if(p.id!==uid)$('opponent').add(new Option(p.data().alias,p.id))
  if($('opponent').length===1)$('book').replaceChildren('You’re the first player here. Share your county link from the player area to find an opponent.')
  if($('invite'))$('book').ontoggle=()=>{if($('book').open)offerTimes()}
  if($('invite'))$('invite').onsubmit=e=>{
    e.preventDefault()
    const other=$('opponent').value, at=Number($('time').value)
    if(at<=Date.now())return notice('Choose a future start time.')
    if(records.some(r=>r.data().status!=='cancelled'&&r.data().at.toMillis()===at))return notice('You already have a match or invitation at this hour.')
    act(async()=>{
      await addDoc(fixtures,{players:[uid,other],names:[profile.alias,$('opponent').selectedOptions[0].text],
        at:Timestamp.fromMillis(at),status:'invited',visits:[],left:[501,501],confirmed:[]})
      $('book').open=false
    })
  }
  onSnapshot(query(fixtures,where('players','array-contains',uid)),{includeMetadataChanges:true},snapshot=>{
    if(snapshot.metadata.hasPendingWrites)return
    records=snapshot.docs.sort((a,b)=>a.data().at.toMillis()-b.data().at.toMillis())
    render()
    document.querySelector('main').hidden=false
    if(!busy)notice('')
  },()=>notice('Fixtures unavailable. Check your sign-in and reload.'))
}
start().catch(()=>notice('Could not load your county. Check your connection and sign in again.'))
