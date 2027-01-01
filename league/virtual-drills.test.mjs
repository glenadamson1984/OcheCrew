import test from 'node:test'
import assert from 'node:assert/strict'
import {scoringReminder,careerCheckout,pendingTraining,guardNextTap,savePractice,targetProgress,drillStep,sessionScore,updateAttempts} from '../guided-drills.mjs'
import {resolveTraining,scores} from '../virtual-calendar.mjs'

test('follow real checkout routes, doubles and scoring targets',()=>{
  assert.match(drillStep(0,[]),/41/)
  assert.match(drillStep(0,[true,false]),/52/)
  assert.equal(drillStep(1,Array(9)),'D8')
  assert.match(drillStep(2,Array(4)),/20s/)
  assert.match(drillStep(2,Array(5)),/19s/)
})
test('only ten attempts qualify, undo and resume preserve actual scores',()=>{
  let a=[]
  for(let i=0;i<10;i++)a=updateAttempts(a,i<4?'hit':'miss')
  assert.equal(sessionScore(a),4)
  assert.equal(updateAttempts(a,'hit'),a)
  const b=updateAttempts(JSON.parse(JSON.stringify(a)),'undo')
  assert.equal(sessionScore(b),null)
  assert.equal(sessionScore(updateAttempts(b,'hit')),5)
  assert.equal(sessionScore(Array(10).fill(false)),0)
})
test('partial practice does not award points after a skip or an unscored completion',()=>{
  const state={plan:[{id:1,day:3,attempts:[true,true]}]}
  for(const choice of ['skip','done'])assert.deepEqual(scores(resolveTraining(state,3,choice),1),[])
})

test('target history excludes partial attempts and legacy totals, includes zero and survives reload',()=>{
  const old={scores:[8],attempts:[true]}
  assert.equal(savePractice(old),old)
  assert.equal(targetProgress(0,old),null)
  const first=savePractice({...old,attempts:Array(10).fill(false)})
  assert.deepEqual(first.scores,[8,0])
  assert.equal(targetProgress(0,first).targets[0].change,null)
  assert.equal(savePractice(first),first)
  const second=savePractice({...first,attempts:[false,false,...Array(8).fill(true)]})
  const progress=targetProgress(0,JSON.parse(JSON.stringify(second)))
  assert.equal(progress.count,2)
  assert.match(progress.focus,/41/)
  assert.equal(progress.targets[1].change,2)
  assert.equal(progress.targets[0].total,0)
  assert.deepEqual(second.attempts,[])
})

test('standalone target windows roll over independently of lifetime scores',()=>{
  let record={scores:[]}
  for(let i=0;i<6;i++)record=savePractice({...record,attempts:Array(10).fill(i!==5)})
  assert.equal(record.sets.length,5)
  assert.equal(record.scores.length,6)
  const scoring=targetProgress(2,record)
  assert.equal(scoring.focus,null)
  assert.deepEqual(scoring.targets.map(t=>t.total),[20,20])
  assert.equal(scoring.targets[0].change,-5)
  assert.match(scoring.targets[1].name,/19s/)
  const doubles=targetProgress(1,record)
  assert.equal(doubles.targets[0].name,'D20')
  assert.equal(doubles.targets.length,5)
})

import {targetBenchmark,trainingJournal,careerTargets,targetAdvice} from '../guided-drills.mjs'
import {reviewTraining} from '../virtual-inbox.mjs'

test('career advice follows only confirmed, complete guided sessions in the same drill',()=>{
  const attempts=[false,false,...Array(8).fill(true)]
  const initial={season:1,results:[],round:0,matchDay:7,plan:[{day:3,id:0,attempts}]}
  const first=reviewTraining(initial,3,'log',8,true)
  assert.equal(initial.plan[0].guided,undefined)
  assert.equal(targetAdvice(careerTargets(first,0)),'')
  assert.equal(reviewTraining(first,3,'log',8,true),first)
  const before={...first,matchDay:14,plan:[{day:10,id:0,attempts:[true,...attempts.slice(1)]}]}
  assert.equal(reviewTraining(before,10,'log',8,true),before)
  const second=JSON.parse(JSON.stringify(reviewTraining(before,10,'log',9,true)))
  assert.equal(careerTargets(second,1),null)
  const progress=careerTargets(second,0)
  assert.equal(progress.targets[0].change,1)
  assert.match(progress.focus,/41/)
  assert.match(second.inbox[0].body,/1 of 4 attempts/)
  assert.match(targetAdvice(progress),/1 of 4 attempts/)
})

