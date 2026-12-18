// Run against a fixed, verified county roster on the server. Update hours
// between rounds, but keep the same UIDs throughout a round-robin cycle.
// Slots follow the profile's Monday-first Irish local week, starting at 0.
export function countyRound(county, players, round) {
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
      if (left[slot] === '1' && right[slot] === '1') {
        suggestedHour = slot
        break
      }
    }
    // A missing suggestion requires rescheduling, never an automatic loss.
    fixtures.push({players: [a, b], suggestedHour})
  }
  return {county, round, rounds, fixtures, bye}
}
