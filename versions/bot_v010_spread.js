// ODC Champions 2026 - EIS Fixathon Game
// Standalone bot. No imports, no filesystem, no network.
//
// v010 strategy:
//   1. Robust parsing and a guaranteed legal output every turn.
//   2. Greedy assignment heuristic: capture when affordable, reinforce before
//      erosion, prefer high-degree planets and concentrate on valuable targets.
//   3. Predict the opponent's five assignments with the same heuristic.
//   4. Evaluate every legal spread source against that predicted reply, using
//      the confirmed resolution order (assign, spread, attrition), and keep the
//      spread only when it improves our final control.

const BOT_VERSION = 'v010';

const CFG = {
  firstTurnBudgetMs: 200,
  turnBudgetMs: 18,
  turnHardMs: 40,
  firstTurnHardMs: 900,
  degreeWeight: 2.0,
  repeatBonus: 5,
  lowTolerancePenalty: 5,
  spreadMinGain: 0.5,
  opponentSpread: true
};

let planetCount = 0;
let edgeCount = 0;
let adj = [];
let turn = 0;
let initialized = false;

function readLineSafe() {
  try {
    const line = readline();
    if (line === null || line === undefined) return '';
    return String(line).trim();
  } catch (err) {
    return '';
  }
}

function toInt(value, fallback) {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim();
  if (text === '') return fallback;
  const parsed = parseInt(text, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampInt(value, low, high) {
  if (!Number.isFinite(value)) return low;
  return value < low ? low : (value > high ? high : value);
}

function nowMs() {
  return Date.now();
}

function validId(id) {
  return Number.isInteger(id) && id >= 0 && id < planetCount;
}

function readInit(firstLine) {
  const first = firstLine.split(/\s+/);
  planetCount = clampInt(toInt(first[0], 0), 0, 400);
  edgeCount = clampInt(toInt(first[1], 0), 0, 4000);

  adj = [];
  for (let i = 0; i < planetCount; i++) adj.push([]);

  const seen = new Set();
  for (let i = 0; i < edgeCount; i++) {
    const fields = readLineSafe().split(/\s+/);
    const a = toInt(fields[0], -1);
    const b = toInt(fields[1], -1);
    if (!validId(a) || !validId(b) || a === b) continue;
    const key = a < b ? a + ':' + b : b + ':' + a;
    if (seen.has(key)) continue;
    seen.add(key);
    adj[a].push(b);
    adj[b].push(a);
  }
}

function emptyState() {
  return {
    myU: new Array(planetCount).fill(0),
    myTol: new Array(planetCount).fill(0),
    oppU: new Array(planetCount).fill(0),
    oppTol: new Array(planetCount).fill(0),
    canAssign: new Array(planetCount).fill(0)
  };
}

function readTurn() {
  const first = readLineSafe();
  if (first === '') return null; // EOF: local harness only
  const lines = [first];
  for (let i = 1; i < planetCount; i++) lines.push(readLineSafe());

  const state = emptyState();
  for (let i = 0; i < planetCount; i++) {
    const fields = lines[i].split(/\s+/);
    state.myU[i] = Math.max(0, toInt(fields[0], 0));
    state.myTol[i] = clampInt(toInt(fields[1], 0), 0, 5);
    state.oppU[i] = Math.max(0, toInt(fields[2], 0));
    state.oppTol[i] = clampInt(toInt(fields[3], 0), 0, 5);
    state.canAssign[i] = toInt(fields[4], 0) === 1 ? 1 : 0;
  }
  return state;
}

// VERIFIED against the engine: control is strict majority, ties are neutral.
function computeControl(myU, oppU) {
  const control = new Array(planetCount);
  for (let i = 0; i < planetCount; i++) {
    if (myU[i] > oppU[i]) control[i] = 1;
    else if (oppU[i] > myU[i]) control[i] = -1;
    else control[i] = 0;
  }
  return control;
}

function erodesFor(control, i, side) {
  let mine = 0;
  let theirs = 0;
  const neighbours = adj[i];
  for (let k = 0; k < neighbours.length; k++) {
    const c = control[neighbours[k]];
    if (c === side) mine++;
    else if (c === -side) theirs++;
  }
  return theirs > mine ? 1 : 0;
}

// The same greedy is used for both sides so the opponent reply can be
// predicted without any hidden information.
function greedyAssignments(myU, myTol, oppU, can, control, side) {
  const added = new Uint8Array(planetCount);
  const ids = [];

  for (let k = 0; k < 5; k++) {
    const unitsLeft = 5 - k;
    let best = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < planetCount; i++) {
      if (can[i] !== 1) continue;

      const my = myU[i] + added[i];
      const other = oppU[i];
      const erodes = erodesFor(control, i, side);

      let score;
      if (my <= other) {
        const need = other - my + 1 + erodes;
        if (need <= unitsLeft) score = 100 - need * 10;
        else score = 10 - need;
      } else {
        const margin = my - other - erodes;
        score = (other > 0 && margin <= 1) ? 40 : 0;
      }

      score += adj[i].length * CFG.degreeWeight;
      if (added[i] > 0) score += CFG.repeatBonus;
      if (added[i] === 0 && myTol[i] === 1) score -= CFG.lowTolerancePenalty;

      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }

    if (best < 0) break;
    added[best]++;
    ids.push(best);
  }

  return { ids, added };
}

function firstAssignable(state) {
  for (let i = 0; i < planetCount; i++) {
    if (state.canAssign[i] === 1) return i;
  }
  return -1;
}

function opponentCanAssign(state, control) {
  const can = new Array(planetCount).fill(0);
  for (let i = 0; i < planetCount; i++) {
    if (state.oppTol[i] > 0 && (state.oppU[i] > 0 || hasNeighbourControl(control, i, -1))) {
      can[i] = 1;
    }
  }
  return can;
}

function hasNeighbourControl(control, i, side) {
  const neighbours = adj[i];
  for (let k = 0; k < neighbours.length; k++) {
    if (control[neighbours[k]] === side) return true;
  }
  return false;
}

// End-of-turn control after both players' assignments, an optional spread from
// each side, and the simultaneous attrition step.
function resolvePost(mu, ou, mySpread, oppSpread) {
  const a = mu.slice();
  const b = ou.slice();
  const n = planetCount;

  if (mySpread >= 0) {
    a[mySpread] -= 5;
    const neighbours = adj[mySpread];
    for (let k = 0; k < neighbours.length; k++) a[neighbours[k]]++;
  }
  if (oppSpread >= 0) {
    b[oppSpread] -= 5;
    const neighbours = adj[oppSpread];
    for (let k = 0; k < neighbours.length; k++) b[neighbours[k]]++;
  }

  let score = 0;
  for (let i = 0; i < n; i++) {
    let mine = 0;
    let theirs = 0;
    const neighbours = adj[i];
    for (let k = 0; k < neighbours.length; k++) {
      const j = neighbours[k];
      if (a[j] > b[j]) mine++;
      else if (b[j] > a[j]) theirs++;
    }
    let x = a[i];
    let y = b[i];
    if (theirs > mine && x > 0) x--;
    if (mine > theirs && y > 0) y--;
    if (x > y) score += 1;
    else if (y > x) score -= 1;
  }

  return score;
}

function chooseSpread(state, control, myAdded, oppAdded) {
  const myU = new Array(planetCount);
  const oppU = new Array(planetCount);
  for (let i = 0; i < planetCount; i++) {
    myU[i] = state.myU[i] + myAdded[i];
    oppU[i] = state.oppU[i] + oppAdded[i];
  }

  // Predict one greedy spread for the opponent so our evaluation does not
  // ignore a simultaneous propagation.
  let oppSpread = -1;
  if (CFG.opponentSpread) {
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < planetCount; i++) {
      if (oppU[i] < 5 || adj[i].length === 0) continue;
      const score = resolvePost(myU, oppU, -1, i);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    oppSpread = best;
  }

  const base = resolvePost(myU, oppU, -1, oppSpread);
  let bestSpread = -1;
  let bestScore = base + CFG.spreadMinGain;

  for (let i = 0; i < planetCount; i++) {
    if (myU[i] < 5 || adj[i].length === 0) continue;
    const score = resolvePost(myU, oppU, i, oppSpread);
    if (score > bestScore) {
      bestScore = score;
      bestSpread = i;
    }
  }

  return bestSpread;
}

function planMove(state, control, deadline) {
  const mine = greedyAssignments(
    state.myU, state.myTol, state.oppU, state.canAssign, control, 1);

  // Predict the opponent's reply from the pre-turn state. Both players choose
  // simultaneously, so reachability is based on the current control map.
  const oppCan = opponentCanAssign(state, control);
  const oppPlan = greedyAssignments(
    state.oppU, state.oppTol, state.myU, oppCan, control, -1);

  const spread = chooseSpread(state, control, mine.added, oppPlan.added);
  const ids = mine.ids.slice(0, 5);
  const fallback = firstAssignable(state);
  const safe = fallback >= 0 ? fallback : 0;
  while (ids.length < 5) ids.push(safe);

  return { assignments: ids, spread: spread, score: 0 };
}

// Final safety net: every id must be assignable per the engine, and we must
// always emit exactly five ids.
function validateAction(action, state) {
  const assignments = [];
  const fallback = firstAssignable(state);

  for (let i = 0; i < 5; i++) {
    let id = action && action.assignments && validId(action.assignments[i])
      ? action.assignments[i] : -1;
    if (id < 0 || state.canAssign[id] !== 1) {
      if (fallback >= 0) id = fallback;
      else if (id < 0) id = 0;
    }
    assignments.push(id);
  }

  let spread = -1;
  const src = action ? action.spread : -1;
  if (validId(src)) {
    let effective = state.myU[src];
    for (let i = 0; i < 5; i++) if (assignments[i] === src) effective++;
    if (effective >= 5 && adj[src].length > 0) spread = src;
  }
  return { assignments, spread, score: action ? action.score : 0 };
}

function main() {
  const startTime = nowMs();
  const hardDeadline = startTime + (turn === 0 ? CFG.firstTurnHardMs : CFG.turnHardMs);

  if (!initialized) {
    const firstLine = readLineSafe();
    if (firstLine === '') return false; // local harness EOF only
    readInit(firstLine);
    initialized = true;
  }

  let state;
  let parseError = '';
  try {
    state = readTurn();
  } catch (err) {
    parseError = 'parse';
    state = emptyState();
  }
  if (state === null) return false;

  const control = computeControl(state.myU, state.oppU);

  const planStart = nowMs();
  const planBudget = turn === 0 ? CFG.firstTurnBudgetMs : CFG.turnBudgetMs;
  const deadline = Math.min(planStart + planBudget, hardDeadline);

  let action;
  try {
    action = planMove(state, control, deadline);
  } catch (err) {
    action = { assignments: [], spread: -1, score: 0 };
    parseError = 'plan';
  }
  action = validateAction(action, state);

  const elapsed = nowMs() - startTime;

  for (let i = 0; i < 5; i++) console.log(String(action.assignments[i]));
  console.log(action.spread >= 0 ? String(action.spread) : 'NONE');

  const total = nowMs() - startTime;
  console.error('[BOT ' + BOT_VERSION + '] turn=' + turn + ' ms=' + elapsed +
    ' tot=' + total + ' spread=' + (action.spread >= 0 ? action.spread : 'NONE') +
    ' targets=' + action.assignments.join(',') + (parseError ? ' error=' + parseError : ''));
  turn++;
  return true;
}

try {
  while (main()) {
    // next turn
  }
} catch (err) {
  console.error('[BOT fatal] ' + (err && err.stack ? err.stack : String(err)));
}