test('manual, incomplete, self-reported, skipped and legacy sets give no target credit',()=>{
  const attempts=Array(10).fill(true)
  const state={season:1,results:[],round:0,matchDay:7,plan:[{day:3,id:1,attempts}]}
  for(const choice of ['done','skip','log']){
    assert.equal(careerTargets(reviewTraining(state,3,choice,10),1),null)
  }
  const partial={...state,plan:[{day:3,id:1,attempts:[true]}]}
  assert.equal(reviewTraining(partial,3,'log',1,true),partial)
  assert.equal(careerTargets({sessions:[{id:1,attempts,score:10,choice:'log'}]},1),null)
})

test('double tap guard releases only the controls present and enabled at transition',async()=>{
  const next={disabled:false}
  const unavailable={disabled:true}
  let controls=[next,unavailable]
  const root={querySelectorAll(selector){
    assert.equal(selector,'button:enabled')
    return controls.filter(b=>!b.disabled)
  }}
  guardNextTap(root)
  assert.equal(next.disabled,true)
  const replacement={disabled:true}
  controls=[replacement]
  await new Promise(resolve=>setTimeout(resolve,375))
  assert.equal(next.disabled,false)
  assert.equal(unavailable.disabled,true)
  assert.equal(replacement.disabled,true)
})

import {practiceRecords} from '../guided-drills.mjs'

test('treble switch preserves three-drill saves and resumes the correct target',()=>{
  const data=[{scores:[8],attempts:[]},{scores:[0],attempts:[false]},{scores:[9],attempts:[true]}]
  const records=practiceRecords({data})
  assert.deepEqual(records.slice(0,3),data)
  assert.deepEqual(records[3],{scores:[],attempts:[]})
  const steps=Array.from({length:11},(_,i)=>drillStep(3,Array(i)))
  assert.deepEqual(steps,['T20','T20','T20','T20','T19','T19','T19','T18','T18','T18','Session complete'])
})

test('treble progress compares rates across unequal turn counts',()=>{
  const attempts=[true,true,false,false,true,true,false,true,true,false]
  const first=savePractice({scores:[],attempts})
  assert.equal(targetProgress(3,first).focus,null)
  const second=savePractice({...first,attempts})
  const progress=targetProgress(3,JSON.parse(JSON.stringify(second)))
  assert.equal(progress.focus,'T20')
  assert.deepEqual(progress.targets.map(t=>t.attempts),[4,3,3])
  assert.match(targetAdvice(progress),/4 of 8 attempts/)
  assert.deepEqual(second.scores,[6,6])
})

test('grouping keeps prior drill records and measures two three-dart turns per bed',()=>{
  const data=practiceRecords().slice(0,4)
  data[3].attempts=[true,false]
  const records=practiceRecords({data})
  assert.deepEqual(records.slice(0,4),data)
  assert.deepEqual(records[4],{attempts:[],scores:[]})
  const attempts=[]
  for(const number of [20,19,18,16,12]){
    for(let i=0;i<2;i++){
      assert.equal(drillStep(4,attempts),'Outer single '+number)
      attempts.push(number!==16)
    }
  }
  assert.equal(drillStep(4,attempts),'Session complete')
  const first=savePractice({...records[4],attempts})
  const next=savePractice({...first,attempts:Array(10).fill(true)})
  const progress=targetProgress(4,JSON.parse(JSON.stringify(next)))
  assert.deepEqual(next.scores,[8,10])
  assert.equal(progress.focus,'Outer single 16')
  assert.equal(progress.targets[3].change,2)
  assert.equal(progress.targets[3].total,2)
})

