import {overlaps,weekBounds} from '../availability.mjs'

// Private dry run only. Inputs are explicitly offered one-hour slots, never
// inferred permission to mentor. No identities or bookings are persisted.
export function welcomePlan(monday,mentors,players,now){
  const [start,end]=weekBounds(monday)
  const people=new Set()
  const offered=person=>{
    if(!person.id||people.has(person.id))throw Error('Expected distinct participants')
    people.add(person.id)
    return [...new Set(person.slots)].filter(at=>Number.isSafeInteger(at)&&at%3600000===0&&
      at>=start&&at+3600000<=end&&at>now&&!overlaps(person.busy||[],at)).sort((a,b)=>a-b)
  }
  // One edge per player, mentor-hour and remaining place. Reverse edges let
  // flexible players move if a later applicant needs their original slot.
  const source=[],sink=[]
  function connect(a,b){
    const forward={to:b,free:true},back={to:a,free:false}
    forward.reverse=back
    back.reverse=forward
    a.push(forward)
    b.push(back)
    return forward
  }
  const hosts=mentors.map(m=>{
    if(!Number.isInteger(m.remaining)||m.remaining<0)throw Error('Invalid remaining capacity')
    const node=[],slots=new Map()
    for(const at of offered(m)){
      const slot=[]
      connect(slot,node)
      slots.set(at,slot)
    }
    return {id:m.id,node,slots,capacity:Math.min(slots.size,m.remaining)}
  })
  const guests=players.map(p=>{
    const node=[],choices=[]
    connect(source,node)
    for(const at of offered(p))for(const host of hosts){
      if(host.slots.has(at))choices.push({at,mentor:host.id,edge:connect(node,host.slots.get(at))})
    }
    return {id:p.id,choices}
  })
  function augment(){
    const queue=[source],via=new Map([[source,null]])
    for(const node of queue){
      for(const edge of node){
        if(!edge.free||via.has(edge.to))continue
        via.set(edge.to,edge)
        if(edge.to===sink){
          for(let e=edge;e;e=via.get(e.reverse.to)){
            e.free=false
            e.reverse.free=true
          }
          return true
        }
        queue.push(edge.to)
      }
    }
    return false
  }
  // Offer one place per mentor first, then expand towards individual limits.
  for(let n=1;n<=Math.max(0,...hosts.map(h=>h.capacity));n++){
    for(const host of hosts)if(host.capacity>=n)connect(host.node,sink)
    while(augment()){}
  }
  return guests.map(({id,choices})=>{
    const chosen=choices.find(c=>!c.edge.free)
    return chosen?{id,mentor:chosen.mentor,at:chosen.at}:
      {id,reason:choices.length?'No remaining mentor place':'No shared time'}
  })
}

export function mentorDemo(select,box){
  const monday='2027-01-04',evening=Date.parse(monday+'T19:00Z')
  const [mon,tue,wed,thu]=[0,1,2,3].map(d=>evening+d*86400000)
  const clock=new Intl.DateTimeFormat('en-IE',{weekday:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Dublin'})
  function draw(){
    const hosts=[{id:'Admin',remaining:2,slots:[mon,tue]}]
    if(+select.value>=1)hosts.push({id:'Mentor A',remaining:2,slots:[tue,wed]})
    if(+select.value>=2)hosts.push({id:'Mentor B',remaining:2,slots:[wed,thu]})
    const guests=[[mon,wed],[mon],[tue],[tue,wed],[thu],[wed,thu]].map((slots,i)=>({id:'Player '+(i+1),slots}))
    const plan=welcomePlan(monday,hosts,guests,0)
    box.replaceChildren()
    const title=document.createElement('strong')
    title.textContent=plan.filter(p=>p.mentor).length+' of 6 matched · '+plan.filter(p=>p.mentor==='Admin').length+' for the admin'
    box.append(title)
    for(const p of plan){
      const line=document.createElement('p')
      line.textContent=p.id+' · '+(p.mentor?p.mentor+' · '+clock.format(p.at):p.reason)
      box.append(line)
    }
  }
  select.onchange=draw
  draw()
}
