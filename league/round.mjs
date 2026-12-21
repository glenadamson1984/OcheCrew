import {available,overlaps,reservedTimes,lastWeeklyOffer} from '../availability.mjs'

export const drawLeadMs=3600000

// Private preview only. Never attach calendar details to a published pair.
export function bookingGaps(pairs,players,{weekOf,notBefore,reserved}){
  const gaps=new Map()
  if(!pairs.some(p=>!p.startsAt))return gaps
  const starts=irishWeek(weekOf)
  const hours=new Map(players.map(p=>[p.uid,p.hours]))
  for(const pair of pairs){
    if(pair.startsAt)continue
    const [a,b]=pair.players.map(id=>hours.get(id))
    const shared=starts.filter((_,i)=>a?.[i]==='1'&&b?.[i]==='1')
    const usable=shared.filter(at=>at!==null)
    const future=usable.filter(at=>at>=notBefore)
    if(!shared.length)gaps.set(pair,'Saved weekly hours do not overlap.')
    else if(!usable.length)gaps.set(pair,'The only shared hours fall on the Irish clock change.')
    else if(!future.length)gaps.set(pair,'All shared times have passed or leave less than an hour’s notice.')
    else if(future.every(at=>pair.players.some(id=>overlaps(reserved.get(id)||[],at))))
      gaps.set(pair,'Other bookings or pending offers cover the remaining shared hours.')
  }
  return gaps
}

export function previewDeadline(weekOf,pairs){
  let deadline=lastWeeklyOffer(weekOf)
  for(const {startsAt,alternatives} of pairs){
    for(const slot of [startsAt,...alternatives]){
      if(slot===null)continue
      const start=Date.parse(slot)
      if(!Number.isFinite(start))throw Error('Check the suggested times and preview again.')
      deadline=Math.min(deadline,start-drawLeadMs)
    }
  }
  return deadline
}

// Compare the entire eligible list before applying the admin's exclusions.
export function reviewedPlayers(profiles,aliases,approved,reviewed,included,admin){
  const eligible=profiles.filter(d=>d.id!==admin&&aliases.has(d.id)&&approved.has(d.id))
  if(eligible.length!==reviewed.size||eligible.some(d=>!reviewed.has(d.id)||reviewed.get(d.id)!==aliases.get(d.id)))
    throw Error('The eligible player list changed. Reload the dashboard, check test accounts and preview again.')
  return eligible.filter(d=>included.has(d.id)).map(d=>({...d.data(),uid:d.id}))
}

// Recheck after roster reads on every transaction retry. A valid preview
// can cross the one-hour lead time before the draw is committed.
export function verifyDrawTimes(weekOf,pairs,now){
  const valid=new Set(irishWeek(weekOf).filter(t=>t!==null&&t>=now+drawLeadMs))
  for(const {startsAt,alternatives} of pairs){
    if(startsAt===null&&!alternatives.length)continue
    const slots=[startsAt,...alternatives].map(t=>Date.parse(t))
    if(slots.length>3||new Set(slots).size!==slots.length||slots.some(t=>!valid.has(t)))
      throw Error('A suggested time is no longer valid. Preview the draw again.')
  }
}

// Run inside the publication transaction so a withdrawal during review
// invalidates the draw, including players scheduled for a bye.
export async function verifyDrawRoster(pairs,byes,aliases,read){
  const ids=[...pairs.flatMap(pair=>pair.players),...byes]
  if(new Set(ids).size!==ids.length)throw Error('A player appears twice. Preview the draw again.')
  // Recheck both calendars on every retry without copying private hours into the draw.
  const suggestions=new Map()
  for(const pair of pairs){
    if(!pair.startsAt)continue
    const slots=[pair.startsAt,...pair.alternatives].map(t=>Date.parse(t))
    for(const id of pair.players)suggestions.set(id,slots)
  }
  await Promise.all(ids.map(async id=>{
    const slots=suggestions.get(id)
    const [member,approval,profile]=await Promise.all([read('pool',id),read('approvals',id),
      slots?read('players',id):null])
    if(!member?.alias||member.alias!==aliases.get(id)||!approval)
      throw Error('Pool membership, player name or approval changed. Refresh the roster and preview the draw again.')
    if(slots?.some(at=>!Number.isFinite(at)||!available(profile?.hours,at)))
      throw Error('A suggested time no longer suits both players. Preview the draw again.')
  }))
}