test('career journal compares only measured scores of the same drill across reload',()=>{
  const attempts=Array(10).fill(true)
  const sessions=[
    {id:0,choice:'log',score:6},
    {id:1,choice:'log',score:9},
    {id:0,day:3,choice:'log',score:0},
    {id:0,day:10,choice:'skip',attempts},
    {id:0,day:17,choice:'done',attempts},
    {id:0,day:24,choice:'log',score:10,attempts},
    {id:0,day:31,matchDay:35,choice:'log',score:10,guided:true,attempts}
  ]
  const snapshot=JSON.stringify({sessions})
  const state=JSON.parse(snapshot)
  const rows=trainingJournal(state,0)
  assert.deepEqual(rows.map(r=>r.change),[0,10,null,null,-6])
  assert.deepEqual(rows.map(r=>r.status),['Guided','Recorded total','Self-reported','Skipped','Recorded total'])
  assert.deepEqual(rows.map(r=>r.targets.length),[5,0,0,0,0])
  assert.equal(rows[0].targets[0].latest,2)
  assert.equal(rows[0].matchDay,35)
  assert.equal(trainingJournal(state,1)[0].change,null)
  assert.deepEqual(trainingJournal({},0),[])
  assert.equal(JSON.stringify(state),snapshot)
})

test('Mick follows the previous focus even when the weakest target changes',()=>{
  const set=[false,false,...Array(8).fill(true)]
  const guided={id:0,choice:'log',score:8,attempts:set,guided:true}
  const state={season:1,results:[],round:2,matchDay:21,
    sessions:[{...guided,score:8,attempts:[true,false,true,false,...Array(6).fill(true)]},{...guided,score:9,attempts:[true,...set.slice(1)]},
      {id:0,choice:'log',score:10},{id:0,choice:'done'}],
    plan:[{id:0,day:17,attempts:[true,true,false,false,...Array(6).fill(true)]}]}
  const prior=careerTargets(state,0)
  assert.match(targetBenchmark(prior,[true]),/1\/2 on this target. Aim for 2\/2/)
  assert.match(targetBenchmark(prior,[true,true]),/2\/2 on this target. Match it again/)
  assert.equal(targetBenchmark(prior,set),'')
  assert.equal(targetBenchmark(null,[]),'')
  for(const [hits,trend] of [[2,'Improved to 2/2 from 1/2'],[1,'Held steady at 1/2'],[0,'Dropped to 0/2 from 1/2']]){
    const before=structuredClone(state)
    before.plan[0].attempts.fill(false,hits,2)
    const after=reviewTraining(before,17,'log',6+hits,true)
    const report=after.inbox.find(m=>m.drillId===0)
    assert.match(report.body,/Last focus · 41/)
    assert.ok(report.body.includes(trend))
    if(hits===2)assert.match(report.body,/Give 52/)
    assert.equal(reviewTraining(after,17,'log',6+hits,true),after)
  }
  for(const choice of ['done','log']){
    assert.doesNotMatch(reviewTraining(state,17,choice,8).inbox[0].body,/Last focus/)
  }
})

test('scoring cues compare five visits on each number',()=>{
  const p=careerTargets({sessions:[{id:2,choice:'log',score:5,guided:true,
    attempts:[...Array(5).fill(false),...Array(5).fill(true)]}]},2)
  assert.match(targetBenchmark(p,Array(4).fill(false)),/0\/5 on this target. Aim for 1\/5/)
  assert.match(targetBenchmark(p,Array(5).fill(false)),/5\/5 on this target/)
})

test('resume shows the next target and keeps a manual zero distinct from guided attempts',()=>{
  const session={id:0,attempts:[false,true],draft:0}
  const before=JSON.stringify(session)
  const info=pendingTraining(session)
  assert.match(info.guide,/2 of 10 attempts logged · Next 52 · S20 → D16/)
  assert.match(info.manual,/0\/10/)
  assert.equal(JSON.stringify(session),before)
  assert.match(pendingTraining({id:2,attempts:Array(5).fill(false)}).guide,/19s/)
  assert.equal(pendingTraining({id:0,attempts:[],draft:11}),null)
  assert.equal(pendingTraining({id:0}),null)
})

test('a complete guided zero is ready for review but earns no credit until confirmed',()=>{
  const state={plan:[{day:3,id:1,attempts:Array(10).fill(false)}]}
  assert.equal(pendingTraining(state.plan[0]).guide,'Review guided score · 0/10')
  assert.deepEqual(scores(state,1),[])
  assert.deepEqual(scores(resolveTraining(state,3,'done'),1),[])
  assert.deepEqual(scores(resolveTraining(state,3,'log',0),1),[0])
})

