// Only completed, mutually confirmed legs contribute to personal statistics.
// Replay net visit totals. Busts are stored as zero. This can check that a
// double finish is possible, but only the players can verify what was thrown.
export function replayLeg(m,rows=null){
  if(m?.status!=='accepted'||!Array.isArray(m.players)||m.players.length!==2||
    m.players[0]===m.players[1]||!Array.isArray(m.left)||m.left.length!==2||
    !Array.isArray(m.visits))return {error:'Invalid leg details'}
  const left=[501,501]
  for(const [i,points] of m.visits.entries()){
    if(!totals.has(points))return {error:'Impossible score on visit '+(i+1)}
    const remaining=left[i%2]-=points
    if(remaining<2&&(remaining!==0||i!==m.visits.length-1||!finishes.has(points)))
      return {error:'Check bust or finish on visit '+(i+1)}
    if(rows)rows.push({side:i%2,points,remaining})
  }
  if(!left.every((n,i)=>n===m.left[i]))return {error:'Recorded balances differ from the visits'}
  return {left,winner:left.indexOf(0)}
}
export function validFinish(m){
  return replayLeg(m).winner>=0
}
export function confirmedLeg(m){
  return Array.isArray(m?.confirmed)&&m.confirmed.length===2&&validFinish(m)&&
    m.players.every(id=>m.confirmed.includes(id))
}
// A signature only makes sense after a valid finish, once per participant.
export function invalidConfirmations(m){
  if(!Array.isArray(m.confirmed))return true
  if(!m.confirmed.length)return false
  return !validFinish(m)||new Set(m.confirmed).size!==m.confirmed.length||
    m.confirmed.some(id=>!m.players.includes(id))
}
function confirmedSide(match,uid){
  return confirmedLeg(match)?match.players.indexOf(uid):-1
}
export function recentForm(matches,uid){
  return matches.flatMap(m=>{
    const side=confirmedSide(m,uid),at=m.at?.toMillis?.()
    if(side<0||!Number.isFinite(at))return []
    return [{at,won:m.left[side]===0,opponent:m.names[1-side],...visitStats(m.visits,side)}]
  }).sort((a,b)=>a.at-b.at).slice(-5)
}
export function playerRecord(matches,uid){
  const record={played:0,wins:0,losses:0,highVisit:0,highFinish:0}
  for(const match of matches){
    const side=confirmedSide(match,uid)
    if(side<0)continue
    record.played++
    if(match.left[side]===0){
      record.wins++
      record.highFinish=Math.max(record.highFinish,match.visits.at(-1))
    }else record.losses++
    for(let i=side;i<match.visits.length;i+=2)
      record.highVisit=Math.max(record.highVisit,match.visits[i])
  }
  return record
}

// A checkout may use fewer than three darts, so average visits, not darts.
export function visitStats(visits,side,players=2){
  if(players!==1&&players!==2)throw Error('Choose one or two players.')
  let count=0,total=0,maximums=0,high=0
  for(let i=side;i<visits.length;i+=players){
    const points=visits[i]
    count++
    total+=points
    high=Math.max(high,points)
    if(points===180)maximums++
  }
  return {count,high,maximums,average:count?(total/count).toFixed(1):'—'}
}

export function recordLine(matches,uid){
  const stats=playerRecord(matches,uid)
  if(!stats.played)return 'Your personal record will appear once both players confirm a result.'
  const visits=matches.flatMap(m=>{
    const side=confirmedSide(m,uid)
    if(side<0)return []
    return m.visits.filter((_,i)=>i%2===side)
  })
  const average=visits.length?(visits.reduce((a,b)=>a+b,0)/visits.length).toFixed(1):'—'
  return 'Confirmed legs · '+stats.wins+' won · '+stats.losses+' lost · '+Math.round(100*stats.wins/stats.played)+'% won · Points per visit '+average+' · Highest visit '+stats.highVisit+' · 180s '+visits.filter(n=>n===180).length+' · Best checkout '+(stats.highFinish||'—')
}

const numbers=Array.from({length:20},(_,i)=>20-i)
const doubles=numbers.map(n=>[2*n,'D'+n]).concat([[50,'Bull']])
const targets=[...numbers.map(n=>[3*n,'T'+n]),...numbers.map(n=>[n,'S'+n]),[25,'25'],...doubles]
const dart=new Set([0,...targets.map(([score])=>score)])
const totals=new Set()
for(const a of dart) for(const b of dart) for(const c of dart) totals.add(a+b+c)
function finishRoutes(endings){
  const routes=new Map(endings.map(([value,label])=>[value,[label]]))
  for(let length=2;length<=3;length++){
    for(const [score,label] of targets){
      for(const [remaining,route] of routes){
        if(route.length===length-1&&!routes.has(score+remaining))
          routes.set(score+remaining,[label,...route])
      }
    }
  }
  return routes
}
const finishes=finishRoutes(doubles)
const byDouble=new Map([['',finishes]])
export function checkout(points,darts=3,preferred=''){
  if(!byDouble.has(preferred)){
    const target=doubles.find(([,label])=>label===preferred)
    if(!target)return null
    byDouble.set(preferred,finishRoutes([target]))
  }
  const route=byDouble.get(preferred).get(points)
  return route&&route.length<=darts?route.join(' → '):null
}

export function visit(match, points, doubleOut=false){
  if(match.left.includes(0)) throw Error('This leg has ended.')
  if(!totals.has(points)) throw Error('Enter a possible three-dart score from 0 to 180.')
  const left=match.left.slice(), i=match.visits.length%left.length
  const remaining=left[i]-points
  if(remaining<0 || remaining===1 || (remaining===0 && !doubleOut)) points=0
  if(points===left[i] && !finishes.has(points)) throw Error('That checkout is impossible. Record a bust or correct the score.')
  left[i]-=points
  return {visits:[...match.visits,points],left}
}

// Even a zero starts a weekly leg and closes the rearrangement options.
export function visitQuestion(match,draft,raw,zeroButton=false){
  const score=draft.patch.visits.at(-1)
  const questions=[]
  if(zeroButton&&raw.trim()&&Number(raw)!==0)
    questions.push('Discard the typed score and record zero?')
  if(match.weeklyId&&match.visits.length===0)
    questions.push('Start this weekly leg with '+score+'? Check that both players are ready. You cannot rearrange while a score is recorded.')
  else if(draft.finish)questions.push(score+' checkout · Did you finish on a double or bull? If not, cancel and use Bust.')
  else if(draft.bust)questions.push(draft.label+'\n\nRecord this visit as zero?')
  return questions.join('\n\n')
}

// Preview the same patch that will be saved, including a bust's zero score.
export function previewVisit(match,raw){
  if(!/^[0-9]{1,3}$/.test(raw))throw Error('Enter a whole number from 0 to 180.')
  const points=Number(raw)
  const side=match.visits.length%match.left.length
  const patch=visit(match,points,true)
  const remaining=patch.left[side]
  if(!remaining)return {patch,label:points+' checkout · Finish on a double or bull',finish:true}
  if(points&&patch.visits.at(-1)===0){
    const reason=points>remaining?'Over the score':'Leaves one'
    return {patch,label:reason+' · Bust scores 0 · '+remaining+' left',bust:true}
  }
  const route=checkout(remaining)
  return {patch,label:remaining+' left'+(route?' · Next checkout '+route:'')}
}

export function undo(match){
  if(!match.visits.length || match.confirmed.length===2) throw Error('No editable visit.')
  const left=match.left.slice(), visits=match.visits.slice()
  left[(visits.length-1)%left.length]+=visits.pop()
  return {left,visits,confirmed:[]}
}
