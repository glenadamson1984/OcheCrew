import { insideSingle, setupPlan, visitShortcuts } from "./checkout-choice.mjs";
import { previewVisit } from "./score.mjs";

// The same opening board can recur in different legs and fixtures.
function turn(s) {
  const m = s.match;
  return JSON.stringify([s.season, s.results.length, s.round, m.name, m.wins,
    m.human, m.board.left, m.board.visits]);
}

const digits = value => typeof value === "string" && /^[0-9]{1,3}$/.test(value);

export function readVisitDraft(s) {
  const m = s.match;
  if (!m || m.board.left.includes(0)) return {};
  if (digits(m.draft) && s.mobileDraftBoard === JSON.stringify(m.board) &&
      (s.mobileDraftTurn === undefined || s.mobileDraftTurn === turn(s)))
    return m.filledDraft === m.draft ? { total: m.draft, filled: true } : { total: m.draft };
  const balance = s.mobileLeftDraft;
  if (!m.draft && balance && (balance.digits === "" || digits(balance.digits)) &&
      balance.turn === turn(s)) return { left: balance.digits };
  return {};
}

export function clearVisitDraft(s) {
  const { mobileDraftBoard, mobileDraftTurn, mobileLeftDraft, ...state } = s;
  if (state.match) {
    const { leftDraft, filledDraft, ...match } = state.match;
    if ("draft" in match) match.draft = "";
    state.match = match;
  }
  return state;
}

export function writeVisitDraft(s, total, left, filled = false) {
  const state = clearVisitDraft(s);
  const m = state.match;
  if (!m || m.board.left.includes(0)) return state;
  if (digits(total)) {
    m.draft = total;
    if (filled) m.filledDraft = total;
    state.mobileDraftBoard = JSON.stringify(m.board);
    state.mobileDraftTurn = turn(state);
  } else if (left === "" || digits(left)) {
    state.mobileLeftDraft = { digits: left, turn: turn(state) };
  }
  return state;
}

// Pub and local fixtures can be parked while the player plays another match.
// Keep their drafts inside the parked match, independent of the active turn.
export function pauseWithDraft(s, total, left, pauseFixture, filled = false) {
  const active = writeVisitDraft(s, total, left, filled);
  if (active.match?.pub) {
    const draft = readVisitDraft(active);
    const parked = clearVisitDraft(active);
    if (draft.left != null) parked.match.leftDraft = draft.left;
    if (draft.filled) parked.match.filledDraft = draft.total;
    if (draft.total) parked.match.draft = draft.total;
    return pauseFixture(parked);
  }
  return pauseFixture(active);
}

export function resumeParked(s) {
  return writeVisitDraft(s, s.match?.draft, s.match?.leftDraft, s.match?.filledDraft === s.match?.draft);
}

// A typed 1 can be the first digit of a longer balance. Only offer
// a zero visit if the player could actually have reached one.
export function isBustBalance(value, remaining) {
  if (typeof value !== "string" || !/^0{0,2}1$/.test(value)) return false;
  if (!Number.isInteger(remaining) || remaining < 2 || remaining > 181) return false;
  try {
    return !!previewVisit({ left: [remaining], visits: [] }, String(remaining - 1)).bust;
  } catch {
    return false;
  }
}

export function bustPrompt(raw, remaining, balance = null) {
  if (isBustBalance(balance, remaining))
    return { label: "One left is a bust. Record zero and stay on " + remaining + "?", zero: true };
  if (balance) return { label: "Discard " + balance + " left and record a bust? You stay on " + remaining + ".", zero: true };
  const discard = raw ? "Replace " + raw + " with zero?" : "Record this visit as zero?";
  return { label: discard + " You stay on " + remaining + ".", zero: true };
}

// Convert only a legal end-of-visit balance. The normal scorer still owns
// submission, checkout confirmation, pause drafts and undo.
export function balanceDraft(board, input) {
  const before = board.left[board.visits.length % 2];
  if (!/^[0-9]{1,3}$/.test(input) || Number(input) > before)
    throw Error("Enter a balance from 0 to " + before + ".");
  if (Number(input) === 1 && !isBustBalance(input, before))
    throw Error("You cannot leave 1 from " + before + " in three darts. Check the balance.");
  if (Number(input) === 1) throw Error("One left is a bust. Use Bust / 0 to record zero.");
  const total = String(before - Number(input));
  const preview = previewVisit(board, total);
  return { total, label: total + " scored · " + preview.label };
}

// Leave room for four thumb targets. A shortcut never records a finish.
export function balanceShortcuts(board) {
  const before = board.left[board.visits.length % 2];
  const choices = [];
  const setup = setupPlan(before);
  // Outside setup range, mirror the scorer's quick totals as balances.
  const targets = !setup && before > 230
    ? visitShortcuts(before).map(total => before - total)
    : [40, 32, 16, 50, 20, 8, 4, 2];
  const preferred = setup?.left ?? insideSingle(before);
  if (preferred != null) targets.unshift(preferred);
  for (const left of new Set(targets)) {
    if (left >= before || before - left > 180) continue;
    try {
      balanceDraft(board, String(left));
      choices.push(left);
      if (choices.length === 4) break;
    } catch {
      // A total below 180 can still be impossible with three darts.
    }
  }
  return choices.sort((a, b) => a - b);
}

// A paused entry is a preview only. Never apply the patch or play a CPU turn.
export function pausedPreview(match, entry = { total: match?.draft, left: match?.leftDraft }) {
  if (!match || match.board.left.includes(0)) return "";
  const { total, left } = entry;
  const byLeft = left != null;
  const value = byLeft ? left : total;
  if (byLeft && value === "") return "Points left · No digits yet";
  if (typeof value !== "string" || !/^[0-9]{1,3}$/.test(value)) return "";
  const prefix = "Unsubmitted · " + value + (byLeft ? " left" : " points");
  if (byLeft && isBustBalance(value, match.board.left[match.board.visits.length % 2])) return prefix + " · Bust · Resume to confirm";
  try {
    if (byLeft) return "Unsubmitted · " + balanceDraft(match.board, value).label;
    return prefix + " · " + previewVisit(match.board, value).label;
  } catch (error) {
    return prefix + " · Check entry · " + error.message;
  }
}

// Reinterpret a typed balance without committing the visit.
export function balanceConversion(board, raw) {
  if (!raw) return null;
  try {
    const { total } = balanceDraft(board, raw);
    if (Number(raw) === Number(total)) return null;
    return { total, label: raw + " left? Fill " + total + " scored" };
  } catch {
    return null;
  }
}
