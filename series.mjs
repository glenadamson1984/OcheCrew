// Each leg uses the existing invitation, scoring and two-party confirmation rules.
// The series ID links legs and fixes the format. Never infer a series from dates.
export const formats={three:3,five:5,seven:7}
export function pendingLegs(records,uid){
  const table=seriesTable(records)
  const lines=[]
  for(const record of records){
    const round=table.get(record.id)
    if(!round?.next)continue
    const {players,names}=record.data()
    const side=players.indexOf(uid)
    if(side<0)continue
    const action=side===1?'Invite '+names[0]:'Waiting for '+names[1]+' to invite you'
    lines.push(action+' for leg '+(round.number+1)+' · Best of '+round.bestOf+' · '+round.names[0]+' '+round.score+' '+round.names[1])
  }
  return lines
}
export function seriesTable(records){
  const groups=new Map(),table=new Map()
  for(const record of records){
    const match=/^(bo([357])_[A-Za-z0-9]{20})_([1-7])$/.exec(record.id)
    if(!match)continue
    const [,key,limit,number]=match
    if(Number(number)>Number(limit))continue
    if(!groups.has(key))groups.set(key,{legs:[],bestOf:Number(limit)})
    groups.get(key).legs[Number(number)-1]=record
  }
  for(const [key,{legs,bestOf}] of groups){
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
      const result=wins.indexOf((bestOf+1)/2)
      const next=confirmed&&result<0&&!legs[i+1]?key+'_'+(i+2):null
      table.set(leg.id,{bestOf,number:i+1,names,score:wins.join('–'),champion:result<0?null:names[result],next})
      if(!confirmed||result>=0)break
    }
  }
  return table
}
