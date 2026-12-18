export function legScore(start,left,darts){
  if(![301,501].includes(start)||!Number.isInteger(left)||left<0||left>start||left===1)
    throw Error('Enter zero or a remaining score from 2 to '+start+'.')
  if(!Number.isSafeInteger(darts)||darts<1)throw Error('Enter your number of darts thrown.')
  const points=start-left
  if(points>darts*60-(left===0?10:0))throw Error('Too few darts for this score. Check the darts thrown.')
  return {points,darts}
}
export function averages(legs){
  if(!legs.length)return null
  const points=legs.reduce((sum,leg)=>sum+leg.points,0)
  const darts=legs.reduce((sum,leg)=>sum+leg.darts,0)
  return {points,darts,one:(points/darts).toFixed(2),three:(3*points/darts).toFixed(2)}
}
