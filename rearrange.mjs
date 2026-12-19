import {overlaps,times,inWeek} from './availability.mjs'

// Patch only an existing booking. Requests never become standalone invitations.
export function rearrange(m,uid,action,values,records,now,stamp){
  if(m.status!=='accepted'||!m.players.includes(uid)||m.visits.length||m.confirmed.length)
    throw Error('Only an unplayed booking can be rearranged.')
  if(action==='dismiss'&&m.move)return {move:null}
  if(!['propose','accept'].includes(action)||!values.length||values.length>3||
    new Set(values).size!==values.length)throw Error('Choose up to three different times.')
  const reserved=records.flatMap(r=>times(r,now))
  for(const at of values){
    if(m.weeklyId&&!inWeek(m.weekOf,at))throw Error('Choose a time within the assigned week.')
    if(!Number.isSafeInteger(at)||at<=now||at>=now+31*86400000||
      at===m.at.toMillis()||overlaps(reserved,at))
      throw Error('Choose a different future time that is free in your fixtures.')
  }
  if(action==='propose')return {move:{by:uid,options:values.map(t=>stamp(t))}}
  if(values.length!==1||!m.move||m.move.by===uid||
    !m.move.options.some(t=>t.toMillis()===values[0]))
    throw Error('Only the other player can accept an offered time.')
  return {at:stamp(values[0]),move:null,prior:[...(m.prior||[]),m.at]}
}

export function bookingKey(m){
  return JSON.stringify([m.players,m.at.toMillis(),m.alternatives?.map(t=>t.toMillis()),m.move?.by,m.move?.options.map(t=>t.toMillis()),m.prior?.length])
}
