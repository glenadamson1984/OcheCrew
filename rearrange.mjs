import {overlaps,times,moveTimes,inWeek,reservedTimes,blocksAcceptance} from './availability.mjs'

// Patch only an existing booking. Requests never become standalone invitations.
export function rearrange(m,uid,action,values,records,now,stamp){
  if(m.status!=='accepted'||!m.players.includes(uid)||m.visits.length||m.confirmed.length)
    throw Error('Only an unplayed booking can be rearranged.')
  if(action==='dismiss'&&m.move)return {move:null}
  if(!['propose','accept'].includes(action))throw Error('Unknown booking change.')
  validateTimes(m,values,records,now,[m.at.toMillis()],uid,action==='accept')
  if(action==='propose'){
    const offered=moveTimes(m,now)
    if(m.move?.by===uid){
      if(values.length===offered.length&&values.every(at=>offered.includes(at)))
        throw Error('These times are already proposed. Change a time before sending.')
    }else if(values.some(at=>offered.includes(at))){
      throw Error('Your opponent offered this time. Use Accept to move the booking.')
    }
    return {move:{by:uid,options:values.map(t=>stamp(t))}}
  }
  if(values.length!==1||!m.move||m.move.by===uid||
    !m.move.options.some(t=>t.toMillis()===values[0]))
    throw Error('Only the other player can accept an offered time.')
  return {at:stamp(values[0]),move:null,prior:[...(m.prior||[]),m.at]}
}

export function counterTimes(m,uid,values,records,now,stamp){
  if(m.status!=='invited'||m.players[1]!==uid)throw Error('Only the invited player can suggest other times.')
  validateTimes(m,values,records,now,times(m),uid)
  return {at:stamp(values[0]),alternatives:values.slice(1).map(t=>stamp(t))}
}

function validateTimes(m,values,records,now,excluded,uid,accepting=false){
  if(!values.length||values.length>3||
    new Set(values).size!==values.length)throw Error('Choose up to three different times.')
  const reserved=records.flatMap(r=>accepting&&!blocksAcceptance(r,uid)?[]:reservedTimes(r,now,uid))
  for(const at of values){
    if(m.weeklyId&&!inWeek(m.weekOf,at))throw Error('Choose a time within the assigned week.')
    if(!Number.isSafeInteger(at)||at<=now||at>=now+31*86400000||
      excluded.includes(at)||overlaps(reserved,at))
      throw Error('Choose a different future time that is free in your fixtures.')
  }
}

export function bookingKey(m){
  return JSON.stringify([m.weeklyId,m.weekOf,m.players,m.names,m.at.toMillis(),
    m.alternatives?.map(t=>t.toMillis()),m.move?.by,m.move?.options.map(t=>t.toMillis()),
    m.prior?.map(t=>t.toMillis())])
}

// A transaction may retry after an offer expires or another booking arrives.
export function checkBookingUpdate(current,patch,uid,records,now){
  const proposed=patch.at?[patch.at]:patch.move?.options
  if(!proposed)return
  const others=records.filter(record=>record.id!==current.id).map(record=>record.data())
  const game=current.data()
  const accepting=game.status==='invited'&&patch.status==='accepted'&&game.players[1]===uid
  const moving=game.status==='accepted'&&patch.at&&patch.move===null&&
    game.move?.by!==uid&&game.move?.options.some(t=>t.toMillis()===patch.at.toMillis())
  validateTimes(game,proposed.map(t=>t.toMillis()),others,now,[],uid,accepting||moving)
}
