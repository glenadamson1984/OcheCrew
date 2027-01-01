import { checkout, previewVisit } from "./score.mjs";

// One route per reachable finishing double. Keep the career drill route
// first and prefer an easy single when it leaves the requested double.
export function finishOptions(points, suggested = checkout(points)) {
  if (!suggested || !Number.isInteger(points) || points < 2 || points > 170) return [];
  const routes = [suggested];
  const suggestedEnd = suggested.split(" → ").at(-1);
  for (const end of [16, 20, 18, 12, 10, 8, 4, 2, 1, 14, 6, 9, 5, 3, 7, 11, 13, 15, 17, 19, 25]) {
    const label = end === 25 ? "Bull" : "D" + end;
    if (suggestedEnd === label) continue;
    const leave = points - 2 * end;
    if (leave < 0 || leave > 120) continue;
    let route = checkout(points, 3, label);
    if (!route) continue;
    if (leave >= 1 && leave <= 20) route = "S" + leave + " → " + label;
    else if (leave === 25) route = "25 → " + label;
    else if (route.split(" → ").length === 3) {
      for (let treble = 20; treble >= 1; treble--) {
        const single = leave - treble * 3;
        if (single >= 1 && single <= 20) {
          route = "T" + treble + " → S" + single + " → " + label;
          break;
        }
      }
    }
    routes.push(route);
  }
  return routes;
}

// A hypothetical first dart only. Never add it to the recorded visit.
export function singleFallback(points, route) {
  const first = route?.split(" → ")[0];
  if (!Number.isInteger(points) || !/^(Bull|[DT]([1-9]|1[0-9]|20))$/.test(first)) return "";
  const hit = first === "Bull" ? 25 : Number(first.slice(1));
  const left = points - hit;
  const prefix = "If you hit " + (hit === 25 ? "25" : "S" + hit) + " first · ";
  if (left === 1) return prefix + "Bust · Stay on " + points;
  let next = checkout(left, 1);
  // Prefer a single to set up a familiar double when possible.
  if (!next) {
    for (const end of [16, 20, 18, 12, 10, 8, 4, 2, 1]) {
      const single = left - 2 * end;
      if (single >= 1 && single <= 20) {
        next = "S" + single + " → D" + end;
        break;
      }
    }
  }
  return prefix + left + " left · " + (next || checkout(left, 2) || recoverySetup(left));
}

// Use only the first two darts of a three-dart route. Prefer a single
// second dart, then familiar doubles over the default high-scoring route.
function recoverySetup(left) {
  const routes = finishOptions(left).map(route => route.split(" → "));
  const preferred = [16, 20, 18, 12, 10, 8];
  for (const ring of ["S", "T"]) {
    const choices = routes.filter(([first, second, end]) =>
      first.startsWith("T") && second?.startsWith(ring) && end?.startsWith("D"));
    const plan = choices.find(([, , end]) => preferred.includes(Number(end.slice(1)))) || choices[0];
    if (plan) {
      const [first, second, end] = plan;
      return "Set up · " + first + " → " + second + " leaves " + 2 * Number(end.slice(1)) + " · Next visit · " + end;
    }
  }
  return "No two-dart finish";
}

// Older clients can carry extra fields forward when the board changes.
// Only display a choice that is still legal for this exact visit.
function stamp(m) {
  return JSON.stringify([m.name, m.wins, m.human, m.board.left, m.board.visits.length]);
}

export function selectedFinish(m, suggested) {
  const saved = m.finishChoice;
  if (!saved || m.board.left.includes(0) || saved.turn !== stamp(m)) return suggested;
  const options = finishOptions(m.board.left[m.human], suggested);
  return options.includes(saved.route) ? saved.route : suggested;
}

export function clearFinish(m) {
  const { finishChoice, ...rest } = m;
  return rest;
}

