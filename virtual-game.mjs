import {checkout, visit, previewVisit, visitStats} from './score.mjs'

export const tour = ['Galway Harbour Cup','Cork City Open','Belfast Masters','Dublin Grand Final']
export const rounds = ['Quarter-final','Semi-final','Final']
export const prizes = [100,250,500,1000]
export const rivals = ['Rory Flint','Nina Bell','Finn Lake','Lily Byrne','Max Vale','Kate West','Sam Quinn']

// Only career circuit matches use these small variations around the chosen pace.
const profiles=new Map([
  ['Jo Lane',{spread:0.76,setup:20,style:'Steady scorer · Small swings between visits.'}],
  ['Erin Daly',{spread:1.11,setup:31,style:'Streak scorer · Big swings in scoring and a preference for double leaves.'}],
  ['Tess Nolan',{spread:0.74,setup:24,style:'Steady scorer · Keeps most visits close to her target.'}],
  ['Conor Reed',{spread:1.15,setup:20,style:'Risk taker · Big scores mixed with low visits.'}],
  ['Ava Doyle',{spread:0.94,setup:39,style:'Setup specialist · Favours leaving a double.'}],
  ['Remi Laurent',{spread:0.82,setup:32,style:'Patient builder · Steady scoring with an eye on the finish.'}],
  ['Luca Moss',{spread:1.08,setup:15,style:'Power scorer · Pushes for points before setting up a double.'}],
  ['Zara King',{spread:0.7,setup:40,style:'Precision player · Consistent scoring and a strong preference for double leaves.'}],
  ['Rory Flint',{spread:0.72,setup:24,style:'Steady scorer · Smaller swings between visits.'}],
  ['Nina Bell',{spread:1.12,setup:24,style:'Streak scorer · Big visits mixed with quieter turns.'}],
  ['Finn Lake',{spread:0.95,setup:36,style:'Setup specialist · Gives up points to leave a double.'}],
  ['Lily Byrne',{spread:0.82,setup:30,style:'Patient builder · Steady visits and a preference for double leaves.'}],
  ['Max Vale',{spread:1.08,setup:14,style:'Power scorer · Chases points even near a finish.'}],
  ['Kate West',{spread:0.80,setup:16,style:'Rhythm scorer · Keeps an even pace into the finish.'}],
  ['Sam Quinn',{spread:1.06,setup:32,style:'Change of pace · Swings in scoring, then a focus on leaving a double.'}]
])

export function rivalStyle(name){
  return profiles.get(name)?.style||''
}

function validScoring(s){
  return Number.isSafeInteger(s?.visits)&&s.visits>0&&
    Number.isSafeInteger(s.points)&&s.points>=0&&s.points<=180*s.visits
}

// Both the briefing and its breakdown use the last three measured meetings.
export function rivalSample(games,name){
  return (games||[]).filter(g=>typeof g?.won==='boolean'&&(name===undefined||g.name===name)&&validScoring(g.scoring)).slice(-3)
}

// Callers supply confirmed meetings with one rival, in play order.
export function rivalScoring(games,result){
  const recent=rivalSample(games,result?.name).map(g=>g.scoring)
  if(!recent.length)return ''
  const visits=recent.reduce((sum,s)=>sum+s.visits,0)
  const points=recent.reduce((sum,s)=>sum+s.points,0)
  const average=(points/visits).toFixed(1)
  const span=recent.length===1?'last measured meeting':'last '+recent.length+' measured meetings'
  if(!result)return 'You averaged '+average+' points per visit across '+visits+
    (visits===1?' visit':' visits')+' in your '+span+' with this rival.'
  if(!validScoring(result.scoring))return ''
  const current=(result.scoring.points/result.scoring.visits).toFixed(1)
  const trend=current===average?'level with':Number(current)>Number(average)?'above':'below'
  return 'You averaged '+current+' points per visit, '+trend+' your '+average+
    ' average from your '+span+' with '+result.name+'.'
}

