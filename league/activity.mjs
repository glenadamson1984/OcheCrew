import {confirmedLeg,validFinish} from '../score.mjs'
import {weekBounds,missedStart} from '../availability.mjs'

function weeklyEnd(record,m){
  if(!m?.weeklyId||record.id!=='wk_'+m.weeklyId)return null
  const at=m.at?.toMillis?.()
  if(!Number.isFinite(at))return null
  try{
    const [start,end]=weekBounds(m.weekOf)
    return at>=start&&at<end?end:null
  }catch{return null}
}

export function firstMatchStep(records,uid,approved,assigned,now){
  if(!approved)return [1,'Complete your welcome leg','Arrange one short leg with an admin. If you’ve already played, check both confirmations and wait for approval.','Welcome options','#welcomeStatus']
  const weekly=records.map(record=>{
    const m=record.data()
    if(!weeklyEnd(record,m)||!m.players?.includes(uid)||m.status!=='accepted')return null
    return m
  }).filter(Boolean).sort((a,b)=>a.at.toMillis()-b.at.toMillis())
  const played=new Set(weekly.filter(m=>m.at.toMillis()<=now&&confirmedLeg(m)).map(m=>m.weekOf))
  if(played.size>1)return null
  if(played.size)return [4,'First weekly match complete','Both players confirmed the result. Come back for your next weekly pairing.','View fixtures','matches.html']
  const match=weekly.find(m=>!missedStart(m,now))
  if(!match)return assigned?
    [2,'Agree a match time','Open your weekly pairing and send or accept an invitation. A chat message alone doesn’t book the match.','Open weekly fixtures','matches.html#weekly']:
    [2,'Ready for the weekly draw','Your welcome leg is approved. Check your available hours before the next draw. Friendlies are separate.','Check my hours','#edit']
  if(!match.left.includes(0))return [3,'Play your weekly match','Use the weekly booking for scoring. After the winning double, both players need to confirm the result.','Open my booking','matches.html#active']
  if(!validFinish(match))return [3,'Check the recorded visits','The scores need review before this result can count. Open the match to review or report it.','Review my match','matches.html']
  if(match.confirmed.includes(uid))return [3,'Waiting for your opponent','You’ve confirmed the result. Your first weekly match counts when your opponent confirms too.','View result','matches.html#active']
  return [3,'Confirm your result','Check the visit history and confirm the final score if it is correct.','Review score','matches.html#active']
}

// An engagement measure by scheduled week, never a points or attendance decision.
export function weeklyActivity(records,included,now){
  const weeks=new Map(),seen=new Set(),current=new Set()
  let matches=0
  for(const record of records){
    const m=record.data()
    const end=weeklyEnd(record,m)
    if(!end||seen.has(record.id)||
      !confirmedLeg(m)||!m.players.every(id=>included.has(id)))continue
    if(m.at.toMillis()>now)continue
    seen.add(record.id)
    if(now<end)matches++
    for(const id of m.players){
      if(now<end)current.add(id)
      if(!weeks.has(id))weeks.set(id,new Set())
      weeks.get(id).add(m.weekOf)
    }
  }
  const players=[...weeks.values()]
  return {first:players.length,returning:players.filter(w=>w.size>=2).length,
    current:current.size,
    matches,waiting:[...included].filter(id=>!weeks.has(id))}
}
