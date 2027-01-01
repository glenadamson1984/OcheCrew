import test from 'node:test'
import assert from 'node:assert/strict'
import {pauseFixture,pubMatch,withBudget} from '../virtual-budget.mjs'
import {isBustBalance,bustPrompt,balanceShortcuts,balanceConversion, balanceDraft,readVisitDraft,pauseWithDraft,resumeParked,clearVisitDraft} from '../visit-draft.mjs'

test('parked pub draft is independent of a subsequent career score',()=>{
  const s=pubMatch(withBudget({season:1,results:[],round:0,match:null}))
  for(const draft of [{total:'80'},{left:'02'}]){
    const paused=pauseWithDraft(s,draft.total,draft.left,pauseFixture)
    assert.equal(paused.match,null)
    const next=clearVisitDraft(JSON.parse(JSON.stringify(paused)))
    const resumed=resumeParked(pubMatch(next))
    assert.deepEqual(readVisitDraft(resumed),draft)
    assert.deepEqual(resumed.match.board,s.match.board)
    assert.deepEqual(readVisitDraft(clearVisitDraft(resumed)),{})
  }
})

test('points left converts only legal visits and never changes the board',()=>{
  const board={left:[501,301],visits:[60]}
  for(const invalid of ['', '302', '1', '0', '122', '-1', '2.5'])
    assert.throws(()=>balanceDraft(board,invalid))
  assert.equal(balanceDraft(board,'121').total,'180')
  assert.equal(balanceDraft(board,'301').total,'0')
  assert.deepEqual(board,{left:[501,301],visits:[60]})
  assert.throws(()=>balanceDraft({left:[169,501],visits:[]},'0'))
  assert.match(balanceDraft({left:[40,501],visits:[]},'0').label,/double or bull/)
})

test('balance shortcuts are legal leaves for the active player and keep the board untouched',()=>{
  const board={left:[501,121],visits:[0]}
  assert.deepEqual(balanceShortcuts(board),[16,32,40,50])
  assert.equal(balanceDraft(board,'32').total,'89')
  assert.deepEqual(board,{left:[501,121],visits:[0]})
  const leaves=n=>balanceShortcuts({left:[n,501],visits:[]})
  assert.deepEqual(leaves(230),[50,90])
  assert.deepEqual(leaves(229),[89]) // 179 is impossible
  assert.deepEqual(leaves(16),[2,4,8])
  assert.deepEqual(leaves(2),[])
})

import { setupPlan, visitShortcuts } from "../checkout-choice.mjs";

test("both entry modes offer the same setup without changing the board", () => {
  assert.ok(visitShortcuts(169).includes(129));
  for (let n = 159; n <= 240; n++) {
    const plan = setupPlan(n);
    if (!plan) continue;
    const board = { left: [301, n], visits: [0] };
    const leaves = balanceShortcuts(board);
    assert.ok(leaves.includes(plan.left));
    assert.equal(new Set(leaves).size, leaves.length);
    assert.ok(leaves.length <= 4);
    assert.ok(visitShortcuts(n).includes(plan.total));
    assert.equal(balanceDraft(board, String(plan.left)).total, String(plan.total));
    assert.deepEqual(board, { left: [301, n], visits: [0] });
  }
});

test("only a balance of one offers a bust when filling a visit", () => {
  for (const value of ["1", "01", "001"]) {
    assert.equal(isBustBalance(value, 169), true);
    assert.equal(bustPrompt("", 169, value).label, "One left is a bust. Record zero and stay on 169?");
  }
  for (const value of [null, "", "0", "10", "0001", "1.", " 1", "1e0"])
    assert.equal(isBustBalance(value, 169), false);
  assert.equal(bustPrompt("129", 169).label, "Replace 129 with zero? You stay on 169.");
  assert.match(bustPrompt("", 169, "0").label, /Discard 0 left/);
});

import { pausedPreview } from "../visit-draft.mjs";