export function fixture(event, round, target) {
  return {
    name:rivals[(event*2+round)%rivals.length],
    average:target + event*2 + (round-1)*3
  }
}

// Pick from achievable visit totals. Aim for the requested pace across
// whole legs, allowing for slower visits on doubles and a short last turn.
const totals = []
for(let n=0;n<=180;n++){
  try { visit({left:[501],visits:[]},n); totals.push(n) }
  catch { /* impossible visit */ }
}
export function cpu(left, average, random=Math.random, rival){
  const profile=profiles.get(rival)
  const route = checkout(left)
  const skill = average/100
  if(route){
    const darts = route.split(' → ').length
    const chance = (0.32+skill*0.56)*Math.pow(0.24+skill*0.42,darts-1)
    if(random()<chance)return left
    if(darts===1)return random()<0.65 || left===2 ? 0 : Math.floor(left/2)
  }
  const aim = average*(0.93+0.0023*average) + (random()+random()-1)*average*(profile?.spread??0.95)
  const options = totals.filter(n=>n<=left-2)
  // Prefer setting up a double when close enough.
  const cost = n=>Math.abs(n-aim) - (checkout(left-n,1)?(profile?.setup??24):0)
  return options.reduce((a,b)=>cost(b)<cost(a)?b:a)
}

export function practiceRival(name,average){
  if(!profiles.has(name)||!Number.isInteger(average)||average<22||average>110)return null
  return {name,average,rehearsal:true}
}

// Only reuse the format. Never carry a score, draft or opponent state into a new leg.
export function repeatFormat(card,practice,delta=0){
  if(![-5,0,5].includes(delta))return null
  if(!card||![301,501].includes(card.start)||![1,2,3,5].includes(card.goal))return null
  const {start,goal,rival,average}=card
  if(practice&&(start!==501||goal!==1))return null
  if(rival!=null){
    if(!practice||!practiceRival(rival,average))return null
    const opponent=practiceRival(rival,average+delta)
    return opponent?{...opponent,start,goal}:null
  }
  if(practice&&delta!==0)return null
  if(!Number.isInteger(average)||average<25||average>100)return null
  const target=average+delta
  if(target<25||target>100)return null
  return {name:'CPU',average:target,start,goal}
}

// Repair only the next game's controls in memory. Never rewrite scores or
// fill in missing statistics on an old card. Web stores CPU pace as quick.
export function restoreQuickSetup(saved, defaults){
  const pace='average' in defaults?'average':'quick'
  const alternate=pace==='average'?'quick':'average'
  const format=saved.match??saved.result?.card
  const start=[saved.start,format?.start].find(n=>n===301||n===501)
  const goal=[saved.goal,format?.goal].find(n=>[1,2,3,5].includes(n))
  const average=[saved[pace],saved[alternate],format?.average]
    .find(n=>Number.isInteger(n)&&n>=25&&n<=100)
  return {...saved,start:start??defaults.start,goal:goal??defaults.goal,[pace]:average??defaults[pace]}
}

// Changing setup options alone does not put any played progress at risk.
export function hasGameProgress(state){
  return !!(state?.match||state?.result||state?.size||state?.fixtures?.length||
    state?.results?.length||state?.quickHistory?.length||state?.archive?.length)
}