test('Career checkout hints use the drill routes and only this fixture’s confirmed target attempts',()=>{
  const set={matchDay:14,id:0,choice:'log',guided:true,score:7,
    attempts:[false,false,true,false,true,true,true,true,true,true]}
  const match={career:true,human:1,board:{left:[80,41]}}
  const state={matchDay:14,sessions:[set],match}
  const saved=structuredClone(state)
  for(const [points,route,hits] of [[41,'S9 → D16',0],[52,'S20 → D16',1],[64,'T16 → D8',2],[72,'T16 → D12',2],[80,'T20 → D10',2]]){
    const hint=careerCheckout({...state,match:{...match,board:{left:[100,points]}}})
    assert.equal(hint.route,route)
    assert.ok(hint.note.includes(points+' finished '+hits+' of 2'))
  }
  assert.deepEqual(state,saved)
  const plain={route:'S9 → D16'}
  for(const change of [{choice:'skip'},{choice:'done'},{guided:false},{score:3},{matchDay:7}]){
    assert.deepEqual(careerCheckout({...state,sessions:[{...set,...change}]}),plain)
  }
  assert.deepEqual(careerCheckout({...state,hideTraining:true}),plain)
  assert.deepEqual(careerCheckout({match}),plain)
  for(const other of [{career:false},{pub:true,career:false},{board:{left:[0,41]}},{board:{left:[41,100]}}]){
    assert.equal(careerCheckout({...state,match:{...match,...other}}),null)
  }
  assert.deepEqual(careerCheckout({...state,match:{pro:'final',human:0,board:{left:[41,170]}}}),careerCheckout(state))
})

test('Career doubles ladder reminders count turns and never claim a combination checkout',()=>{
  const ladder={matchDay:21,id:1,choice:'log',guided:true,score:6,
    attempts:[true,true,false,true,false,false,true,true,true,false]}
  const state={matchDay:21,sessions:[ladder]}
  const hint=(points,changes={})=>careerCheckout({...state,match:{pro:'masters',human:0,board:{left:[points,40]}},...changes})
  for(const [points,route,hits] of [[40,'D20',2],[32,'D16',1],[24,'D12',0],[20,'D10',2],[16,'D8',1]]){
    assert.equal(hint(points).route,route)
    assert.match(hint(points).note,new RegExp(route+' hit in '+hits+' of 2 turns'))
  }
  assert.equal(hint(41).route,'S9 → D16')
  assert.equal(hint(41).note,hint(32).note)
  assert.equal(hint(52).note,hint(32).note)
  assert.equal(hint(64).note,hint(16).note)
  assert.equal(hint(72).note,hint(24).note)
  assert.equal(hint(80).note,hint(20).note)
  assert.equal(hint(36),null)
  assert.match(hint(41,{sessions:[ladder,{...ladder,id:0}]}).note,/41 finished 2 of 2/)
  const plain={route:'D16'}
  for(const patch of [{choice:'skip'},{choice:'done'},{guided:false},{score:8},{matchDay:14}]){
    assert.deepEqual(hint(32,{sessions:[{...ladder,...patch}]}),plain)
  }
  assert.deepEqual(hint(32,{hideTraining:true}),plain)
  assert.equal(hint(32,{match:{career:false,human:0,board:{left:[32,40]}}}),null)
  assert.equal(hint(32,{match:{career:true,human:1,board:{left:[32,100]}}}),null)
})

test('60+ reminder counts only player visits and uses the confirmed fixture score',()=>{
  const drill={id:2,matchDay:21,choice:'log',score:0}
  const match={career:true,human:1,board:{left:[200,382],visits:[100,60,101,59,60,0,40]}}
  const state={matchDay:21,sessions:[drill],match}
  const before=structuredClone(state)
  assert.equal(scoringReminder(state),'Visits of 60+ · Practice 0/10 · This leg 1/3')
  assert.deepEqual(state,before)
  const check=patch=>scoringReminder({...state,match:{...match,...patch}})
  assert.match(check({board:{left:[301,382],visits:[100,60,100,59,0]}}),/This leg 1\/2/)
  assert.match(check({board:{left:[401,501],visits:[100]}}),/first visit/)
  assert.match(check({career:false,pro:'final',human:0,board:{left:[171,200],visits:[180,120,150,100]}}),/This leg 2\/2/)
  assert.equal(check({board:{left:[200,170],visits:[]}}),'')
  assert.equal(check({board:{left:[0,382],visits:[]}}),'')
  assert.equal(check({career:false}),'')
  assert.equal(scoringReminder({...state,hideTraining:true}),'')
  assert.equal(scoringReminder({...state,sessions:[] }),'')
  const guided={guided:true,score:10,attempts:Array(10).fill(true)}
  const withDrill=patch=>scoringReminder({...state,sessions:[{...drill,...patch}]})
  assert.match(withDrill(guided),/Practice 10\/10/)
  for(const patch of [{choice:'done'},{choice:'skip'},{matchDay:14},{id:1},{score:null},{score:11},{...guided,score:8}]){
    assert.equal(withDrill(patch),'')
  }
})

