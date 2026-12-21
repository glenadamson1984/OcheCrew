import test from 'node:test'
import {replayLeg,previewVisit,visitQuestion} from '../score.mjs'
test('both scoring controls protect the first weekly visit and a typed score survives an accidental bust click',()=>{
  const opening={weeklyId:'week',visits:[],left:[501,501]}
  const ask=(m,raw,bust=false)=>visitQuestion(m,previewVisit(m,bust?'0':raw),raw,bust)
  assert.match(ask(opening,'60'),/Start this weekly leg with 60/)
  assert.match(ask(opening,'0'),/Start this weekly leg with 0/)
  assert.match(ask(opening,'',true),/Start this weekly leg with 0/)
  assert.equal(ask({...opening,weeklyId:null},'60'),'')
  const later={...opening,visits:[60,180,0,180,0,101,0],left:[441,40]}
  assert.match(ask(later,'40',true),/Discard/)
  assert.equal(ask(later,'',true),'')
  assert.equal(ask(later,'20'),'')
  assert.match(ask(later,'40'),/double or bull/)
  assert.match(ask(later,'39'),/Leaves one/)
})
test('live preview uses the throwing player’s balance and never mutates the leg',()=>{
  const match={left:[441,40],visits:[60,180,0,180,0,101,0]}
  const draft=previewVisit(match,'8')
  assert.match(draft.label,/32 left.*D16/)
  assert.deepEqual(draft.patch.left,[441,32])
  assert.equal(previewVisit(match,'40').finish,true)
  for(const raw of ['39','41']){
    const result=previewVisit(match,raw)
    assert.equal(result.bust,true)
    assert.equal(result.patch.visits.at(-1),0)
    assert.deepEqual(result.patch.left,[441,40])
  }
  assert.equal(previewVisit(match,'0').bust,undefined)
  for(const raw of ['','1e2','-1','179','181','0001'])assert.throws(()=>previewVisit(match,raw))
  assert.deepEqual(match.left,[441,40])
  assert.equal(match.visits.length,7)
})
import assert from 'node:assert/strict'
import {visit,undo,checkout,playerRecord,visitStats,recentForm,confirmedLeg,validFinish} from '../score.mjs'

test('review identifies a faulty visit and distinguishes incomplete and disputed legs',()=>{
  const leg={status:'accepted',players:['a','b'],left:[141,501],visits:[180,0,180]}
  const rows=[]
  assert.deepEqual(replayLeg(leg,rows),{left:[141,501],winner:-1})
  assert.deepEqual(rows[1],{side:1,points:0,remaining:501})
  assert.equal(validFinish(leg),false)
  assert.match(replayLeg({...leg,visits:[180,179]}).error,/visit 2/)
  assert.match(replayLeg({...leg,visits:[180,0,180,0,140]}).error,/visit 5/)
  assert.match(replayLeg({...leg,left:[140,501]}).error,/balances/)
  const finish={...leg,visits:[180,0,180,0,141],left:[0,501]}
  assert.equal(replayLeg(finish).winner,0)
  assert.equal(validFinish(finish),true)
  assert.equal(confirmedLeg(finish),false)
})

test('solo practice scores every visit, supports undo and cannot qualify as a league leg',()=>{
  let m={left:[301],visits:[]}
  for(let i=0;i<6;i++)m=visit(m,45)
  assert.deepEqual(m.left,[31])
  m=visit(m,30)
  assert.equal(m.visits.at(-1),0)
  assert.equal(visitStats(m.visits,0,1).count,7)
  m=undo({...m,confirmed:[]})
  m=visit(m,31,true)
  assert.deepEqual(m.left,[0])
  assert.equal(visitStats(m.visits,0,1).average,'43.0')
  assert.equal(confirmedLeg({...m,status:'accepted',players:['a','b'],confirmed:['a','b']}),false)
  assert.deepEqual(undo({...m,confirmed:[]}).left,[31])
})

test('result replay validates both totals and the final double before counting a leg',()=>{
  const m={players:['a','b'],status:'accepted',confirmed:['a','b'],left:[0,501],visits:[180,0,180,0,141]}
  assert.equal(confirmedLeg(m),true)
  assert.equal(validFinish({...m,confirmed:[]}),true)
  for(const change of [
    {left:[0,500]},{visits:[180,0,180,0,141,0]},{visits:[179,0,180,0,142]},
    {visits:[180,0,152,0,169]},{visits:[180,0,180,0,140,0,1]},
    {visits:[]},{confirmed:['a','a']},{players:['a','a']},{status:'cancelled'}
  ]){
    assert.equal(confirmedLeg({...m,...change}),false)
    assert.equal(playerRecord([{...m,...change}],'a').played,0)
  }
})