// A missing slot is different from an unreadable one. Only the former
// permits a new game to start saving without a recovery decision.
export function readStandalone(raw,mode){
  if(raw===null)return null
  const s=JSON.parse(raw)
  const m=s?.match
  const pair=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=0)
  // Summary-only saves can omit legs. Reject malformed rows before rendering
  // or appending a new result, leaving the original storage slot untouched.
  const validLegs=legs=>legs==null||(Array.isArray(legs)&&legs.every(leg=>
    leg&&typeof leg==='object'&&!Array.isArray(leg)&&
    ['number','finish','visits','points','high'].every(key=>leg[key]==null||Number.isInteger(leg[key]))))
  const validCard=card=>card&&pair(card.wins)&&validLegs(card.legs)&&
    (card.rival==null||typeof card.rival==='string')&&
    ['start','goal','average'].every(key=>card[key]==null||Number.isFinite(card[key]))
  const players=Array.isArray(s?.players)&&s.players.every(p=>typeof p?.name==='string')
  if(!s||typeof s!=='object'||Array.isArray(s)||
    ['archive','results','quickHistory'].some(k=>s[k]!=null&&!Array.isArray(s[k]))||
    (s.quickHistory&&!s.quickHistory.every(validCard))||
    (s.result?.card!=null&&!validCard(s.result.card))||!validLegs(m?.quickLegs)||
    (m&&(!pair(m.wins)||!pair(m.board?.left)||![0,1].includes(m.human)||
      !Array.isArray(m.board.visits)||!m.board.visits.every(Number.isInteger)))||
    (s.result&&!pair(s.result.wins))||
    (mode==='cup'&&(s.size||m)&&(!players||!s.results||(!s.champion&&s.players.length<2)))||
    (mode==='league'&&(s.fixtures||m)&&(!players||!s.results||!Array.isArray(s.fixtures)))||
    (!m&&!s.result&&!s.size&&!s.fixtures&&!s.quickHistory&&![301,501].includes(s.start)))
    throw Error('Unreadable game save')
  // Reconstruct only from complete, legal traces. Never persist during load.
  if(m&&[301,501].includes(m.start)){
    const previous=previousFromTrace(m)
    if(previous||m.previous!=null)m.previous=previous
  }
  return s
}

function verifiedBalances(start,board){
  const {visits,left}=board
  const balances=[start,start]
  for(let i=0;i<visits.length;i++){
    const side=i%2
    const points=visits[i]
    if(balances.includes(0))return null
    try{
      const turn=visit({left:[balances[side]],visits:[]},points,true)
      if(turn.visits[0]!==points)return null
      balances[side]=turn.left[0]
    }catch{return null}
  }
  if(!balances.every((n,i)=>n===left[i]))return null
  return balances
}

function previousFromTrace({start,human,board}){
  const balances=verifiedBalances(start,board)
  if(!balances)return null
  const {visits,left}=board
  // A player checkout has no CPU response to unwind.
  if(left[human]===0){
    if(visits.length%2===human)return null
    balances[human]=visits.at(-1)
    return {left:balances,visits:visits.slice(0,-1)}
  }
  return priorTurn(board,human)
}

export function nextLeg(match,random=Math.random){
  const human = (match.wins[0]+match.wins[1])%2
  let board = {left:[match.start,match.start],visits:[]}
  if(human)board=visit(board,cpu(match.start,match.average,random,(match.career||match.pro||match.pub||match.rehearsal)?match.name:undefined))
  return {...match,human,board,previous:null}
}

// Bind redo to the exact restored board. No replay data travels in a save.
const undoneVisits=new WeakMap()

// Only the exact edited board can restore its last correction. A shallow
// snapshot avoids retaining earlier undo chains or reviving stale redo.
const corrections=new WeakMap()

export function correctionUndoLabel(match){
  const edit=corrections.get(match.board)
  if(!edit||match.paused)return ''
  return 'Undo correction · Visit '+(edit.index+1)+' → '+edit.board.visits[edit.index]
}

export function undoCorrection(match){
  const edit=corrections.get(match.board)
  if(!edit||match.paused)return match
  const board=edit.board
  return {...match,board,previous:priorTurn(board,match.human)}
}

// The restored board is at the start of a human turn. Earlier completed
// turns always have two net totals, even when either side busted.
function priorTurn({visits,left},human){
  if(visits.length<human+2||visits.length%2!==human)return null
  const balances=left.slice()
  balances[human]+=visits.at(-2)
  balances[1-human]+=visits.at(-1)
  return {left:balances,visits:visits.slice(0,-2)}
}