export function chooseFinish(m, suggested, route) {
  if (m.paused || m.board.left.includes(0) ||
      !finishOptions(m.board.left[m.human], suggested).includes(route)) return m;
  return route === suggested ? clearFinish(m) : { ...m, finishChoice: { route, turn: stamp(m) } };
}

// A short, unsaved drill. Only the checkout total comes from the scorecard.
export function finishPractice(points) {
  const routes = finishOptions(points);
  return routes.length ? { points, routes, index: 0, attempts: [] } : null;
}

export function practiseTurn(set, action) {
  const { routes, index, attempts } = set;
  if (action === "undo" && attempts.length)
    return { ...set, index: attempts.at(-1).index, attempts: attempts.slice(0, -1) };
  if (attempts.length === 3)
    return action === "repeat" ? { ...set, attempts: [] } : set;
  if (action === "route" || action === "back") {
    const step = action === "route" ? 1 : -1;
    return { ...set, index: (index + step + routes.length) % routes.length };
  }
  if (action !== "hit" && action !== "miss") return set;
  return { ...set, attempts: [...attempts, { index, hit: action === "hit" }] };
}

// The route is the plan on screen. Only the outcome is reported by the player.
export function practiceHistory({ attempts, routes }) {
  return attempts.map(({ index, hit }, i) =>
    "Try " + (i + 1) + " · " + (hit ? "Made" : "Missed") + " · Plan " + routes[index]);
}

export function practiceLine({ points, attempts }) {
  const hits = attempts.filter(a => a.hit).length;
  return attempts.length === 3 ? points + " checkout · " + hits + " of 3 made" :
    "Try " + (attempts.length + 1) + " of 3 · " + points + " left · " + hits + " made";
}

// A single inside the finishing double scores half and leaves half.
// S1 on D1 is a bust, so it must never appear as a scoring shortcut.
export function insideSingle(remaining) {
  if (remaining === 50) return 25;
  if (Number.isInteger(remaining) && remaining >= 4 && remaining <= 40 && remaining % 2 === 0)
    return remaining / 2;
}

// A shortcut only fills the visit field. Keep room for a legal checkout,
// then offer common scores and visits that leave familiar doubles.
export function visitShortcuts(remaining) {
  if (!Number.isInteger(remaining) || remaining < 2) return [];
  const finish = checkout(remaining);
  const choices = [insideSingle(remaining), 60, 100, setupPlan(remaining)?.total, 140, 180, 45, 41, 26, 20,
    ...[32, 40, 16, 8, 4, 2].map(left => remaining - left)];
  const values = [...new Set(choices)].filter(n => n > 0 && n < remaining - 1);
  const result = values.slice(0, finish ? 3 : 4).sort((a, b) => a - b);
  if (finish) result.push(remaining);
  return result;
}

// Only repeat a completed human visit on the player's next turn.
export function repeatTotal({ board, human }) {
  const { visits, left } = board;
  if (visits.length % 2 !== human || left.includes(0)) return null;
  const last = visits.at(-2);
  if (!Number.isInteger(last) || last <= 0 || visitShortcuts(left[human]).includes(last)) return null;
  try {
    return previewVisit(board, String(last)).bust ? null : last;
  } catch {
    return null;
  }
}

// A setup visit is advice only. Never pass this route to double-out validation.
export function setupPlan(points) {
  if (!Number.isInteger(points) || points < 159 || points > 240 || checkout(points)) return null;
  // After two treble twenties, prefer a familiar double, then a two-dart finish.
  const singles = [points - 160, points - 152, points - 156, ...Array.from({ length: 20 }, (_, i) => 20 - i)];
  for (const single of singles) {
    if (single < 1 || single > 20) continue;
    const left = points - 120 - single;
    const next = checkout(left, 2);
    if (next) return { single, total: 120 + single, left, next };
  }
  return null;
}

export function setupHint(points) {
  const plan = setupPlan(points);
  if (!plan) return "";
  const { single, left, next } = plan;
  return "Set up · T20 → T20 → S" + single + " leaves " + left + " · Next visit · " + next;
}
