import test from "node:test";
import assert from "node:assert/strict";
import { finishOptions } from "../checkout-choice.mjs";
import { checkout } from "../score.mjs";

test("each available double has one legal route of at most three darts", () => {
  const endings = [...Array.from({ length: 20 }, (_, i) => "D" + (i + 1)), "Bull"];
  for (let points = 0; points <= 180; points++) {
    const routes = finishOptions(points);
    const found = new Set();
    assert.equal(routes[0] ?? null, checkout(points));
    for (const route of routes) {
      const darts = route.split(" → ");
      assert.ok(darts.length <= 3);
      const end = darts.at(-1);
      assert.ok(endings.includes(end) && !found.has(end));
      found.add(end);
      let left = points;
      for (const dart of darts) {
        assert.match(dart, /^(Bull|25|[SDT]([1-9]|1[0-9]|20))$/);
        left -= dart === "Bull" ? 50 : dart === "25" ? 25 :
          Number(dart.slice(1)) * { S: 1, D: 2, T: 3 }[dart[0]];
      }
      assert.equal(left, 0);
    }
    assert.deepEqual(found, new Set(endings.filter(end => checkout(points, 3, end))));
  }
});

test("career routes stay first and reachable singles take priority on alternative doubles", () => {
  const options = finishOptions(41, "S9 → D16");
  assert.equal(options[0], "S9 → D16");
  assert.ok(options.includes("S1 → D20"));
  assert.deepEqual(finishOptions(170), ["T20 → T20 → Bull"]);
  assert.deepEqual(finishOptions(169), []);
  assert.ok(finishOptions(121).includes("T20 → T7 → D20"));
});

import { chooseFinish, selectedFinish, singleFallback } from "../checkout-choice.mjs";

test("first dart alternatives respect the selected target and two remaining darts", () => {
  assert.equal(singleFallback(2, "D1"), "If you hit S1 first · Bust · Stay on 2");
  assert.equal(singleFallback(50, "Bull"), "If you hit 25 first · 25 left · S1 → D12");
  assert.equal(singleFallback(40, "D20"), "If you hit S20 first · 20 left · D10");
  assert.equal(singleFallback(40, "S8 → D16"), "");
  assert.equal(singleFallback(169, null), "");
  for (let points = 2; points <= 170; points++) {
    for (const route of finishOptions(points)) {
      const first = route.split(" → ")[0];
      const hint = singleFallback(points, route);
      if (first.startsWith("S") || first === "25") {
        assert.equal(hint, "");
        continue;
      }
      const left = points - (first === "Bull" ? 25 : Number(first.slice(1)));
      if (left === 1) continue;
      const plan = hint.split(" · ").at(-1);
      if (!checkout(left, 2)) {
        const setup = hint.match(/ · Set up · T(\d+) → ([ST])(\d+) leaves (\d+) · Next visit · D(\d+)$/);
        assert.ok(setup, hint);
        const [, treble, ring, second, remaining, double] = setup;
        for (const n of [treble, second, double]) assert.ok(+n >= 1 && +n <= 20);
        assert.equal(left - 3 * treble - (ring === "S" ? 1 : 3) * second, +remaining);
        assert.equal(+remaining, 2 * double);
      }
      else {
        const darts = plan.split(" → ");
        assert.ok(darts.length <= 2);
        assert.match(darts.at(-1), /^(D[0-9]+|Bull)$/);
        assert.equal(darts.reduce((sum, dart) => sum + (dart === "Bull" ? 50 : dart === "25" ? 25 :
          Number(dart.slice(1)) * { S: 1, D: 2, T: 3 }[dart[0]]), 0), left);
      }
    }
  }
});

test("a choice is legal only for the same turn and never changes the board", () => {
  const m = { name: "Jo", human: 1, wins: [1, 0], board: { left: [200, 141], visits: [101,160,0] } };
  const [suggested, alternative] = finishOptions(141);
  const saved = chooseFinish(m, suggested, alternative);
  assert.equal(saved.board, m.board);
  assert.equal(selectedFinish(JSON.parse(JSON.stringify(saved)), suggested), alternative);
  assert.equal(chooseFinish(m, suggested, "D16"), m);
  assert.equal(selectedFinish({ ...saved, wins: [1, 2] }, suggested), suggested);
  assert.equal(selectedFinish({ ...saved, board: { left: m.board.left, visits: [...m.board.visits,0,0] } }, suggested), suggested);
  assert.equal(selectedFinish({ ...saved, finishChoice: { ...saved.finishChoice, route: "D1" } }, suggested), suggested);
  assert.equal(chooseFinish(saved, suggested, suggested).finishChoice, undefined);
});

import { finishPractice, practiseTurn, practiceLine } from "../checkout-choice.mjs";

