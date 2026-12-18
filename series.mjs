// Each leg uses the existing invitation, scoring and two-party confirmation rules.
// A non-guessable series ID links up to three legs. Never infer a series from dates.
export function seriesTable(records){
  const groups=new Map(),table=new Map()
  for(const record of records){
    const match=/^(bo3_[A-Za-z0-9]{20})_([123])$/.exec(record.id)
    if(!match)continue
    if(!groups.has(match[1]))groups.set(match[1],[])
    groups.get(match[1])[Number(match[2])-1]=record
  }
  for(const [key,legs] of groups){
    if(!legs[0])continue
    const {players,names}=legs[0].data()
    const wins=[0,0]
    for(let i=0;i<legs.length;i++){
      const leg=legs[i]
      if(!leg)break
      const m=leg.data()
      if(m.players[0]!==players[i%2]||m.players[1]!==players[1-i%2])break
      const winner=players.indexOf(m.players[m.left.indexOf(0)])
      const confirmed=m.status==='accepted'&&winner>=0&&players.every(p=>m.confirmed.includes(p))
      if(confirmed)wins[winner]++
      const result=wins.indexOf(2)
      const next=confirmed&&result<0&&!legs[i+1]?key+'_'+(i+2):null
      table.set(leg.id,{number:i+1,names,score:wins.join('–'),champion:result<0?null:names[result],next})
      if(!confirmed||result>=0)break
    }
  }
  return table
}
