import {rivalSample,tour,rounds,fixture,prizes,nextLeg,settle} from './virtual-game.mjs'
import {formReport} from './virtual-calendar.mjs'
import {cabinet} from './virtual-trophies.mjs'

export const fees=[100,150,200,250]
export const pubPrize=50
export const opening=150
export const local={title:'Canal House Challenge',fee:25,prize:125,name:'Erin Daly',average:42}

// Local reviews are newest first. Older reviews only recorded the outcome
// in the opening sentence, so recognise just those exact templates.
export function localMeetings(state,venue){
  const name=venue==='canal'?local.name:'Jo Lane'
  const title=venue==='canal'?local.title:'The Lantern'
  const games=[]
  for(const m of state.inbox||[]){
    if(m.localVenue!==venue)continue
    let won=m.localWon
    if(typeof won!=='boolean'){
      if(m.body?.startsWith('You beat '+name+' at '+title+'.'))won=true
      else if(m.body?.startsWith('You lost to '+name+' at '+title+'.'))won=false
      else continue
    }
    games.push({name,title,won,day:m.day,scoring:m.scoring})
  }
  return games.reverse()
}

export function localRecord(state,venue){
  const name=venue==='canal'?local.name:'Jo Lane'
  const outcomes=localMeetings(state,venue).map(g=>g.won).reverse()
  const wins=outcomes.filter(Boolean).length
  const last=outcomes[0]
  const change=outcomes.findIndex(won=>won!==last)
  return {name,wins,losses:outcomes.length-wins,last,run:change<0?outcomes.length:change}
}

function localReaction(record,won){
  const {wins,losses,name,last,run}=record
  const score='Head-to-head · You '+(wins+Number(won))+'–'+(losses+Number(!won))+' '+name+'. '
  if(run>=2&&last!==won)return score+(won?'You end':name+' ends')+' a run of '+run+' defeats. '
  if(run&&last===won)return score+(won?'You have':name+' has')+' won '+(run+1)+' in a row. '
  return score
}

export function shortlist(s){
  const funds=balance(s)
  const fee=entryCost(s)
  const event=tour[s.results.length]
  const gap=Math.max(0,(fee||0)-funds)
  const wins=Math.ceil(gap/pubPrize)
  const advice=!event?'Qualifying School and pro fixtures have free entry.':
    !fee?'Your '+event+' entry is paid. Keep your funds for the next event.':
    gap?'You need €'+gap+' more for '+event+'. '+wins+' free Lantern '+(wins===1?'win covers':'wins cover')+' the gap.':
    event+' costs €'+fee+'. Entering would leave €'+(funds-fee)+'.'
  return {advice,available:!!s.parkedLocal||funds>=local.fee,
    risk:!s.parkedLocal&&fee>0&&funds>=fee&&funds-local.fee<fee}
}

export function localMatch(s,confirmed=false){
  if(s.match||s.result)return s
  if(s.parkedLocal)return {...s,match:s.parkedLocal,parkedLocal:null}
  if(!confirmed||balance(s)<local.fee)return s
  const pub=(s.pubCount||0)+1
  const paid=post(s,'local-entry-'+pub,local.title+' · Entry',-local.fee)
  if(paid===s)return s
  const match=nextLeg({name:local.name,average:local.average,pub,local:true,start:501,goal:1,wins:[0,0]})
  return {...paid,match,pubCount:pub}
}

// Migrate only career saves. Honour old results without retroactive entry fees.
export function withBudget(state){
  if(state.ledger)return state
  const ledger=[{id:'opening',label:'Starting funds',amount:opening}]
  const {earnings}=cabinet(state)
  if(earnings)ledger.push({id:'legacy',label:'Recorded prizes before budgeting',amount:earnings})
  if(state.results.length<tour.length&&(state.round>0||state.match?.career)){
    ledger.push({id:entryKey(state),label:'Existing entry · '+tour[state.results.length],amount:0})
  }
  return {...state,ledger}
}

function entryKey(s){
  return 'entry-'+s.season+'-'+s.results.length
}

export function balance(s){
  return s.ledger.reduce((sum,row)=>sum+row.amount,0)
}

export function entryCost(s){
  return s.ledger.some(row=>row.id===entryKey(s))?0:fees[s.results.length]
}