// All later visits are non-negative net scores. Leaving at least two now
// guarantees no earlier visit would have finished or busted after the edit.
export function visitEdit(match,index,raw,byLeft=false){
  const {board,human}=match
  if(match.paused||board.left.includes(0)||board.visits.length%2!==human||
     !Number.isInteger(index)||index<0||index>=board.visits.length||index%2!==human)
    return {label:'Only your scores in an active leg can be edited.'}
  // Rewind only the player's visits, including the one being replaced.
  let before=board.left[human]
  for(let i=index;i<board.visits.length;i+=2)before+=board.visits[i]
  if(raw==='')return {label:'Started on '+before+' · Originally left '+(before-board.visits[index])+'.'}
  if(!/^[0-9]{1,3}$/.test(raw))return {label:byLeft?'Enter points left after this visit.':'Enter a visit total from 0 to 180.'}
  const old=board.visits[index]
  let points=Number(raw)
  if(byLeft){
    if(points<2)return {label:'Use Undo for a finish. For a bust, enter '+before+' left.'}
    if(points>before)return {label:'You started this visit on '+before+'.'}
    points=before-points
  }
  if(old===points)return {label:'Enter a different score.'}
  const left=board.left.slice()
  left[human]+=old-points
  if(left[human]<2)return {label:'Use Undo to replay a checkout or bust.'}
  try{visit({left:[match.start],visits:[]},points,true)}
  catch{return {label:'Enter a possible three-dart total.'}}
  const visits=board.visits.slice()
  visits[index]=points
  const updated={...board,left,visits}
  corrections.set(updated,{index,board:{...board}})
  const after=before-points
  const route=checkout(left[human])
  const then=index+2<visits.length?' · '+after+' left after visit '+(index+1):''
  return {label:old+' → '+points+' scored'+then+' · Now '+left[human]+' left'+(route?' · Checkout '+route:''),
    // Convert at this visit, before any later scores are deducted.
    alternate:String(byLeft?points:after),
    match:{...match,board:updated,previous:priorTurn(updated,human)}}
}

export function correctionLine(match){
  const parts=[]
  function describe(label,before,after,target){
    const i=before.visits.length
    const reply=after.visits[i+1]
    const you=target.left[match.human],cpu=target.left[1-match.human]
    const outcome=you===0||cpu===0
      ? (you===0?'Your':'CPU')+' checkout · Confirm leg to count it'
      : 'Left · You '+you+' · CPU '+cpu
    parts.push(label+' · You '+after.visits[i]+(reply==null?'':' · CPU '+reply)+' → '+outcome)
  }
  if(match.previous)describe('Undo',match.previous,match.board,match.previous)
  if(canRedoVisit(match)){
    const next=undoneVisits.get(match.board)
    describe('Redo',match.board,next,next)
  }
  return parts.join('\n')
}

export function undoVisit(match){
  if(!match.previous||match.paused)return match
  const board={...match.previous}
  undoneVisits.set(board,match.board)
  return {...match,board,previous:priorTurn(board,match.human)}
}

export function canRedoVisit(match){
  return !match.paused&&undoneVisits.has(match.board)
}

export function redoVisit(match){
  if(!canRedoVisit(match))return match
  return {...match,board:undoneVisits.get(match.board),previous:match.board}
}

export function play(match,raw,approve=()=>true,random=Math.random){
  const {board,human,average}=match
  const draft=previewVisit(board,raw)
  if((draft.finish||draft.bust)&&!approve(draft))return match
  let next=draft.patch
  if(!draft.finish){
    const reply=cpu(next.left[1-human],average,random,(match.career||match.pro||match.pub||match.rehearsal)?match.name:undefined)
    next=visit(next,reply,true)
  }
  return {...match,previous:board,board:next}
}