test("checkout practice is three independent tries and undo restores the attempted route", () => {
  for (const value of [undefined, 0, 1, 169, 171, "100"]) assert.equal(finishPractice(value), null);
  const start = finishPractice(141);
  const alt = practiseTurn(start, "route");
  assert.notEqual(alt.index, start.index);
  const first = practiseTurn(alt, "miss");
  assert.equal(practiseTurn(practiseTurn(first, "route"), "undo").index, alt.index);
  const done = practiseTurn(practiseTurn(first, "hit"), "hit");
  assert.equal(practiceLine(done), "141 checkout · 2 of 3 made");
  assert.equal(practiseTurn(done, "hit"), done);
  assert.equal(practiceLine(practiseTurn(done, "undo")), "Try 3 of 3 · 141 left · 1 made");
  assert.equal(practiseTurn(done, "repeat").attempts.length, 0);
  assert.equal(start.attempts.length, 0);
  assert.equal(finishPractice(170).routes.length, 1);
});

import { checkoutPracticeCall, practiceDetailCall } from "../guided-drills.mjs";

test("checkout voice follows route, undo and the completed set", () => {
  let set = finishPractice(141);
  assert.equal(checkoutPracticeCall(set), "Try 1 of 3. You require 141. Treble 20. Then Treble 19. Then Double 12.");
  for (const action of ["miss", "route", "hit", "route", "undo"]) set = practiseTurn(set, action);
  assert.equal(checkoutPracticeCall(set), "Try 2 of 3. You require 141. Treble 17. Then Bull. Then Double 20.");
  set = practiseTurn(practiseTurn(set, "hit"), "hit");
  assert.equal(checkoutPracticeCall(set), "141 checkout. You made 2 out of 3.");
  assert.match(checkoutPracticeCall(practiseTurn(set, "repeat")), /^Try 1 of 3/);
});

import { repeatTotal, visitShortcuts as fills } from "../checkout-choice.mjs";

test("repeat uses only the previous human score and never offers a bust, duplicate or false checkout", () => {
  const match = (score, remaining, human = 0) => ({
    human, board: { left: human ? [100, remaining] : [remaining, 100],
      visits: human ? [60, score, 45] : [score, 45] }
  });
  for (const side of [0, 1]) {
    const m = match(81, 220, side);
    const before = JSON.stringify(m);
    assert.equal(repeatTotal(m), 81);
    assert.equal(JSON.stringify(m), before);
    for (const [score, left] of [[0, 90], [81, 82], [81, 80], [169, 169], [179, 200], [81, 81], [180, 301]])
      assert.equal(repeatTotal(match(score, left, side)), null);
  }
  assert.equal(repeatTotal({human:1, board:{left:[241,301],visits:[60]}}), null);
  assert.deepEqual(fills(501), [60,100,140,180]);
  assert.deepEqual(fills(40), [8,20,26,40]);
});

import { practiceHistory } from "../checkout-choice.mjs";

test("checkout practice wraps backwards and tracks each plan through undo and repeat", () => {
  const start = finishPractice(80);
  const last = practiseTurn(start, "back");
  assert.equal(last.index, start.routes.length - 1);
  assert.deepEqual(practiseTurn(last, "route"), start);
  const first = practiseTurn(start, "miss");
  const second = practiseTurn(practiseTurn(first, "route"), "hit");
  assert.deepEqual(practiceHistory(second), [
    "Try 1 · Missed · Plan T20 → D10",
    "Try 2 · Made · Plan T16 → D16",
  ]);
  const done = practiseTurn(practiseTurn(second, "back"), "hit");
  assert.equal(practiseTurn(done, "back"), done);
  assert.deepEqual(practiseTurn(done, "undo").attempts, second.attempts);
  assert.deepEqual(practiceHistory(practiseTurn(done, "repeat")), []);
  assert.deepEqual(practiceHistory(start), []);
});

import { setupHint } from "../checkout-choice.mjs";

test("setup visits always leave a real one or two dart finish without replacing checkouts", () => {
  for (let points = 0; points <= 501; points++) {
    const hint = setupHint(points);
    if (points < 159 || points > 240 || checkout(points)) {
      assert.equal(hint, "");
      continue;
    }
    const match = /^Set up · T20 → T20 → S(\d+) leaves (\d+) · Next visit · (.+)$/.exec(hint);
    assert.ok(match, String(points));
    const single = Number(match[1]);
    assert.ok(single > 0 && single <= 20);
    const left = points - 120 - single;
    assert.equal(Number(match[2]), left);
    assert.equal(match[3], checkout(left, 2));
  }
  assert.equal(setupHint(169), "Set up · T20 → T20 → S9 leaves 40 · Next visit · D20");
});

test("spoken practice detail follows route changes, completed tries, undo and repeat", () => {
  let set = finishPractice(80);
  const first = practiceDetailCall(set);
  assert.match(first, /Single 20 first, 60 left/);
  for (const action of ["miss", "route"]) set = practiseTurn(set, action);
  assert.match(practiceDetailCall(set), /Single 16 first, 64 left/);
  for (const action of ["hit", "back", "hit"]) set = practiseTurn(set, action);
  assert.equal(practiceDetailCall(set), "Try 1. Missed. Plan Treble 20. Then Double 10. " +
    "Try 2. Made. Plan Treble 16. Then Double 16. Try 3. Made. Plan Treble 20. Then Double 10.");
  assert.equal(practiceDetailCall(practiseTurn(set, "undo")), first);
  assert.equal(practiceDetailCall(practiseTurn(set, "repeat")), first);
  assert.equal(practiceDetailCall(practiseTurn(finishPractice(40), "route")), "");
});