// Accept server-side fixture data only. Keep both players' commitments private.
export function fixtureReservations(fixtures){
  const reserved=new Map()
  for(const match of fixtures){
    if(match.status==='cancelled'||match.confirmed.length===2)continue
    for(const uid of match.players){
      if(!reserved.has(uid))reserved.set(uid,new Set())
      for(const at of reservedTimes(match,-Infinity,uid))reserved.get(uid).add(at)
    }
  }
  return reserved
}

// Run against a fixed, verified county roster on the server. Update hours
// between rounds, but keep the same UIDs throughout a round-robin cycle.
// Slots follow the profile's Monday-first Irish local week, starting at 0.
export function countyRound(county, players, round, {weekOf, notBefore = 0, reserved = new Map()} = {}) {
  const starts = weekOf === undefined ? null : irishWeek(weekOf)
  if (!(reserved instanceof Map) || (reserved.size && !starts))
    throw new TypeError('Reservations require a dated week and a map of player IDs to booked timestamps')
  if (!Number.isFinite(notBefore) || (notBefore && !starts))
    throw new RangeError('A timestamp cutoff requires a dated week')
  if (!Number.isInteger(county) || county < 0 || county >= 32)
    throw new RangeError('Unknown county')
  const roster = players.filter(p => p.county === county)
  const hours = new Map()
  for (const {uid, hours: availability} of roster) {
    if (typeof uid !== 'string' || !uid || hours.has(uid))
      throw new Error('Missing or duplicate player ID')
    if (typeof availability !== 'string' || !/^[01]{168}$/.test(availability))
      throw new Error('Invalid weekly availability')
    if (reserved.has(uid) && !(reserved.get(uid) instanceof Set))
      throw new TypeError('Expected a set of booked timestamps')
    hours.set(uid, availability)
  }
  const ids = [...hours.keys()].sort()
  if (ids.length % 2) ids.push(null)
  const rounds = Math.max(0, ids.length - 1)
  if (!Number.isInteger(round) || round < 1 || round > rounds)
    throw new RangeError('Round outside this cycle')

  // Keep one position fixed and rotate the others by one place each round.
  const ring = [ids[0], ...ids.slice(round), ...ids.slice(1, round)]
  const fixtures = []
  let bye = null
  for (let i = 0; i < ring.length / 2; i++) {
    const a = ring[i], b = ring[ring.length - 1 - i]
    if (a === null || b === null) {
      bye = a ?? b
      continue
    }
    const left = hours.get(a), right = hours.get(b)
    const bookedA = reserved.get(a) || [], bookedB = reserved.get(b) || []
    const shared = []
    for (let slot = 0; slot < 168; slot++) {
      if (starts && (starts[slot] === null || starts[slot] < notBefore)) continue
      if (left[slot] !== '1' || right[slot] !== '1') continue
      if (starts && (overlaps(bookedA,starts[slot]) || overlaps(bookedB,starts[slot]))) continue
      shared.push(slot)
    }
    const suggestedHour = shared[0] ?? null
    // A missing suggestion requires rescheduling, never an automatic loss.
    const fixture = {players: [a, b], suggestedHour}
    if (starts) {
      const iso = slot => new Date(starts[slot]).toISOString()
      fixture.startsAt = suggestedHour === null ? null : iso(suggestedHour)
      // Offer different days first, filling any spare choices with nearby hours.
      const days = new Map()
      for (const slot of shared) {
        const day = Math.floor(slot / 24)
        if (!days.has(day)) days.set(day,slot)
      }
      fixture.alternatives = [...new Set([...days.values(),...shared])].slice(1,3).map(iso)
    }
    fixtures.push(fixture)
  }
  return {county, round, rounds, fixtures, bye}
}

// Map actual UTC instants to Irish wall-clock slots. Skip missing hours and
// ambiguous repeated hours so both players see a single unambiguous time.
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Dublin', weekday: 'short', hour: '2-digit', hourCycle: 'h23'
})
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
function irishWeek(monday) {
  const base = new Date(monday + 'T00:00:00Z')
  if (base.getUTCDay() !== 1 || base.toISOString().slice(0, 10) !== monday)
    throw new RangeError('Expected a Monday in YYYY-MM-DD format')
  const slots = Array(168).fill(null)
  // Ireland is UTC or UTC+1. Select the local Monday through Sunday only.
  for (let h = -1; h < 168; h++) {
    const instant = base.getTime() + h * 3600000
    const parts = clock.formatToParts(instant)
    const day = weekdays.indexOf(parts.find(part => part.type === 'weekday').value)
    const hour = Number(parts.find(part => part.type === 'hour').value)
    const slot = day * 24 + hour
    if (slot < h || slot > h + 1) continue
    slots[slot] = slots[slot] === null ? instant : null
  }
  return slots
}
