// A check-in records one participant's action, never an automatic decision.
const fourHours=4*60*60*1000
const millis=t=>t?.toMillis?.()
export function checkInOpen(match,uid,now){
  const start=millis(match?.at)
  return !!match?.weeklyId&&match.status==='accepted'&&match.players.includes(uid)
    &&match.confirmed.length<2&&now>=start&&now<start+fourHours
}

export function currentCheckIn(match,row){
  const start=millis(match.at),arrival=millis(row?.arrived)
  if(!match.weeklyId||match.status!=='accepted'||!match.players.includes(row?.uid)
    ||millis(row?.booking)!==start||!Number.isFinite(arrival)||arrival<start||arrival>=start+fourHours)return null
  return arrival
}

// The caller must obtain the booking and previous entry in the same transaction.
export function checkInPatch(match,expected,uid,previous,now,serverTime){
  if(!checkInOpen(match,uid,now)||match.weeklyId!==expected.weeklyId||millis(match.at)!==millis(expected.at))
    throw Error('This booking has changed or the room has closed. Refresh My Fixtures.')
  if(previous&&currentCheckIn(match,{...previous,uid})!==null)return null
  return {booking:match.at,arrived:serverTime()}
}

export function attendanceSummary(match,entries,now){
  if(!match.weeklyId||match.status!=='accepted'||now<millis(match.at))return []
  return match.players.map((uid,i)=>{
    const arrival=currentCheckIn(match,entries.find(row=>row.uid===uid))
    return {name:match.names[i],arrival:arrival!==null&&arrival<=now?arrival:null}
  })
}
