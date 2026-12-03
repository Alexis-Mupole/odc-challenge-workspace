// ODC Champions 2026 - EIS Fixathon Game
// Standalone bot. No imports, no filesystem, no network.
//
// v006 priorities:
//   1. Always emit 5 legal assignments and a legal spread/NONE.
//   2. Degrade gracefully when the budget runs out: never dump all remaining
//      units on one planet, spread them over the top targets instead.
//   3. Keep a wide safety margin: the referee CPU measured ~20x slower than
//      the local one, so the internal budget is far below the 50 ms limit.

const BOT_VERSION = 'v006';

const CFG = {
  firstTurnBudgetMs: 450,
  turnBudgetMs: 10,
  maxEvaluations: 150,
  maxSpreadSources: 3,
  targetShortlist: 9,
  ctrlWeight: 1000,
  unitWeight: 1.5,
  reachWeight: 0.4,
  winBonus: 1000000
};

let planetCount = 0;
let edgeCount = 0;
let adj = [];
let prevControl = [];
let turn = 0;
let initialized = false;
let evalCount = 0;

function outOfBudget(deadline) {
  return nowMs() > deadline || evalCount > CFG.maxEvaluations;
}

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

function validId(id) {
  return Number.isInteger(id) && id >= 0 && id < planetCount;
}

function nowMs() {
  return Date.now();
}

