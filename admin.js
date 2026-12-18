import {countyRound,fixtureReservations} from './league/round.mjs'
import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js'
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'
import {getFirestore,collection,doc,getDoc,getDocs,query,where,runTransaction,Timestamp} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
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
  const members=(await getDocs(collection(db,'members'))).docs
  const counts=counties.map((_,i)=>members.filter(m=>m.data().county===i).length)
  for(const [label,value] of [['Players',members.length],['Active counties',counts.filter(Boolean).length],['Ready to pair',counts.filter(n=>n>1).length]]){
    const block=add($('stats'),'div','')
    add(block,'strong',value)
    add(block,'span',label)
  }
  counties.forEach((name,i)=>$('county').add(new Option(name+' · '+counts[i],i)))
  $('county').value=String(Math.max(0,counts.findIndex(n=>n>1)))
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
  const county=Number($('county').value),weekOf=$('week').value,round=Number($('round').value)
  const key=county+'_'+weekOf
  const ref=doc(db,'rounds',key)
  if((await getDoc(ref)).exists())throw Error('Suggestions have already been published for this week.')
  const [roster,profiles]=await Promise.all(['members','players'].map(name=>getDocs(query(collection(db,name),where('county','==',county)))))
  const aliases=new Map(roster.docs.map(d=>[d.id,d.data().alias]))
  const players=profiles.docs.filter(d=>aliases.has(d.id)).map(d=>({uid:d.id,...d.data()}))
  if(players.length<2)throw Error('At least two registered players are needed in this county.')
  const limit=players.length-1+players.length%2
  if(round>limit)throw Error('Choose a round between 1 and '+limit+'.')
  const existing=new Map()
  const ids=players.map(p=>p.uid)
  while(ids.length){
    const matches=await getDocs(query(collection(db,'fixtures'),where('players','array-contains-any',ids.splice(0,30))))
    matches.docs.forEach(d=>existing.set(d.id,d.data()))
  }
  const reserved=fixtureReservations([...existing.values()])
  const result=countyRound(county,players,round,{weekOf,notBefore:Date.now()+3600000,reserved})
  const alias=id=>aliases.get(id)
  const pairs=result.fixtures.map(f=>({players:f.players,names:f.players.map(alias),startsAt:f.startsAt}))
  return {ref,key,county,weekOf,round,pairs,bye:result.bye?alias(result.bye):null,limit}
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
    const {pairs,bye,limit,round,ref,key,county,weekOf}=preview
    const count=pairs.filter(p=>p.startsAt).length
    $('notice').textContent='Round '+round+' of '+limit+' · '+count+' with shared hours · '+(pairs.length-count)+' to arrange'+(bye?' · Bye for '+bye:'')
    for(const pair of pairs){
      const card=add($('preview'),'article','')
      add(card,'h3',pair.names.join(' v '))
      add(card,'p',pair.startsAt?clock.format(new Date(pair.startsAt))+' · Ireland':'No shared hour. Players can propose a time.')
    }
    $('publish').hidden=false
    $('publish').onclick=async()=>{
      if(!confirm('Publish '+pairs.length+' pairings for '+counties[county]+' for the week of '+weekOf+'?'))return
      lock(true)
      try{
        const fresh=await plan()
        if(JSON.stringify(fresh.pairs)!==JSON.stringify(pairs)||fresh.bye!==bye)throw Error('Availability changed. Preview the round again.')
        await runTransaction(db,async tx=>{
          if((await tx.get(ref)).exists())throw Error('Already published.')
          tx.set(ref,{county,weekOf,round,count:pairs.length})
          pairs.forEach(({players,names,startsAt},i)=>tx.set(doc(db,'weekly',key+'_'+i),{
            players,names,weekOf,at:startsAt?Timestamp.fromDate(new Date(startsAt)):null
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
