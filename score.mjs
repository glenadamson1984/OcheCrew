const doubles = [50, ...Array.from({length:20}, (_,i)=>2*(i+1))]
const dart = new Set([0,25,...doubles])
for(let n=1;n<=20;n++) { dart.add(n); dart.add(3*n) }
const totals = new Set(), finishes = new Set()
for(const a of dart) for(const b of dart) {
  for(const c of dart) totals.add(a+b+c)
  for(const d of doubles) finishes.add(a+b+d)
}

export function visit(match, points, doubleOut=false){
  if(match.left.includes(0)) throw Error('This leg has ended.')
  if(!totals.has(points)) throw Error('Enter a possible three-dart score from 0 to 180.')
  const left=match.left.slice(), i=match.visits.length%2
  const remaining=left[i]-points
  if(remaining<0 || remaining===1 || (remaining===0 && !doubleOut)) points=0
  if(points===left[i] && !finishes.has(points)) throw Error('That checkout is impossible. Record a bust or correct the score.')
  left[i]-=points
  return {visits:[...match.visits,points],left}
}

export function undo(match){
  if(!match.visits.length || match.confirmed.length===2) throw Error('No editable visit.')
  const left=match.left.slice(), visits=match.visits.slice()
  left[(visits.length-1)%2]+=visits.pop()
  return {left,visits,confirmed:[]}
}
