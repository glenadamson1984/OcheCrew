import {confirmedLeg} from '../score.mjs'
import {weekBounds} from '../availability.mjs'

// An engagement measure by scheduled week, never a points or attendance decision.
export function weeklyActivity(records,included,now){
  const weeks=new Map(),seen=new Set(),current=new Set()
  let matches=0
  for(const record of records){
    const m=record.data()
    if(!m?.weeklyId||record.id!=='wk_'+m.weeklyId||seen.has(record.id)||
      !confirmedLeg(m)||!m.players.every(id=>included.has(id)))continue
    const at=m.at?.toMillis?.()
    if(!Number.isFinite(at)||at>now)continue
    let start,end
    try{[start,end]=weekBounds(m.weekOf)}catch{continue}
    if(at<start||at>=end)continue
    seen.add(record.id)
    if(now<end)matches++
    for(const id of m.players){
      if(now<end)current.add(id)
      if(!weeks.has(id))weeks.set(id,new Set())
      weeks.get(id).add(m.weekOf)
    }
  }
  const players=[...weeks.values()]
  return {first:players.length,returning:players.filter(w=>w.size>=2).length,
    current:current.size,
    matches,waiting:[...included].filter(id=>!weeks.has(id))}
}