function readInit(firstLine) {
  const first = firstLine.split(/\s+/);
  planetCount = clampInt(toInt(first[0], 0), 0, 200);
  edgeCount = clampInt(toInt(first[1], 0), 0, 2000);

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
  prevControl = new Array(planetCount).fill(0);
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
  if (first === '') return null; // EOF, local harness only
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

// Strict advantage wins; ties keep the previous owner (engine hypothesis,
// cross-checked against canAssign).
function computeControl(myU, oppU, prior) {
  const control = new Array(planetCount);
  for (let i = 0; i < planetCount; i++) {
    if (myU[i] > oppU[i]) control[i] = 1;
    else if (oppU[i] > myU[i]) control[i] = -1;
    else control[i] = prior && prior.length === planetCount ? prior[i] : 0;
  }
  return control;
}

// canAssign is engine truth. If a 0-unit planet is assignable but our control
// guess sees no controlled neighbour, promote a previously tied neighbour.
function reconcileControl(state, control) {
  for (let i = 0; i < planetCount; i++) {
    if (state.canAssign[i] !== 1 || state.myU[i] > 0) continue;
    let reachable = false;
    const neighbours = adj[i];
    for (let k = 0; k < neighbours.length; k++) {
      if (control[neighbours[k]] === 1) { reachable = true; break; }
    }
    if (reachable) continue;
    for (let k = 0; k < neighbours.length; k++) {
      const j = neighbours[k];
      if (prevControl[j] === 1 && state.myU[j] >= state.oppU[j]) {
        control[j] = 1;
        break;
      }
    }
  }
}

function computeOpponentCanAssign(state, control) {
  const result = new Array(planetCount).fill(0);
  for (let i = 0; i < planetCount; i++) {
    if (state.oppTol[i] <= 0) continue;
    if (state.oppU[i] > 0) { result[i] = 1; continue; }
    const neighbours = adj[i];
    for (let k = 0; k < neighbours.length; k++) {
      if (control[neighbours[k]] === -1) { result[i] = 1; break; }
    }
  }
  return result;
}

// One engine turn for our move; opponent stays as observed.
function simulate(state, counts, spreadSource, controlBefore) {
  const myU = state.myU.slice();
  const oppU = state.oppU.slice();

  for (let i = 0; i < planetCount; i++) {
    if (counts[i] > 0) myU[i] += counts[i];
  }
  let control = computeControl(myU, oppU, controlBefore);

  if (spreadSource >= 0 && myU[spreadSource] >= 5 && adj[spreadSource].length > 0) {
    myU[spreadSource] -= 5;
    const neighbours = adj[spreadSource];
    for (let k = 0; k < neighbours.length; k++) myU[neighbours[k]] += 1;
    control = computeControl(myU, oppU, control);
  }

  const myLoss = new Uint8Array(planetCount);
  const oppLoss = new Uint8Array(planetCount);
  for (let i = 0; i < planetCount; i++) {
    let mine = 0;
    let theirs = 0;
    const neighbours = adj[i];
    for (let k = 0; k < neighbours.length; k++) {
      const c = control[neighbours[k]];
      if (c === 1) mine++;
      else if (c === -1) theirs++;
    }
    if (theirs > mine) myLoss[i] = 1;
    else if (mine > theirs) oppLoss[i] = 1;
  }
  for (let i = 0; i < planetCount; i++) {
    if (myLoss[i] && myU[i] > 0) myU[i]--;
    if (oppLoss[i] && oppU[i] > 0) oppU[i]--;
  }
  control = computeControl(myU, oppU, control);

  let myCount = 0;
  let oppCount = 0;
  for (let i = 0; i < planetCount; i++) {
    if (control[i] === 1) myCount++;
    else if (control[i] === -1) oppCount++;
  }
  return { myU, oppU, control, myCount, oppCount };
}

function scoreState(result, state, opponentCanAssign) {
  let score = (result.myCount - result.oppCount) * CFG.ctrlWeight;
  if (result.myCount === planetCount) score += CFG.winBonus;

  let myUnits = 0;
  let oppUnits = 0;
  let reach = 0;
  let position = 0;
  let risk = 0;

  for (let i = 0; i < planetCount; i++) {
    myUnits += result.myU[i];
    oppUnits += result.oppU[i];

    const mine = result.myU[i];
    const theirs = result.oppU[i];
    const ctrl = result.control[i];

    if (mine === 0 && ctrl !== 1) {
      const neighbours = adj[i];
      for (let k = 0; k < neighbours.length; k++) {
        if (result.control[neighbours[k]] === 1) { reach++; break; }
      }
    }

    if (ctrl !== 1) continue;

    let ownNeighbours = 0;
    let enemyNeighbours = 0;
    const neighbours = adj[i];
    for (let k = 0; k < neighbours.length; k++) {
      const c = result.control[neighbours[k]];
      if (c === 1) ownNeighbours++;
      else if (c === -1) enemyNeighbours++;
    }

    if (mine >= 5) position += adj[i].length * 2.5 + 4;
    if (enemyNeighbours > 0) {
      position += Math.min(mine, 6) * 0.5;
      if (mine <= 1) risk += 10 * enemyNeighbours;
      else if (mine <= 4) risk += 2 * enemyNeighbours;
    }
    position += Math.min(state.myTol[i], 5) * 0.3;
    if (opponentCanAssign[i] && mine <= theirs + 5) risk += 1.5;
    if (ownNeighbours === 0 && enemyNeighbours === 0) position += 0.2;
  }

  score += myUnits * CFG.unitWeight - oppUnits * CFG.unitWeight * 0.3;
  score += reach * CFG.reachWeight + position - risk;
  return Number.isFinite(score) ? score : -1e9;
}

function evaluatePlan(state, control, opponentCanAssign, counts, source) {
  evalCount++;
  const ready = source >= 0 &&
    state.myU[source] + counts[source] >= 5 &&
    adj[source].length > 0;
  const result = simulate(state, counts, ready ? source : -1, control);
  return {
    score: scoreState(result, state, opponentCanAssign),
    result,
    ready
  };
}

function targetPriority(state, control, opponentCanAssign, p) {
  const mine = state.myU[p];
  const theirs = state.oppU[p];
  let value = 0;

  if (mine <= theirs) {
    const need = theirs - mine + 1;
    if (need <= 1) value += 120;
    else if (need <= 2) value += 75;
    else if (need <= 5) value += 35;
    else value -= 25;
  } else {
    value += 12;
  }

  value += adj[p].length * 2;

  let ownNeighbours = 0;
  let enemyNeighbours = 0;
  const neighbours = adj[p];
  for (let k = 0; k < neighbours.length; k++) {
    const c = control[neighbours[k]];
    if (c === 1) ownNeighbours++;
    else if (c === -1) enemyNeighbours++;
  }

  if (control[p] === 1) {
    if (enemyNeighbours > ownNeighbours) {
      value += 14 + Math.max(0, 3 - mine) * 6;
    }
    value += Math.min(state.myTol[p], 5) * 0.8;
    if (mine >= 5) value += 10;
  }

  if (opponentCanAssign[p]) value -= 7;
  if (state.myTol[p] === 1) value += 4;
  return value;
}

function buildShortlist(state, control, opponentCanAssign, source) {
  const scored = [];
  for (let p = 0; p < planetCount; p++) {
    if (state.canAssign[p] !== 1) continue;
    scored.push({ p, value: targetPriority(state, control, opponentCanAssign, p) });
  }
  scored.sort((a, b) => b.value - a.value);

  const list = [];
  const seen = new Set();
  for (let i = 0; i < scored.length && list.length < CFG.targetShortlist; i++) {
    list.push(scored[i].p);
    seen.add(scored[i].p);
  }
  if (source >= 0 && state.canAssign[source] === 1 && !seen.has(source)) {
    list.push(source);
  }
  return list;
}

function buildSpreadSources(state, control) {
  const candidates = [{ source: -1, value: 0 }];
  const scored = [];

  for (let p = 0; p < planetCount; p++) {
    const degree = adj[p].length;
    if (degree < 2) continue;
    if (state.myU[p] >= state.oppU[p] && state.myU[p] >= 5) {
      // Ready now.
    } else if (state.myU[p] > state.oppU[p] && 5 - state.myU[p] <= 3 &&
      state.canAssign[p] === 1) {
      // Can be made ready with assignments.
    } else {
      continue;
    }

    const shortfall = Math.max(0, 5 - state.myU[p]);
    let value = degree * 2.5 - shortfall * 3;
    if (state.myU[p] >= 5) value += 12;
    if (control[p] === 1) value += 4;
    if (state.myTol[p] > 0) value += 2;
    scored.push({ source: p, value });
  }

  scored.sort((a, b) => b.value - a.value);
  for (let i = 0; i < Math.min(scored.length, CFG.maxSpreadSources); i++) {
    candidates.push(scored[i]);
  }
  return candidates;
}

function firstAssignable(state, shortlist) {
  for (let i = 0; i < shortlist.length; i++) {
    if (state.canAssign[shortlist[i]] === 1) return shortlist[i];
  }
  for (let i = 0; i < planetCount; i++) {
    if (state.canAssign[i] === 1) return i;
  }
  return -1;
}

function chooseAssignments(state, control, opponentCanAssign, source, shortlist, deadline) {
  const counts = new Uint8Array(planetCount);
  let slots = 5;

  if (source >= 0 && state.canAssign[source] === 1) {
    const shortfall = Math.max(0, 5 - state.myU[source]);
    const give = Math.min(slots, shortfall);
    if (give > 0) {
      counts[source] += give;
      slots -= give;
    }
  }

  for (let slot = 0; slot < slots; slot++) {
    if (outOfBudget(deadline)) break;
    const base = evaluatePlan(state, control, opponentCanAssign, counts, source).score;
    let bestPlanet = -1;
    let bestGain = -1e18;

    for (let k = 0; k < shortlist.length; k++) {
      // Fine-grained deadline check: never risk the whole turn budget on a
      // single evaluation pass, one candidate at a time.
      if (outOfBudget(deadline)) break;
      const p = shortlist[k];
      if (state.canAssign[p] !== 1) continue;
      counts[p]++;
      const gain = evaluatePlan(state, control, opponentCanAssign, counts, source).score - base;
      counts[p]--;
      if (gain > bestGain) {
        bestGain = gain;
        bestPlanet = p;
      }
    }
    if (bestPlanet < 0) break;
    counts[bestPlanet]++;
  }

  // Graceful fallback: whatever the budget allowed, fill the remaining slots
  // by spreading them over the ranked targets instead of stacking one planet.
  let used = 0;
  for (let i = 0; i < planetCount; i++) used += counts[i];
  const pool = shortlist.length > 0 ? shortlist : [];
  let cursor = 0;
  while (used < 5) {
    let p = -1;
    for (let k = 0; k < pool.length; k++) {
      const candidate = pool[(cursor + k) % pool.length];
      if (state.canAssign[candidate] === 1) { p = candidate; break; }
    }
    if (p < 0) p = firstAssignable(state, shortlist);
    if (p < 0) p = 0;
    counts[p]++;
    used++;
    cursor++;
  }
  return counts;
}

function countsToAssignments(counts, state) {
  const assignments = [];
  for (let p = 0; p < planetCount && assignments.length < 5; p++) {
    for (let k = 0; k < counts[p] && assignments.length < 5; k++) assignments.push(p);
  }
  let fallback = -1;
  for (let i = 0; i < planetCount; i++) {
    if (state.canAssign[i] === 1) { fallback = i; break; }
  }
  if (fallback < 0) {
    for (let i = 0; i < planetCount; i++) {
      if (state.myTol[i] > 0) { fallback = i; break; }
    }
  }
  if (fallback < 0) fallback = 0;
  while (assignments.length < 5) assignments.push(fallback);
  return assignments;
}

function quickPlan(state, control, opponentCanAssign) {
  const shortlist = buildShortlist(state, control, opponentCanAssign, -1);
  const counts = new Uint8Array(planetCount);
  let fallback = firstAssignable(state, shortlist);
  if (fallback < 0) fallback = 0;
  for (let i = 0; i < 5; i++) {
    if (i < shortlist.length) counts[shortlist[i % shortlist.length]]++;
    else counts[fallback]++;
  }
  return {
    assignments: countsToAssignments(counts, state),
    spread: -1,
    score: evaluatePlan(state, control, opponentCanAssign, counts, -1).score
  };
}

function validateAction(action, state) {
  const assignments = [];
  for (let i = 0; i < 5; i++) {
    let id = action && action.assignments && validId(action.assignments[i])
      ? action.assignments[i] : -1;
    if (id < 0 || state.canAssign[id] !== 1) {
      let replacement = -1;
      for (let p = 0; p < planetCount; p++) {
        if (state.canAssign[p] === 1) { replacement = p; break; }
      }
      if (replacement < 0) replacement = validId(id) ? id : 0;
      id = replacement;
    }
    assignments.push(id);
  }

  // spread is an integer planet id, or -1 for none. It must stay numeric:
  // the previous version stored the string '4', which validId() rejected,
  // so every spread was silently dropped.
  let spread = -1;
  const src = action ? action.spread : -1;
  if (validId(src)) {
    let effective = state.myU[src];
    for (let i = 0; i < 5; i++) if (assignments[i] === src) effective++;
    if (effective >= 5 && adj[src].length > 0) spread = src;
  }
  return { assignments, spread, score: action ? action.score : -1e9 };
}

function planMove(state, control, opponentCanAssign, deadline) {
  const shortlist = buildShortlist(state, control, opponentCanAssign, -1);
  const sources = buildSpreadSources(state, control);
  let best = null;

  for (let c = 0; c < sources.length; c++) {
    if (best && outOfBudget(deadline)) break;
    const source = sources[c].source;
    const counts = chooseAssignments(state, control, opponentCanAssign, source, shortlist, deadline);
    const verdict = evaluatePlan(state, control, opponentCanAssign, counts, source);
    if (!best || verdict.score > best.score) {
      best = {
        assignments: countsToAssignments(counts, state),
        spread: verdict.ready ? source : -1,
        score: verdict.score
      };
    }
  }

  if (!best) best = quickPlan(state, control, opponentCanAssign);
  return best;
}

function main() {
  const startTime = nowMs();
  const deadline = startTime + (turn === 0 ? CFG.firstTurnBudgetMs : CFG.turnBudgetMs);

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

  const control = computeControl(state.myU, state.oppU, prevControl);
  reconcileControl(state, control);
  prevControl = control;

  const opponentCanAssign = computeOpponentCanAssign(state, control);

  if (turn === 0) { for (let i = 0; i < planetCount; i++) console.error('[ADJ] ' + i + ' ' + adj[i].join(',')); }
  if (turn <= 14) {
    console.error('[STATE] t=' + turn + ' n=' + planetCount);
    for (let i = 0; i < planetCount; i++) {
      console.error('[P] ' + i + ' ' + state.myU[i] + ' ' + state.myTol[i] + ' ' + state.oppU[i] + ' ' + state.oppTol[i] + ' ' + state.canAssign[i] + ' ' + control[i]);
    }
  }
  evalCount = 0;

  let action;
  try {
    action = planMove(state, control, opponentCanAssign, deadline);
  } catch (err) {
    action = quickPlan(state, control, opponentCanAssign);
    parseError = 'plan';
  }
  action = validateAction(action, state);

  const elapsed = nowMs() - startTime;

  for (let i = 0; i < 5; i++) console.log(String(action.assignments[i]));
  console.log(action.spread >= 0 ? String(action.spread) : 'NONE');

  const total = nowMs() - startTime;
  console.error('[BOT ' + BOT_VERSION + '] turn=' + turn + ' ms=' + elapsed +
    ' tot=' + total + ' evals=' + evalCount +
    ' score=' + Math.round(action.score) +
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