// Count only accepted legs, using the player's side after each change of throw.
// An older match can be missing earlier legs. Never present a partial average.
function tourScoring(m){
  const legs=m.wins[0]+m.wins[1]
  const prior=m.scoring||{legs:0,points:0,visits:0,high:0}
  if(prior.legs!==legs||!Array.isArray(m.board.visits))return null
  const visits=m.board.visits.filter((_,i)=>i%2===m.human)
  if(!visits.length)return null
  // Old saves can have totals but no breakdown for earlier legs.
  const rhythm=legs?prior.rhythm:{turns:0,hits:0}
  const includeRhythm=(m.career||m.pro)&&rhythm&&m.start===501
  const counts=includeRhythm?{...rhythm}:null
  if(counts){
    let left=m.start
    for(const points of visits){
      if(left<=170)break
      counts.turns++
      if(points>=60)counts.hits++
      left-=points
    }
  }
  return {
    ...(counts?{rhythm:counts}:{}),
    legs:legs+1,
    points:visits.reduce((sum,n)=>sum+n,prior.points),
    visits:prior.visits+visits.length,
    high:visits.reduce((best,n)=>Math.max(best,n),prior.high)
  }
}

// Commit results only after the player accepts the last visit.
export function settle(state){
  const {match:m}=state
  const winner=m.board.left.indexOf(0)
  if(winner<0)throw Error('Leg still in progress')
  const side=winner===m.human?0:1
  const wins=m.wins.slice()
  wins[side]++
  const scoring=m.career||m.pro||m.pub?tourScoring(m):null
  if(wins[side]<m.goal)return {...state,match:nextLeg({...m,wins,...(scoring?{scoring}:{})})}
  const result={name:m.name,wins,won:side===0}
  if(scoring){
    result.scoring=scoring
    const target=finalLegTarget(m)
    if(target)result.practiceFinish=target
  }
  if(!m.career)return {...state,match:null,result}
  const round=state.round
  const done=side===1||round===2
  const place=side===1?round:round+1
  const results=done?[...state.results,place]:state.results
  return {...state,results,round:done?0:round+1,match:null,
    result:{...result,...(place===0?{fixedDraw:true}:{}),event:state.results.length,round,award:done?prizes[place]:0}}
}

// Walk back from the saved board. A zero doesn't tell us why a visit scored nothing.
export function legHistory({board,human}){
  const left=board.left.slice()
  const rows=[]
  for(let i=board.visits.length-1;i>=0;i--){
    const side=i%2
    const points=board.visits[i]
    rows.push({player:side===human,points,left:left[side]})
    left[side]+=points
  }
  return rows
}

// Net visit totals only. A recorded zero could be a miss or a bust.
// Older summary-only legs have no reliable sequence to reconstruct.
export function replayFrames(start,leg){
  const trace=leg?.trace
  if(![301,501].includes(start)||!Array.isArray(trace)||!trace.length||trace.length>256||
      !Number.isInteger(leg.number)||leg.number<1)return []
  const human=(leg.number-1)%2
  const left=[start,start],frames=[]
  let visits=0,points=0,high=0
  for(const [i,value] of trace.entries()){
    const side=i%2
    const player=side===human
    if(!Number.isInteger(value)||value<0||value>180)return []
    // Validate the recorded score using the same double-out rules as live play.
    try{
      const after=visit({left:[left[side]],visits:[]},value,true)
      if(after.visits[0]!==value)return []
      left[side]=after.left[0]
    }catch{return []}
    if((left[side]===0)!==(i===trace.length-1))return []
    if(player){visits++;points+=value;high=Math.max(high,value)}
    frames.push({player,value,you:left[human],opponent:left[1-human]})
  }
  if(leg.won!==(left[human]===0)||trace.at(-1)!==leg.finish||
      visits!==leg.visits||points!==leg.points||high!==leg.high)return []
  return frames
}

// A visit total cannot tell us whether a dart was aimed at double.
export function unfinishedChances(frames){
  const chances=[]
  frames.forEach(({player,you,value},index)=>{
    const points=you+value
    if(player&&you>0&&checkout(points))chances.push({index,points})
  })
  return chances
}

