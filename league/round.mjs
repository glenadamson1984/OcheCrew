// Run against a fixed, verified county roster on the server. Update hours
// between rounds, but keep the same UIDs throughout a round-robin cycle.
// Slots follow the profile's Monday-first Irish local week, starting at 0.
export function countyRound(county, players, round, {weekOf, notBefore = 0} = {}) {
  const starts = weekOf === undefined ? null : irishWeek(weekOf)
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
    let suggestedHour = null
    for (let slot = 0; slot < 168; slot++) {
      if (starts && (starts[slot] === null || starts[slot] < notBefore)) continue
      if (left[slot] === '1' && right[slot] === '1') {
        suggestedHour = slot
        break
      }
    }
    // A missing suggestion requires rescheduling, never an automatic loss.
    const fixture = {players: [a, b], suggestedHour}
    if (starts) fixture.startsAt = suggestedHour === null ? null : new Date(starts[suggestedHour]).toISOString()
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
