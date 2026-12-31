import test from 'node:test'
import assert from 'node:assert/strict'
import {pauseFixture,pubMatch,withBudget} from '../virtual-budget.mjs'
import {isBustBalance,bustPrompt,balanceShortcuts,balanceDraft,readVisitDraft,pauseWithDraft,resumeParked,clearVisitDraft} from '../visit-draft.mjs'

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
    assert.equal(isBustBalance(value), true);
    assert.equal(bustPrompt("", 169, value).label, "One left is a bust. Record zero and stay on 169?");
  }
  for (const value of [null, "", "0", "10", "0001", "1.", " 1", "1e0"])
    assert.equal(isBustBalance(value), false);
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