// Preview the active event without posting any prize or simulating future ties.
export function tourRoute(s){
  const event=s.results.length
  if(!tour[event]||s.openingDay!=null||s.result)return null
  const paid=s.ledger.find(row=>row.id===entryKey(s))
  const fee=paid?Math.abs(paid.amount):entryCost(s)
  const stages=rounds.map((label,index)=>{
    const game=index<s.round?s.history?.find(g=>g.season===s.season&&g.event===event&&g.round===index&&g.won):null
    const current=index===s.round
    const day=current||index>s.round?(s.matchDay??0)+7*(index-s.round):game?.day
    const name=current?fixture(event,index,s.target||50).name:game?.name
    return {label,day,name,current,completed:index<s.round,score:game?.wins?.join('–')}
  })
  return {stages,fee,paid:!!paid,exit:prizes[s.round],advance:prizes[s.round+1]}
}

export function post(s,id,label,amount){
  if(s.ledger.some(row=>row.id===id)||balance(s)+amount<0)return s
  return {...s,ledger:[...s.ledger,{id,label,amount}]}
}

export function enter(s,confirmed){
  if(s.openingDay!=null||s.match||s.result||s.plan?.length||s.results.length>=tour.length)return null
  const fee=entryCost(s)
  if(!fee)return s
  if(!confirmed||balance(s)<fee)return null
  return post(s,entryKey(s),'S'+s.season+' · '+tour[s.results.length]+' entry',-fee)
}

// Pub games are side fixtures. Park one separately so the tour can continue.
export function pauseFixture(s){
  if(!s.match||s.result||s.paused)return s
  if(!s.match.pub)return {...s,paused:true}
  return {...s,[s.match.local?'parkedLocal':'parkedPub']:s.match,match:null}
}

export function pubMatch(s){
  if(s.match||s.result)return s
  if(s.parkedPub)return {...s,match:s.parkedPub,parkedPub:null}
  const pub=(s.pubCount||0)+1
  const match=nextLeg({name:'Jo Lane',average:30,pub,start:301,goal:1,wins:[0,0]})
  return {...s,match,pubCount:pub}
}

// Record the settlement and ledger entry in the same save as the final leg.
export function settleBudget(s){
  if(!s.match?.board.left.includes(0))return s
  const next=settle(s)
  const r=next.result
  if(!r)return next
  if(s.match.pub){
    const challenge=!!s.match.local
    const prize=challenge?local.prize:pubPrize
    const label=challenge?local.title:'The Lantern'
    next.result={...r,pub:true,local:challenge}
    const paid=r.won?post(next,'pub-'+s.match.pub,label+' · Win '+s.match.pub,prize):next
    const fee=entryCost(next)
    const recovered=balance(next)<fee&&balance(paid)>=fee
    // Compare 301 and 501 separately. Inbox messages are newest first.
    const venue=challenge?'canal':'lantern'
    const inbox=paid.inbox||[]
    const recent=rivalSample(localMeetings(s,venue))
    const form=formReport(s,r,recent)
    // A confirmed result still counts head-to-head without a scoring sample.
    const outcome=(r.won?'You beat ':'You lost to ')+r.name+' at '+label+'. '
    const advice=recovered?'You can now afford the '+tour[s.results.length]+' entry. The choice is yours.':shortlist(paid).advice
    const body=outcome+localReaction(localRecord(s,venue),r.won)+(form?form.body+' ':'')+'Virtual balance · €'+balance(paid)+'. '+advice
    const message={source:'Mick · Manager',title:recovered?'Back in the draw':label+' · Match review',
      day:s.openingDay??s.plan?.[0]?.day??s.matchDay??0,body,localVenue:venue,localWon:r.won,
      ...(form?{scoring:r.scoring,drillId:form.drillId}:{})}
    if(form)paid.result.form={body,drillId:form.drillId}
    return {...paid,inbox:[message,...inbox]}
  }
  if(r.event===undefined||!r.award)return next
  const paid=post(next,'award-'+s.season+'-'+r.event,'S'+s.season+' · '+tour[r.event]+' prize',r.award)
  if(paid!==next&&r.award===prizes[3])paid.titles++
  return paid
}

// Previewing a pace never confirms an entry or locks the season's difficulty.
function validPace(value){
  return Number.isInteger(value)&&value>=25&&value<=100
}

export function tourPace(state){
  if(state.target)return state.target
  const draft=state.paceDraft
  return draft&&draft.season===state.season&&validPace(draft.value)?draft.value:50
}

export function draftPace(state,value){
  if(!validPace(value)||state.target||state.match||state.result||state.openingDay!=null||
    state.plan?.length||state.results.length>=tour.length||value===tourPace(state))return state
  return {...state,paceDraft:{season:state.season,value}}
}