test('guided cues only suggest reachable scores on the current target',()=>{
  for(const id of [0,1,2]){
    const size=id===2?5:2
    const prior=careerTargets({sessions:[{id,choice:'log',score:size+1,guided:true,
      attempts:Array.from({length:10},(_,i)=>i<=size)}]},id)
    const missed=[false]
    assert.ok(targetBenchmark(prior,missed).includes('You can still finish on '+(size-1)+'/'+size))
    assert.match(targetBenchmark(prior,missed.slice(0,-1)),/Match it again/)
    const next=Array(size).fill(true)
    assert.doesNotMatch(targetBenchmark(prior,next),/so far|beaten/)
    const tied=[...next,...Array(size-1).fill(false)]
    assert.match(targetBenchmark(prior,tied),/to draw level/)
    const ahead=id===2?[...next,true,true]:[...next,...next,true]
    assert.match(targetBenchmark(prior,ahead),/beaten your last result/)
  }
})

test('standalone goals follow uneven treble turns through reload, undo and repeat',()=>{
  const record=savePractice({scores:[],attempts:[true,true,false,false,true,false,false,true,true,true]})
  const progress=targetProgress(3,JSON.parse(JSON.stringify(record)))
  const attempts=Array(7).fill(false)
  assert.match(targetBenchmark(progress,[]),/2\/4 on this target. Aim for 3\/4/)
  assert.match(targetBenchmark(progress,attempts.slice(0,4)),/1\/3 on this target. Aim for 2\/3/)
  assert.match(targetBenchmark(progress,attempts),/3\/3 on this target. Match it again/)
  const undo=updateAttempts(attempts,'undo')
  assert.match(targetBenchmark(progress,undo),/draw level.*0 from 2 so far/)
  assert.match(targetBenchmark(progress,[...attempts,false]),/finish on 2\/3.*0 from 1 so far/)
  assert.equal(targetBenchmark(progress,Array(10).fill(true)),'')
  assert.equal(targetBenchmark(targetProgress(3,{scores:[9]}),attempts),'')
})

test('grouping goals reset for each bed and use only the selected drill record',()=>{
  const records=practiceRecords()
  records[4]=savePractice({...records[4],attempts:[false,false,...Array(8).fill(true)]})
  const grouping=targetProgress(4,records[4])
  assert.match(targetBenchmark(grouping,[true]),/beaten your last result/)
  assert.match(targetBenchmark(grouping,[true,false]),/Match it again/)
  assert.equal(targetBenchmark(targetProgress(1,records[1]),[true]),'')
})

test('correct a draft in place without losing later attempts or awarding a session',()=>{
  const draft=Object.freeze([true,false,true])
  const corrected=updateAttempts(draft,'correct',1)
  assert.deepEqual(corrected,[true,true,true])
  assert.equal(sessionScore(corrected),null)
  assert.equal(drillStep(0,corrected),drillStep(0,draft))
  for(const index of [-1,3,1.5,undefined])assert.equal(updateAttempts(draft,'correct',index),draft)
  const complete=[...corrected,...Array(7).fill(false)]
  const revised=JSON.parse(JSON.stringify(updateAttempts(complete,'correct',0)))
  assert.equal(sessionScore(revised),2)
  assert.deepEqual(updateAttempts(revised,'correct',0),complete)
  const record=savePractice({attempts:revised,scores:[4]})
  assert.deepEqual(record.scores,[4,2])
  assert.equal(targetProgress(0,record).targets[0].latest,1)
  const state={plan:[{day:3,id:0,attempts:revised}]}
  for(const action of ['done','skip'])assert.deepEqual(scores(resolveTraining(state,3,action),0),[])
})

import { trainingCall } from "../guided-drills.mjs";

