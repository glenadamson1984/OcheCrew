// Each leg uses the existing invitation, scoring and two-party confirmation rules.
// The series ID links legs and fixes the format. Never infer a series from dates.
import {confirmedLeg} from './score.mjs'
export const formats={three:3,five:5,seven:7}
// Keep invitations and cancellations visible in the fixture list, but only
// count legs belonging to the actual sequence through the deciding double.
export function resultRecords(records,table=seriesTable(records)){
  return records.filter(record=>
    (!/^bo[357]_/.test(record.id)||table.has(record.id))&&confirmedLeg(record.data()))
}
export function seriesRecord(records,uid,table=seriesTable(records)){
  let won=0,lost=0
  for(const record of records){
    const round=table.get(record.id)
    if(!round?.winnerId||!record.data().players.includes(uid))continue
    if(round.winnerId===uid)won++
    else lost++
  }
  return won+lost?'Completed best-of matches · '+won+' won · '+lost+' lost':''
}
export function pendingLegs(records,uid,table=seriesTable(records)){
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
    const match=/^(bo([357])_[A-Za-z0-9]{20})_([1-7])(?:_r([1-9]\d{0,3}))?$/.exec(record.id)
    if(!match)continue
    const [,key,limit,number,retry='0']=match
    if(Number(number)>Number(limit))continue
    if(!groups.has(key))groups.set(key,{legs:[],bestOf:Number(limit)})
    const attempts=groups.get(key).legs[Number(number)-1]??=new Map()
    attempts.set(Number(retry),record)
  }
  for(const [key,{legs,bestOf}] of groups){
    if(!legs[0]?.has(0))continue
    const {players,names}=legs[0].get(0).data()
    const wins=[0,0]
    for(let i=0;i<legs.length;i++){
      const attempts=legs[i]
      if(!attempts?.has(0))break
      // Only a cancelled invitation can be replaced. A later ID alone
      // must never supersede a played leg or change who throws first.
      let attempt=0,leg=attempts.get(0)
      if(!players.every((p,j)=>leg.data().players[(j+i)%2]===p))break
      while(leg.data().status==='cancelled'&&attempts.has(attempt+1)){
        const replacement=attempts.get(attempt+1)
        if(!players.every((p,j)=>replacement.data().players[(j+i)%2]===p))break
        leg=replacement
        attempt++
      }
      const m=leg.data()
      const winner=players.indexOf(m.players[m.left.indexOf(0)])
      const confirmed=winner>=0&&confirmedLeg(m)
      if(confirmed)wins[winner]++
      const result=wins.indexOf((bestOf+1)/2)
      const next=confirmed&&result<0&&!legs[i+1]?.has(0)?key+'_'+(i+2):null
      const retry=m.status==='invited'&&attempt<9999?key+'_'+(i+1)+'_r'+(attempt+1):null
      table.set(leg.id,{key,bestOf,number:i+1,names,score:wins.join('–'),champion:result<0?null:names[result],winnerId:result<0?null:players[result],next,retry})
      if(!confirmed||result>=0)break
    }
  }
  return table
}

// Continue only the same two players' existing call. Never start a new call here.
export function callStep(current,records,table,now){
  const leg=records.find(r=>r.id===current)
  const round=table.get(current)
  if(!leg||!round||round.champion!==null)return null
  const m=leg.data()
  if(m.status!=='accepted'||now<m.at.toMillis()||now>=m.at.toMillis()+14400000)return null
  if(m.confirmed.length<2)return {id:current,waiting:false}
  if(!confirmedLeg(m))return null
  if(round.next)return {id:current,waiting:true}
  const next=records.find(r=>{
    const s=table.get(r.id)
    return s?.key===round.key&&s.number===round.number+1
  })
  if(!next)return null
  const other=next.data()
  if(other.status==='cancelled'||other.confirmed.length===2)return null
  const at=other.at.toMillis()
  if(other.status==='invited')return at>now?{id:current,waiting:true}:null
  if(other.status!=='accepted'||now>=at+14400000)return null
  return now<at?{id:current,waiting:true}:{id:next.id,waiting:false}
}
