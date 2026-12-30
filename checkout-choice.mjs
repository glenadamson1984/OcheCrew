import { checkout } from "./score.mjs";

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