test("bull finishes preserve five older drills and group two turns per checkout", () => {
  const data = practiceRecords().slice(0, 5);
  data[4] = { scores: [8], attempts: [false, true] };
  const records = practiceRecords({ data });
  assert.deepEqual(records.slice(0, 5), data);
  assert.deepEqual(records[5], { scores: [], attempts: [] });
  const attempts = [true, false, false, false, true, true, true, false, false, true];
  const plans = ["50 · Bull", "61 · S11 → Bull", "70 · S20 → Bull", "95 · T15 → Bull", "110 · T20 → Bull"];
  attempts.forEach((_, i) => assert.equal(drillStep(5, attempts.slice(0, i)), plans[Math.floor(i / 2)]));
  assert.match(trainingCall(5, attempts.slice(0, 8)), /110\. Treble 20\. Then Bull/);
  const progress = targetProgress(5, { sets: [attempts] });
  assert.deepEqual(progress.targets.map(t => t.latest), [1, 0, 2, 1, 1]);
});

import { practiceHistory as savedTurns } from "../guided-drills.mjs";

test("review the last five complete practice sets without mixing in totals or drafts", () => {
  const sets = Array.from({ length: 6 }, (_, n) => Array.from({ length: 10 }, (_, i) => i < n));
  const record = { sets: [...sets, [true], Array(10).fill(1)], scores: [9], attempts: sets[0] };
  const before = JSON.stringify(record);
  const history = savedTurns(5, record);
  assert.equal(history.length, 5);
  assert.equal(history[0].title, "Latest detailed set · 5/10");
  assert.equal(history[0].turns[4], "5 · 70 · S20 → Bull · Hit");
  assert.equal(history[4].turns[1], "2 · 50 · Bull · Miss");
  assert.match(savedTurns(2, record)[0].turns[5], /19s · Under 60$/);
  assert.match(savedTurns(4, record)[0].turns[0], /Outer single 20 · 2 or 3 in$/);
  assert.deepEqual(savedTurns(5, { scores: [9] }), []);
  assert.deepEqual(savedTurns(5, { sets: {} }), []);
  assert.equal(JSON.stringify(record), before);
});

test("inside double recovery halves the double after a single and keeps older drafts", () => {
  const data = practiceRecords().slice(0, 6);
  data[5] = { scores: [7], attempts: [true] };
  const records = practiceRecords({ data });
  assert.deepEqual(records.slice(0, 6), data);
  assert.deepEqual(records[6], { scores: [], attempts: [] });
  const attempts = [];
  for (const n of [20, 16, 12, 8, 4]) {
    for (const hit of [true, false]) {
      assert.equal(drillStep(6, attempts), `${2*n} · S${n} → D${n/2}`);
      assert.ok(trainingCall(6, attempts).endsWith(`${2*n}. Single ${n}. Then Double ${n/2}.`));
      attempts.push(hit);
    }
  }
  assert.deepEqual(targetProgress(6, { sets: [attempts] }).targets.map(t => t.latest), [1, 1, 1, 1, 1]);
});

test("reject damaged or newer practice records before replacing any saved turns", () => {
  const good = { attempts: [false], scores: [4] };
  for (const record of [null, {}, { ...good, attempts: [1] }, { ...good, scores: [11] },
    { ...good, sets: [[true]] }]) {
    assert.throws(() => practiceRecords({ data: [good, record] }), /Invalid training/);
  }
  assert.throws(() => practiceRecords({ data: [...practiceRecords(), good] }), /Unsupported/);
  assert.throws(() => practiceRecords(null), /Unsupported/);
  assert.deepEqual(practiceRecords({ data: [good] })[0], good);
});

import { practiceProgressKey, protectPracticeExit } from '../guided-drills.mjs'

test('temporary practice protects corrections and completed sets until changes are gone',()=>{
  const data=[{attempts:[],scores:[]},{attempts:[false],scores:[3]}]
  const original=practiceProgressKey(data)
  data[1].attempts[0]=true
  assert.notEqual(practiceProgressKey(data),original)
  data[1].attempts[0]=false
  assert.equal(practiceProgressKey(data),original)
  data[0].scores.push(0)
  assert.notEqual(practiceProgressKey(data),original)
  const browser=new EventTarget()
  const remove=protectPracticeExit(browser)
  const leave=()=>browser.dispatchEvent(new Event('beforeunload',{cancelable:true}))
  assert.equal(leave(),false)
  remove()
  assert.equal(leave(),true)
})
