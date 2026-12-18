const irishDate=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',dateStyle:'short'})
export function suggestExtras(first,candidates){
  const days=new Set([irishDate.format(first)])
  const preferred=[],fallback=[]
  for(const time of new Set(candidates)){
    if(time===first)continue
    const day=irishDate.format(time)
    if(days.has(day))fallback.push(time)
    else preferred.push(time)
    days.add(day)
    if(preferred.length===2)break
  }
  return preferred.concat(fallback).slice(0,2)
}

const localSlot=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',weekday:'short',hour:'2-digit',hourCycle:'h23'})
export function available(hours,at){
  const parts=localSlot.formatToParts(at)
  const day=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.find(p=>p.type==='weekday').value)
  const hour=Number(parts.find(p=>p.type==='hour').value)
  return hours?.[day*24+hour]==='1'
}

export function times(match){
  if(match.status==='cancelled')return []
  const choices=match.status==='invited'?match.alternatives||[]:[]
  return [match.at,...choices].map(t=>t.toMillis())
}

export function rankTimes(match,hours,booked,now){
  return times(match).filter(t=>t>now).map(at=>({
    at, fits:available(hours,at), busy:booked.has(at)
  })).sort((a,b)=>Number(a.busy)-Number(b.busy)||Number(b.fits)-Number(a.fits)||a.at-b.at)
}
