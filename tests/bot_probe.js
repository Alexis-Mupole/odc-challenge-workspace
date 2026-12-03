// ODC Champions 2026 - EIS Fixathon Game
// Standalone bot. No imports, no filesystem, no network.
//
// v009 strategy:
//   1. Robust parsing and a guaranteed legal output every turn.
//   2. Assignment uses the proven erosion-aware greedy heuristic: capture when
//      affordable, reinforce a contested planet when it would otherwise erode,
//      prefer high-degree planets, and concentrate units.
//   3. No spread in this version: spread is added and measured separately so
//      its effect can be isolated.

const BOT_VERSION = 'v009probe';

const CFG = {
  firstTurnBudgetMs: 150,
  turnBudgetMs: 14,
  turnHardMs: 40,
  firstTurnHardMs: 900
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

// Erosion happens after assignments and spread: a planet with more opponent
// controlled neighbours than friendly ones loses one of our units.
function erodesNow(control, i) {
  let mine = 0;
  let theirs = 0;
  const neighbours = adj[i];
  for (let k = 0; k < neighbours.length; k++) {
    const c = control[neighbours[k]];
    if (c === 1) mine++;
    else if (c === -1) theirs++;
  }
  return theirs > mine ? 1 : 0;
}

// Proven greedy assignment heuristic, adapted to this engine.
function chooseAssignments(state, control) {
  const added = new Uint8Array(planetCount);
  let slots = 5;

  for (let k = 0; k < slots; k++) {
    const unitsLeft = slots - k;
    let best = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < planetCount; i++) {
      if (state.canAssign[i] !== 1) continue;

      const my = state.myU[i] + added[i];
      const other = state.oppU[i];
      const erodes = erodesNow(control, i);

      let score;
      if (my <= other) {
        const need = other - my + 1 + erodes;
        if (need <= unitsLeft) score = 100 - need * 10;
        else score = 10 - need;
      } else {
        const margin = my - other - erodes;
        score = (other > 0 && margin <= 1) ? 40 : 0;
      }

      score += adj[i].length;
      if (added[i] > 0) score += 5;
      if (added[i] === 0 && state.myTol[i] === 1) score -= 5;

      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }

    if (best < 0) break;
    added[best]++;
  }

  return added;
}

function firstAssignable(state) {
  for (let i = 0; i < planetCount; i++) {
    if (state.canAssign[i] === 1) return i;
  }
  return -1;
}

function countsToAssignments(counts, state) {
  const assignments = [];
  for (let p = 0; p < planetCount && assignments.length < 5; p++) {
    for (let k = 0; k < counts[p] && assignments.length < 5; k++) assignments.push(p);
  }
  let fallback = firstAssignable(state);
  if (fallback < 0) {
    for (let i = 0; i < planetCount; i++) {
      if (state.myTol[i] > 0) { fallback = i; break; }
    }
  }
  if (fallback < 0) fallback = 0;
  while (assignments.length < 5) assignments.push(fallback);
  return assignments;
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

function planMove(state, control, deadline) {
  const counts = chooseAssignments(state, control);
  return {
    assignments: countsToAssignments(counts, state),
    spread: -1,
    score: 0
  };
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

  if (turn === 0) { for (let i = 0; i < planetCount; i++) console.error('[ADJ] ' + i + ' ' + adj[i].join(',')); }
  console.error('[STATE] t=' + turn + ' n=' + planetCount);
  for (let i = 0; i < planetCount; i++) console.error('[P] ' + i + ' ' + state.myU[i] + ' ' + state.myTol[i] + ' ' + state.oppU[i] + ' ' + state.oppTol[i] + ' ' + state.canAssign[i]);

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
    ' tot=' + total +
    ' spread=' + (action.spread >= 0 ? action.spread : 'NONE') +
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
