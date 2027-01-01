import test from 'node:test'
import assert from 'node:assert/strict'
import {recoveryCall,boardCall,drillBrief,updateAttempts,trainingCall,practiceDrills} from '../guided-drills.mjs'

test('training calls use board language and advance only from logged marks',()=>{
  assert.match(trainingCall(0,[]),/41. Single 9. Then Double 16/)
  assert.match(trainingCall(1,[true,false],'miss'),/Miss. Turn 3. Double 16/)
  assert.match(trainingCall(2,Array(5).fill(false),'undo'),/Turn undone. Turn 6. Score 60 or more. Aim for nineteens/)
  assert.match(trainingCall(3,Array(7).fill(true),'hit'),/Treble 18/)
  assert.match(trainingCall(4,[true,false],'correct'),/Corrected. 1 out of 2. Turn 3. Outer single 19/)
  for(const id of practiceDrills.keys()){
    const attempts=Object.freeze(Array(10).fill(false))
    assert.match(trainingCall(id,attempts,'miss'),/complete. 0 out of ten. Review before saving/)
  }
})

test('spoken instructions return to the current target without recording a turn',()=>{
  const attempts=Object.freeze([false,true])
  for(const id of practiceDrills.keys()){
    const line=drillBrief(id,attempts)
    assert.match(line,/1 out of 2 so far/)
    assert.ok(line.endsWith(trainingCall(id,attempts)))
    assert.doesNotMatch(line,/\b[STD]\d|→|undefined/)
    assert.doesNotMatch(drillBrief(id,[]),/so far/)
  }
  assert.match(drillBrief(3,attempts),/four turns at Treble 20, three at Treble 19 and three at Treble 18/)
})

test('spoken review recomputes each target after correction and switches back on undo',()=>{
  const set=Object.freeze([true,true,true,true,false,false,false,false,true,false])
  assert.match(drillBrief(3,set),/Treble 20. 4 out of 4. Treble 19. 0 out of 3. Treble 18. 1 out of 3/)
  assert.match(drillBrief(2,set),/twenties. 4 out of 5.*nineteens. 1 out of 5/)
  assert.match(drillBrief(0,set),/41. Single 9. Then Double 16. 2 out of 2/)
  const corrected=updateAttempts(set,'correct',0)
  assert.match(drillBrief(1,corrected),/4 out of ten. Double 20. 1 out of 2/)
  assert.match(drillBrief(4,corrected),/Outer single 20. 1 out of 2/)
  assert.match(drillBrief(4,updateAttempts(corrected,'undo')),/Turn 10. Outer single 12/)
})

test('board speech follows alternating throws, selected doubles and pending finishes',()=>{
  const match={name:'Jo Lane',human:1,wins:[1,0],board:{left:[301,141]},draft:'180'}
  const before=JSON.stringify(match)
  const line=boardCall(match,'T17 → Bull → D20')
  assert.equal(line,'Legs. You 1. Jo Lane 0. Jo Lane has 301 left. You have 141 left. Suggested finish. Treble 17. Then Bull. Then Double 20.')
  assert.equal(JSON.stringify(match),before)
  assert.equal(boardCall({...match,paused:true}),'')
  assert.doesNotMatch(boardCall({...match,board:{left:[70,169]}},null),/finish/)
  assert.match(boardCall({...match,board:{left:[70,0]}},'D20'),/^You checked out. Review/)
  assert.match(boardCall({...match,board:{left:[0,40]}},'D20'),/^Jo Lane checked out. Review/)
})

test("Hear board distinguishes a setup from a checkout and ignores typed scores", () => {
  for (const human of [0, 1]) {
    const match = { human, wins: [1, 2], name: "Jo Lane", draft: "129",
      board: { left: human ? [285, 169] : [169, 285] } };
    const line = boardCall(match, null);
    assert.ok(line.endsWith("You have 169 left. Set up. Treble 20. Then Treble 20. Then Single 9 leaves 40. Next visit. Double 20."));
    assert.doesNotMatch(line, /129|Suggested finish|→/);
    assert.equal(boardCall({ ...match, paused: true }, null), "");
    assert.doesNotMatch(boardCall({ ...match, board: { left: [301, 301] } }, null), /Set up/);
    assert.doesNotMatch(boardCall({ ...match, board: { left: [0, 169] } }, null), /Set up/);
  }
});

test("recovery speech follows the selected first dart and distinguishes a setup from a finish", () => {
  assert.equal(recoveryCall(170, "T20 → T20 → Bull"),
    "If you hit Single 20 first, 150 left. Set up. Treble 20. Then Treble 18 leaves 36. Next visit. Double 18.");
  assert.equal(recoveryCall(40, "D20"), "If you hit Single 20 first, 20 left. Double 10.");
  assert.equal(recoveryCall(2, "D1"), "If you hit Single 1 first, Bust. Stay on 2.");
  assert.equal(recoveryCall(40, "S8 → D16"), "");
  assert.equal(recoveryCall(169, null), "");
});

test('Hear board calls the opposing checkout window from committed scores only',()=>{
  for(const human of [0,1]){
    for(const [rival,cue] of [[40,'One dart needed.'],[50,'One dart needed.'],
      [100,'Two darts minimum.'],[170,'Three darts needed.'],[169,'No checkout this visit.'],[171,'']]){
      const match={human,wins:[1,0],name:'Mia',draft:'24',board:{left:human?[rival,32]:[32,rival]}}
      const line=boardCall(match,'D16')
      assert.ok(line.includes('Mia has '+rival+' left.'+(cue?' '+cue:'')+' You have 32 left. Suggested finish. Double 16.'))
      assert.equal(boardCall({...match,paused:true},'D16'),'')
      assert.equal(boardCall({...match,board:{left:human?[rival,0]:[0,rival]}}),'You checked out. Review the leg before confirming.')
    }
  }
})