// Derive both sides from complete, validated legs only. A finishable
// starting balance tells us nothing about darts aimed at a double.
export function checkoutReport({start,legs,wins}){
  if(!Array.isArray(legs)||!legs.length||!Array.isArray(wins)||wins.length!==2||
    legs.length!==wins[0]+wins[1])return null
  const player={chances:0,made:0},opponent={chances:0,made:0}
  const playerVisits=[],cpuVisits=[]
  const unfinished=new Map()
  for(const [index,leg] of legs.entries()){
    if(leg?.number!==index+1)return null
    const frames=replayFrames(start,leg)
    if(!frames.length)return null
    for(const frame of frames){
      const visits=frame.player?playerVisits:cpuVisits
      visits.push(frame.value)
      const side=frame.player?player:opponent
      const left=frame.player?frame.you:frame.opponent
      const before=left+frame.value
      if(!checkout(before))continue
      side.chances++
      if(left===0)side.made++
      else if(frame.player)unfinished.set(before,(unfinished.get(before)||0)+1)
    }
  }
  if(player.made!==wins[0]||opponent.made!==wins[1])return null
  // Stable sort keeps the earliest opportunity first when counts tie.
  const retries=Array.from(unfinished,([points,count])=>({points,count}))
    .sort((a,b)=>b.count-a.count)
  return {player,opponent,retry:retries[0]??null,retries,
    scoring:[scoringLine('You',playerVisits),scoringLine('CPU',cpuVisits)]}
}

// Include every committed turn, regardless of the history filter or typed draft.
export function legScoring({start,human,board}){
  if(![301,501].includes(start)||![0,1].includes(human)||
    !Array.isArray(board?.visits)||!board.visits.length||!Array.isArray(board.left)||
    board.left.length!==2||!verifiedBalances(start,board))return null
  const sides=[[],[]]
  board.visits.forEach((points,i)=>sides[i%2].push(points))
  return [scoringLine('You',sides[human]),scoringLine('CPU',sides[1-human])]
}

// Routes are suggestions for the board at the start of a committed turn.
// A zero can be a bust or a miss, so never infer attempts at double.
export function legComparison(match){
  const lines=legScoring(match)
  if(!lines)return null
  const seen=new Set()
  for(const row of legHistory(match)){
    if(!row.player||row.left===0)continue
    const before=row.left+row.points
    if(seen.has(before))continue
    const route=checkout(before)
    if(!route)continue
    if(!seen.size)lines.push('Routes to practise · Recent scores you had a chance to finish')
    lines.push(before+' · '+route)
    seen.add(before)
    if(seen.size===3)break
  }
  return lines
}

// Use actual visits including zeros. The bands are mutually exclusive.
function scoringLine(name,visits){
  const {count,average,high,maximums}=visitStats(visits,0,1)
  if(!count)return name+' · No visits'
  const tons=visits.filter(n=>n>=100&&n<140).length
  const big=visits.filter(n=>n>=140&&n<180).length
  return name+' · '+count+(count===1?' visit':' visits')+' · '+average+' per visit · High '+high+
    '\n100–139 × '+tons+' · 140–179 × '+big+' · 180 × '+maximums
}

export function checkoutSummary({player,opponent}){
  const line=side=>side.chances?side.made+' of '+side.chances:'no chances'
  return 'You · '+line(player)+'   /   CPU · '+line(opponent)
}

export function nextChance(chances,index){
  return (chances.find(c=>c.index>index)??chances[0])?.index
}

// Keep original frame indices for checkout practice and the actual balances.
// From a CPU turn, show the preceding player visit, or their first if CPU opened.
export function replaySteps(frames,index,mine){
  const indices=[]
  frames.forEach((frame,i)=>{if(!mine||frame.player)indices.push(i)})
  const count=indices.length
  if(!count)return null
  const position=Math.max(0,indices.findLastIndex(i=>i<=index))
  return {index:indices[position],position,count,
    previous:indices[(position+count-1)%count],next:indices[(position+1)%count]}
}

export function replayLine(frame,rival){
  const who=frame.player?'You':rival
  const action=frame.you===0||frame.opponent===0?' checked out ':' scored '
  return who+action+frame.value+' · You '+frame.you+' · '+rival+' '+frame.opponent
}