test('recent form keeps the latest five confirmed legs in order with personal stats',()=>{
  const matches=[5,6,1,4,2,3].map(n=>({at:{toMillis:()=>n},players:['a','b'],names:['A','B'],status:'accepted',
    confirmed:['a','b'],left:[0,361],visits:[180,60,180,80,141]}))
  matches.push({...matches[0],confirmed:['a'],at:{toMillis:()=>7}})
  const legs=recentForm(matches,'b')
  assert.deepEqual(legs.map(l=>l.at),[2,3,4,5,6])
  assert.equal(legs[4].won,false)
  assert.equal(legs[4].average,'70.0')
  assert.equal(legs[4].opponent,'A')
  assert.deepEqual(recentForm(matches,'c'),[])
})

test('live visit stats separate throwers and update after a bust or correction',()=>{
  const visits=[180,60,0,85,141]
  assert.deepEqual(visitStats([],0),{count:0,high:0,maximums:0,average:'—'})
  assert.deepEqual(visitStats(visits,0),{count:3,high:180,maximums:1,average:'107.0'})
  assert.deepEqual(visitStats(visits,1),{count:2,high:85,maximums:0,average:'72.5'})
  assert.equal(visitStats(undo({visits,left:[180,356],confirmed:[]}).visits,0).average,'90.0')
})

test('personal records count confirmed legs and separate each player’s visits',()=>{
  const leg={players:['a','b'],status:'accepted',confirmed:['b','a'],left:[0,361],visits:[180,60,180,80,141]}
  const records=[leg,{...leg,confirmed:['a']},{...leg,status:'cancelled'}]
  assert.deepEqual(playerRecord(records,'a'),{played:1,wins:1,losses:0,highVisit:180,highFinish:141})
  assert.deepEqual(playerRecord(records,'b'),{played:1,wins:0,losses:1,highVisit:80,highFinish:0})
  assert.equal(playerRecord(records,'c').played,0)
})

test('selected doubles find the shortest available route without changing league checkouts',()=>{
  assert.equal(checkout(52,2,'D16'),'S20 → D16')
  assert.equal(checkout(170,3,'D20'),null)
  assert.equal(checkout(40,2,'S20'),null)
  const numbers=Array.from({length:20},(_,i)=>i+1)
  const darts=new Set([25,50,...numbers.flatMap(n=>[n,n*2,n*3])])
  for(const end of [...numbers.map(n=>2*n),50]){
    const label=end===50?'Bull':'D'+end/2
    const possible=new Set([end])
    for(let count=1;count<=3;count++){
      for(let left=2;left<=170;left++){
        const route=checkout(left,count,label)
        assert.equal(!!route,possible.has(left))
        if(!route)continue
        const hits=route.split(' → ')
        assert.equal(hits.at(-1),label)
        assert.ok(hits.length<=count)
        if(count>1&&hits.length===count)assert.equal(checkout(left,count-1,label),null)
        const value=h=>h==='Bull'?50:h==='25'?25:Number(h.slice(1))*({S:1,D:2,T:3}[h[0]])
        assert.equal(hits.reduce((sum,h)=>sum+value(h),0),left)
      }
      if(count<3)for(const subtotal of [...possible])for(const dart of darts)possible.add(subtotal+dart)
    }
  }
  assert.equal(checkout(170),'T20 → T20 → Bull')
})

test('checkout hints reach the target on a double and match all possible finishes',()=>{
  assert.equal(checkout(170),'T20 → T20 → Bull')
  assert.equal(checkout(100,1),null)
  for(let n=2;n<=180;n++){
    const route=checkout(n)
    if(n>170||[169,168,166,165,163,162,159].includes(n)){
      assert.equal(route,null)
      continue
    }
    const hits=route.split(' → ')
    assert.ok(hits.length<=3)
    assert.match(hits.at(-1),/^(D\d+|Bull)$/)
    const value=h=>h==='Bull'?50:h==='25'?25:Number(h.slice(1))*({S:1,D:2,T:3}[h[0]])
    assert.equal(hits.reduce((total,h)=>total+value(h),0),n)
    assert.equal(visit({visits:[],left:[n,501]},n,true).left[0],0)
  }
})

test('a checkout must be achievable on a double and undo restores the correct thrower',()=>{
  const start={left:[501,501],visits:[]}
  const leg=[180,100,180,60].reduce((state,n)=>visit(state,n),start)
  assert.deepEqual(leg.left,[141,341])
  assert.deepEqual(visit(leg,141).left,leg.left)
  const win=visit(leg,141,true)
  assert.deepEqual(win.left,[0,341])
  assert.throws(()=>visit(win,60))
  assert.deepEqual(undo({...win,confirmed:['a']}),{...leg,confirmed:[]})
  assert.throws(()=>undo({...win,confirmed:['a','b']}))
})
test('bust, bogey checkout, impossible totals and bull',()=>{
  const state={left:[50,169],visits:[50]}
  assert.throws(()=>visit(state,169,true))
  for(const n of [179,-1,181,1.5])assert.throws(()=>visit(state,n))
  for(const n of [168,180]){
    const bust=visit(state,n)
    assert.deepEqual(bust.left,state.left)
    assert.deepEqual(bust.visits,[50,0])
    assert.deepEqual(visit(bust,50,true).left,[0,169])
  }
})
