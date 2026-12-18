const numbers=Array.from({length:20},(_,i)=>20-i)
const doubles=numbers.map(n=>[2*n,'D'+n]).concat([[50,'Bull']])
const targets=[...numbers.map(n=>[3*n,'T'+n]),...numbers.map(n=>[n,'S'+n]),[25,'25'],...doubles]
const dart=new Set([0,...targets.map(([score])=>score)])
const totals=new Set()
for(const a of dart) for(const b of dart) for(const c of dart) totals.add(a+b+c)
const finishes=new Map(doubles.map(([value,label])=>[value,[label]]))
for(let length=2;length<=3;length++){
  for(const [score,label] of targets){
    for(const [remaining,route] of finishes){
      if(route.length===length-1&&!finishes.has(score+remaining))
        finishes.set(score+remaining,[label,...route])
    }
  }
}
export function checkout(points,darts=3){
  const route=finishes.get(points)
  return route&&route.length<=darts?route.join(' → '):null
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