function legCard(m){
  const {human,board}=m
  const visits=board.visits.filter((_,i)=>i%2===human)
  return {
    number:m.wins[0]+m.wins[1]+1,
    won:board.left[human]===0,
    finish:board.visits.at(-1),
    ...(board.visits.length<=256?{trace:board.visits.slice()}:{}),
    points:visits.reduce((total,n)=>total+n,0),
    visits:visits.length,
    high:visits.reduce((best,n)=>Math.max(best,n),0)
  }
}

// Store only a practice target on the result, never the career visit trace.
function finalLegTarget(m){
  if(!Array.isArray(m.board.visits)||m.board.visits.length>256)return null
  const leg=legCard(m)
  if((leg.number-1)%2!==m.human)return null
  const frames=replayFrames(m.start,leg)
  const last=frames.at(-1)
  if(!last||last.you!==m.board.left[m.human]||last.opponent!==m.board.left[1-m.human])return null
  return unfinishedChances(frames).at(-1)?.points??leg.finish
}

export function careerFinish(result){
  const points=result?.practiceFinish
  return Number.isInteger(points)&&checkout(points)?points:null
}

// Compact scorecards for standalone Quick Match only. Older saves may start mid-match.
export function confirmQuick(state){
  const m=state.match
  if(!m||m.career!==false||m.pub||m.pro||!m.board.left.includes(0))return state
  const next=settle(state)
  const {start,goal,average}=m
  const leg=legCard(m)
  const legs=[...(m.quickLegs||[]),leg]
  if(next.match)return {...next,match:{...next.match,quickLegs:legs}}
  const card={start,goal,average,wins:next.result.wins,legs,...(m.rehearsal?{rival:m.name}:{})}
  return {...next,result:{...next.result,card},quickHistory:[card,...(state.quickHistory||[])].slice(0,10)}
}

// History is newest first. Only a completed race can contribute a result.
// Weight scoring by visits, keeping each match separate in the trend.
export function quickForm(history,card){
  if(!repeatFormat(card,false))return null
  const {start,goal,average}=card
  const trend=[]
  let wins=0,points=0,visits=0,best=null
  for(const c of history.slice(0,10)){
    if(c.start!==start||c.goal!==goal||c.average!==average||c.rival!=null)continue
    const [player,cpu]=c.wins
    if(Math.max(player,cpu)!==goal||Math.min(player,cpu)>=goal)continue
    const stats=cardStats(c)
    if(!stats||stats.average==='—'||c.legs.at(-1).won!==(player===goal))continue
    trend.push(stats.average)
    if(player===goal)wins++
    for(const leg of c.legs){
      points+=leg.points
      visits+=leg.visits
      if(leg.won&&(best===null||leg.visits<best))best=leg.visits
    }
  }
  if(trend.length<2)return null
  return {count:trend.length,wins,average:(points/visits).toFixed(1),trend:trend.reverse(),best}
}

// Practice history is newest first. A named rival has a different playing
// style from the generic CPU, even at the same target average.
export function practiceForm(cards,average,rival){
  if(!Array.isArray(cards))return null
  const legs=[]
  for(const c of cards.slice(0,10)){
    if(c?.start!==501||c.goal!==1||c.average!==average||c.rival!==rival||c.legs?.length!==1)continue
    const leg=c.legs[0]
    if(typeof leg?.won!=='boolean'||!leg.visits||!recordedScoring(501,leg))continue
    // Legacy summaries may omit the final tally. When present it must agree.
    if(c.wins!=null&&(c.wins[0]!==Number(leg.won)||c.wins[1]!==Number(!leg.won)))continue
    if(leg.number!=null&&leg.number!==1)continue
    legs.push(leg)
  }
  if(!legs.length)return null
  const wins=legs.filter(l=>l.won)
  const points=legs.reduce((sum,l)=>sum+l.points,0)
  const visits=legs.reduce((sum,l)=>sum+l.visits,0)
  return {
    wins:wins.length,count:legs.length,
    best:wins.length?Math.min(...wins.map(l=>l.visits)):null,
    average:(points/visits).toFixed(1),
    trend:legs.slice(0,5).reverse().map(l=>(l.points/l.visits).toFixed(1))
  }
}

