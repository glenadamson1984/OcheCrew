export const colours=['Red','Blue','Green']
// Use only approved opt-ins. Never pool private availability in the public directory.
export function launchGroups(players){
  const sorted=[...players].sort((a,b)=>a.uid<b.uid?-1:a.uid>b.uid?1:0)
  const groups=[]
  const remaining=new Set(sorted)
  if(sorted.length>100){
    for(let county=0;county<32;county++){
      const local=sorted.filter(p=>p.county===county)
      if(local.length<8)continue
      groups.push({county,players:local})
      local.forEach(p=>remaining.delete(p))
    }
    // Never leave one person without a match.
    if(remaining.size===1)groups.pop().players.forEach(p=>remaining.add(p))
  }
  const pool=sorted.filter(p=>remaining.has(p))
  if(pool.length>=60){
    colours.forEach((name,i)=>groups.push({name,players:pool.filter((_,j)=>j%3===i)}))
  }else if(pool.length)groups.push({name:'Newbie',players:pool})
  return groups
}
export function welcomeOpponent(fixture,reviewer){
  if(fixture.status!=='accepted'||!fixture.players.includes(reviewer)||!fixture.left.includes(0)
    ||!fixture.players.every(uid=>fixture.confirmed.includes(uid)))return null
  return fixture.players.find(id=>id!==reviewer)
}