test("paused previews follow the thrower, distinguish zero left and never play a visit", () => {
  const match = { board: { left: [301, 169], visits: [0] }, draft: "129" };
  const before = JSON.stringify(match);
  assert.match(pausedPreview(match), /129 points · 40 left · Next checkout D20/);
  assert.match(pausedPreview(match, { left: "40" }), /129 scored · 40 left/);
  assert.match(pausedPreview(match, { total: "0" }), /0 points · 169 left/);
  assert.match(pausedPreview(match, { left: "01" }), /Bust · Resume to confirm/);
  assert.match(pausedPreview(match, { left: "0" }), /Check entry/);
  assert.match(pausedPreview(match, { total: "180" }), /Bust scores 0/);
  assert.match(pausedPreview({ board: { left: [40, 200], visits: [] }, leftDraft: "0" }), /40 checkout/);
  assert.equal(pausedPreview(match, {}), "");
  assert.equal(pausedPreview({ board: { left: [0, 200] }, draft: "40" }), "");
  assert.equal(JSON.stringify(match), before);
});

test('converting a typed balance prepares a legal score without recording a visit',()=>{
  const board={left:[501,301],visits:[0]}
  assert.deepEqual(balanceConversion(board,'121'),{total:'180',label:'121 left? Fill 180 scored'})
  for(const raw of ['','122','1','302','abc','0'])assert.equal(balanceConversion(board,raw),null)
  assert.equal(balanceConversion(board,'301').total,'0')
  assert.deepEqual(board,{left:[501,301],visits:[0]})
  const finish={left:[40,501],visits:[]}
  assert.equal(balanceConversion(finish,'20'),null)
  assert.equal(balanceConversion(finish,'0').total,'40')
})

test("opening balances mirror visit shortcuts without recording a throw", () => {
  for (const start of [301, 501]) {
    const board = { left: [40, start], visits: [60] };
    const leaves = balanceShortcuts(board);
    assert.deepEqual(leaves, [start - 180, start - 140, start - 100, start - 60]);
    const totals = leaves.map(left => Number(balanceDraft(board, String(left)).total));
    assert.deepEqual(totals.reverse(), visitShortcuts(start));
    assert.deepEqual(board, { left: [40, start], visits: [60] });
  }
});

test("a single inside a finishing double or outer bull is a draft in either entry mode", () => {
  for (const hit of [...Array.from({ length: 19 }, (_, i) => i + 2), 25]) {
    const remaining = hit * 2;
    const board = { left: [301, remaining], visits: [60] };
    assert.ok(visitShortcuts(remaining).includes(hit));
    assert.ok(visitShortcuts(remaining).includes(remaining));
    assert.ok(balanceShortcuts(board).includes(hit));
    assert.equal(balanceDraft(board, String(hit)).total, String(hit));
    assert.deepEqual(board, { left: [301, remaining], visits: [60] });
  }
  assert.deepEqual(visitShortcuts(2), [2]);
  assert.deepEqual(balanceShortcuts({ left: [2, 501], visits: [] }), []);
});

test("one left must be reachable before a bust can be offered", () => {
  for (const remaining of [501, 301, 182, 180, 179, 177]) {
    const board = { left: [40, remaining], visits: [60] };
    for (const value of ["1", "01", "001"]) {
      assert.equal(isBustBalance(value, remaining), false);
      assert.throws(() => balanceDraft(board, value), /cannot leave 1/);
      assert.match(pausedPreview({ board, leftDraft: value }), /Check entry/);
      assert.match(bustPrompt("", remaining, value).label, /Discard/);
    }
  }
  for (const remaining of [2, 40, 171, 181])
    assert.equal(isBustBalance("1", remaining), true);
});

test('filled totals survive parking but editing the same digits releases conversion',()=>{
  const s=pubMatch(withBudget({season:1,results:[],round:0,match:null}))
  const parked=pauseWithDraft(s,'180',undefined,pauseFixture,true)
  const resumed=resumeParked(pubMatch(JSON.parse(JSON.stringify(parked))))
  assert.deepEqual(readVisitDraft(resumed),{total:'180',filled:true})
  const edited=pauseWithDraft(resumed,'180',undefined,pauseFixture)
  assert.deepEqual(readVisitDraft(resumeParked(pubMatch(edited))),{total:'180'})
})