// Capture the same comparison shown during play before the oldest leg expires.
export function confirmPractice(state){
  const next=confirmQuick(state)
  if(next===state||next.match||!next.result?.won)return next
  const {average,rival}=next.result.card
  const previousBest=practiceForm(state.quickHistory,average,rival)?.best
  return previousBest?{...next,result:{...next.result,previousBest}}:next
}

export function practiceResult(result){
  const {card,previousBest,won}=result||{}
  if(!won||!card||!Number.isSafeInteger(previousBest)||previousBest<3)return ''
  const visits=practiceForm([card],card.average,card.rival)?.best
  if(!visits)return ''
  if(visits===previousBest)return 'Matched your recent best of '+visits+' visits'
  return (visits<previousBest?'Beat your recent best':'Leg won')+' · '+visits+' visits · Previous best '+previousBest
}

// Count the player's upcoming visit from the board so undo and resume stay in sync.
export function practiceBenchmark(cards,m){
  if(m.start!==501||m.goal!==1||m.board.left.includes(0)||m.board.visits.length%2!==m.human)return ''
  const best=practiceForm(cards,m.average,m.rehearsal?m.name:undefined)?.best
  if(!best)return ''
  const visit=Math.floor(m.board.visits.length/2)+1
  const summary='Visit '+visit+' · Best recent win in '+best+' visits'
  if(visit>best||!finishDarts(m.board.left[m.human]))return summary
  return summary+(visit<best?' · Check out now to beat it':' · Check out now to match it')
}

// Use all legal doubles, independent of the player's preferred route.
export function finishDarts(points){
  if(!Number.isInteger(points)||points<2||points>170)return null
  for(let darts=1;darts<=3;darts++){
    if(checkout(points,darts))return darts
  }
  return 0
}

export function finishWindow(points){
  const darts=finishDarts(points)
  if(darts===null)return ''
  return darts?darts+'-dart finish':'No finish this visit'
}

// A summary may have points and visits even when its high or checkout is missing.
function recordedScoring(start,leg){
  if(!leg||![301,501].includes(start))return false
  const {points,visits,trace}=leg
  return Number.isSafeInteger(visits)&&visits>=0&&Number.isInteger(points)&&
    points>=0&&points<=Math.min(start,180*visits)&&
    (typeof leg.won!=='boolean'||leg.won===(points===start))&&
    (trace==null||replayFrames(start,leg).length>0)
}

export function legSummary(start,leg,rival='CPU'){
  const finish=typeof leg.won==='boolean'&&checkout(leg.finish)
    ?(leg.won?'You':rival)+' checked out '+leg.finish:'Checkout unavailable'
  const scoring=recordedScoring(start,leg)&&leg.visits>0
    ?'Your scoring · '+leg.points+' points in '+leg.visits+(leg.visits===1?' visit':' visits')+
      ' · '+(leg.points/leg.visits).toFixed(1)+' per visit':''
  return {finish,scoring}
}

export function cardStats({start,legs,wins}){
  if(!Array.isArray(legs)||!legs.length||legs.length!==wins[0]+wins[1])return null
  let visits=0,points=0,high=0,finish=0,won=0
  for(const leg of legs){
    if(!recordedScoring(start,leg)||typeof leg.won!=='boolean'||
      !Number.isInteger(leg.high)||leg.high<0||leg.high>Math.min(180,leg.points)||
      leg.points>leg.high*leg.visits)return null
    visits+=leg.visits
    points+=leg.points
    high=Math.max(high,leg.high)
    if(leg.won){
      won++
      if(!checkout(leg.finish)||leg.finish>leg.high)finish=null
      else if(finish!==null)finish=Math.max(finish,leg.finish)
    }
  }
  if(won!==wins[0])return null
  return {average:visits?(points/visits).toFixed(1):'—',high:visits?high:'—',finish}
}
