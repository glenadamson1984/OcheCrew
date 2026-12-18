import {launchGroups,welcomeOpponent} from './league/pool.mjs'
import {countyRound,fixtureReservations} from './league/round.mjs'
import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js'
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'
import {getFirestore,collection,doc,getDoc,getDocs,query,where,setDoc,runTransaction,Timestamp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
const app=initializeApp({
  apiKey:'AIzaSyBo60NLj-UzZ2RlM_Z_YFtUBbGUSm4fUvY',
  authDomain:'ochecrew.firebaseapp.com',projectId:'ochecrew',
  appId:'1:431060381379:web:c61c2422628e0719653c76'
})
const auth=getAuth(app), db=getFirestore(app)
const $=id=>document.getElementById(id)
const counties='Antrim|Armagh|Carlow|Cavan|Clare|Cork|Derry/Londonderry|Donegal|Down|Dublin|Fermanagh|Galway|Kerry|Kildare|Kilkenny|Laois|Leitrim|Limerick|Longford|Louth|Mayo|Meath|Monaghan|Offaly|Roscommon|Sligo|Tipperary|Tyrone|Waterford|Westmeath|Wexford|Wicklow'.split('|')
const form=document.querySelector('form'), main=document.querySelector('main')
const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
function add(parent,tag,text){
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
function reset(){
  $('preview').replaceChildren()
  $('publish').hidden=true
  $('notice').textContent=''
}
function lock(value){
  for(const field of form.elements)field.disabled=value
  $('publish').disabled=value
}
async function dashboard(user){
  if(!user?.emailVerified||!(await getDoc(doc(db,'admins',user.uid))).exists())throw Error()
  fetch('/api/new-member',{method:'HEAD',cache:'no-store'}).then(response=>{
    $('emailHealth').textContent=response.status===204?'Member alerts configured · Delivery unverified.':response.status===503?'Member alerts need email configuration. Check this roster for new players.':'Member alert settings unavailable.'
  }).catch(()=>{$('emailHealth').textContent='Member alert settings unavailable.'})
  const members=(await getDocs(collection(db,'members'))).docs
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
  const reviewed=new Map()
  for(const record of played.docs){
    const opponent=welcomeOpponent(record.data(),user.uid)
    if(opponent)reviewed.set(opponent,record.id)
  }
  const pending=members.filter(m=>!ready.has(m.id)&&m.id!==user.uid)
  const waiting=pending.filter(m=>reviewed.has(m.id)).length
  $('reviewCount').textContent=pending.length+' awaiting approval · '+waiting+' ready for review · '+ready.size+' approved'
  const filter=$('reviewFilter')
  if(!pending.length)filter.value='all'
  filter.onchange=()=>{
    let shown=0
    for(const card of $('review').children){
      card.hidden=filter.value!=='all'&&(filter.value==='ready'?card.dataset.state!=='ready':card.dataset.state==='done')
      if(!card.hidden)shown++
    }
    $('reviewEmpty').hidden=shown>0
  }
  for(const member of [...members].sort((a,b)=>Number(reviewed.has(b.id))-Number(reviewed.has(a.id)))){
    const {alias,county}=member.data()
    const card=add($('review'),'article','')
    card.dataset.state=ready.has(member.id)||member.id===user.uid?'done':reviewed.has(member.id)?'ready':'pending'
    add(card,'h3',alias+' · '+counties[county])
    add(card,'p',opted.has(member.id)?'All-island pool':'County only')
    if(ready.has(member.id))add(card,'p','Approved')
    else if(member.id===user.uid)add(card,'p','Your account · Another admin must review you.')
    else if(reviewed.has(member.id)){
      const approve=add(card,'button','Approve welcome match')
      approve.onclick=async()=>{
        if(!confirm('Did you see a clear board and check scoring during your match with '+alias+'?'))return
        approve.disabled=true
        try{
          await setDoc(doc(db,'approvals',member.id),{fixture:reviewed.get(member.id),reviewer:user.uid})
          location.reload()
        }catch{approve.disabled=false;add(card,'p','Unable to approve. Refresh to check the latest status.')}
      }
    }else{
      add(card,'p','Waiting for a confirmed friendly with you.')
      const arrange=add(card,'button','Arrange welcome leg')
      arrange.type='button'
      arrange.onclick=()=>{
        sessionStorage.setItem('welcomePlayer',member.id)
        location.assign('matches.html#welcome')
      }
    }
  }
  filter.onchange()
  const today=new Date(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Dublin'}).format(new Date())+'T00:00:00Z')
  today.setUTCDate(today.getUTCDate()-(today.getUTCDay()+6)%7)
  for(let i=0;i<2;i++){
    const day=today.toISOString().slice(0,10)
    $('week').add(new Option(day,day))
    today.setUTCDate(today.getUTCDate()+7)
  }
  $('week').selectedIndex=1
  $('status').textContent='All-island pre-season · 32 counties'
  main.hidden=false
}
async function plan(){
  const weekOf=$('week').value,round=Number($('round').value)
  const key='island_'+weekOf
  const ref=doc(db,'rounds',key)
  if((await getDoc(ref)).exists())throw Error('Suggestions have already been published for this week.')
  const [roster,profiles,approvals]=await Promise.all(['pool','players','approvals'].map(name=>getDocs(collection(db,name))))
  const eligible=new Set(approvals.docs.map(d=>d.id))
  const aliases=new Map(roster.docs.map(d=>[d.id,d.data().alias]))
  const players=profiles.docs.filter(d=>aliases.has(d.id)&&eligible.has(d.id)).map(d=>({uid:d.id,...d.data()}))
  if(players.length<2)throw Error('At least two approved all-island players are needed.')
  const existing=new Map()
  const ids=players.map(p=>p.uid)
  while(ids.length){
    const matches=await getDocs(query(collection(db,'fixtures'),where('players','array-contains-any',ids.splice(0,30))))
    matches.docs.forEach(d=>existing.set(d.id,d.data()))
  }
  const reserved=fixtureReservations([...existing.values()])
  const groups=launchGroups(players)
  const pairs=[],byes=[]
  const limit=Math.max(...groups.map(g=>g.players.length-1+g.players.length%2))
  if(round>limit)throw Error('Choose a round between 1 and '+limit+'.')
  for(const group of groups){
    const name=group.name||counties[group.county]
    const size=group.players.length
    if(round>size-1+size%2){byes.push(name+' cycle complete');continue}
    const result=countyRound(0,group.players.map(p=>({...p,county:0})),round,{weekOf,notBefore:Date.now()+3600000,reserved})
    if(result.bye)byes.push(aliases.get(result.bye))
    for(const f of result.fixtures)pairs.push({group:name,players:f.players,names:f.players.map(id=>aliases.get(id)),startsAt:f.startsAt,alternatives:f.alternatives})
  }
  return {ref,key,weekOf,round,pairs,bye:byes.join(', '),limit}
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
    const {pairs,bye,limit,round,ref,key,weekOf}=preview
    const count=pairs.filter(p=>p.startsAt).length
    $('notice').textContent='Round '+round+' of '+limit+' · '+count+' with shared hours · '+(pairs.length-count)+' to arrange'+(bye?' · Bye for '+bye:'')
    for(const pair of pairs){
      const card=add($('preview'),'article','')
      add(card,'h3',pair.group+' · '+pair.names.join(' v '))
      add(card,'p',pair.startsAt?clock.format(new Date(pair.startsAt))+' · Ireland':'No shared hour. Players can propose a time.')
      if(pair.alternatives.length)add(card,'p','Other shared times · '+pair.alternatives.map(at=>clock.format(new Date(at))).join(' or '))
    }
    $('publish').hidden=false
    $('publish').onclick=async()=>{
      if(!confirm('Publish '+pairs.length+' pairings across Ireland for the week of '+weekOf+'?'))return
      lock(true)
      try{
        const fresh=await plan()
        if(JSON.stringify(fresh.pairs)!==JSON.stringify(pairs)||fresh.bye!==bye)throw Error('Availability changed. Preview the round again.')
        await runTransaction(db,async tx=>{
          if((await tx.get(ref)).exists())throw Error('Already published.')
          tx.set(ref,{weekOf,round,count:pairs.length})
          pairs.forEach(({players,names,startsAt,group,alternatives},i)=>tx.set(doc(db,'weekly',key+'_'+i),{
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
onAuthStateChanged(auth,user=>{
  if(!main.hidden){location.reload();return}
  dashboard(user).catch(()=>{$('status').textContent='Sign in with a verified league admin account in the player area.'})
})
