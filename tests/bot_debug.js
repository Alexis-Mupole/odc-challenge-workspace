// ODC Champions 2026 - EIS Fixathon Game
// Standalone bot. No imports, no filesystem, no network.
// Strategy: bounded greedy search over spread sources + 5 unit assignments,
// with one-step simulation of control and attrition.

const BOT_VERSION = 'v004-greedy';

const CFG = {
  firstTurnBudgetMs: 800,
  turnBudgetMs: 35,        // internal budget; official limit is 50 ms
  maxSpreadCandidates: 7,
  ctrlWeight: 1000,
  unitWeight: 2,
  reachWeight: 0.5,
  toleranceWeight: 0.2,
  frontierRiskWeight: 4,
  winBonus: 1000000
};

let planetCount = 0;
let edgeCount = 0;
let adj = [];
let prevControl = [];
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

function validId(id) {
  return Number.isInteger(id) && id >= 0 && id < planetCount;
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
  if (first === '') return null; // EOF, only used by the local harness
  const state = emptyState();
  const lines = [first];
  for (let i = 1; i < planetCount; i++) lines.push(readLineSafe());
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

// Control hypothesis: strict advantage wins; tie keeps previous owner.
function computeControl(myU, oppU, prior) {
  const control = new Array(planetCount);
  for (let i = 0; i < planetCount; i++) {
    if (myU[i] > oppU[i]) control[i] = 1;
    else if (oppU[i] > myU[i]) control[i] = -1;
    else control[i] = prior && prior.length === planetCount ? prior[i] : 0;
  }
  return control;
}

// canAssign is engine truth. If it disagrees with our control guess, prefer a
// previously controlled tied neighbour when explaining reachability.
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

// One full engine turn (our move only; opponent is represented by current units).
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
  let defence = 0;
  let risk = 0;
  let tolerance = 0;

  for (let i = 0; i < planetCount; i++) {
    myUnits += result.myU[i];
    oppUnits += result.oppU[i];

    if (result.myU[i] === 0 && result.control[i] !== 1) {
      const neighbours = adj[i];
      for (let k = 0; k < neighbours.length; k++) {
        if (result.control[neighbours[k]] === 1) { reach++; break; }
      }
    }

    if (result.control[i] !== 1) continue;

    let ownNeighbours = 0;
    let enemyNeighbours = 0;
    const neighbours = adj[i];
    for (let k = 0; k < neighbours.length; k++) {
      const c = result.control[neighbours[k]];
      if (c === 1) ownNeighbours++;
      else if (c === -1) enemyNeighbours++;
    }
    if (enemyNeighbours > 0) {
      defence += Math.min(result.myU[i], 8) * 0.6;
      if (result.myU[i] <= 1) risk += CFG.frontierRiskWeight * enemyNeighbours;
      else if (opponentCanAssign[i] && result.myU[i] <= 5) risk += 1;
    }
    tolerance += Math.min(state.myTol[i], 5) * CFG.toleranceWeight;
    if (ownNeighbours === 0) tolerance += 0.05;
  }

  score += myUnits * CFG.unitWeight - oppUnits * CFG.unitWeight * 0.25;
  score += reach * CFG.reachWeight + defence + tolerance - risk;
  return Number.isFinite(score) ? score : -1e9;
}

function makeEvaluator(state, control, opponentCanAssign, deadline) {
  return function evaluate(counts, spreadSource) {
    const ready = spreadSource >= 0 &&
      state.myU[spreadSource] + counts[spreadSource] >= 5 &&
      adj[spreadSource].length > 0;
    const result = simulate(state, counts, ready ? spreadSource : -1, control);
    return {
      score: scoreState(result, state, opponentCanAssign),
      result
    };
  };
}

function buildSpreadCandidates(state) {
  const candidates = [{ source: -1 }];
  const list = [];
  for (let i = 0; i < planetCount; i++) {
    const degree = adj[i].length;
    if (degree === 0) continue;
    const shortfall = 5 - state.myU[i];
    if (shortfall > 5) continue; // cannot make it a valid spread source this turn
    let value = degree * 2;
    if (state.myU[i] >= 5) value += 12;
    else value -= shortfall * 3;
    if (state.myU[i] > 5) value += (state.myU[i] - 5) * 0.5;
    if (state.myTol[i] > 0) value += 2;
    list.push({ source: i, value });
  }
  list.sort((a, b) => b.value - a.value);
  for (let i = 0; i < Math.min(list.length, CFG.maxSpreadCandidates); i++) {
    candidates.push(list[i]);
  }
  return candidates;
}

function chooseAssignments(state, candidate, evaluate, deadline) {
  const counts = new Uint8Array(planetCount);
  let slots = 5;

  if (candidate.source >= 0) {
    const shortfall = Math.max(0, 5 - state.myU[candidate.source]);
    const give = Math.min(slots, shortfall);
    if (give > 0) {
      counts[candidate.source] = give;
      slots -= give;
    }
  }

  for (let slot = 0; slot < slots; slot++) {
    if (Date.now() > deadline) break;
    const baseline = evaluate(counts, candidate.source).score;
    let bestPlanet = -1;
    let bestGain = 1e-9;
    for (let p = 0; p < planetCount; p++) {
      if (state.canAssign[p] !== 1) continue;
      counts[p]++;
      const gain = evaluate(counts, candidate.source).score - baseline;
      counts[p]--;
      if (gain > bestGain) {
        bestGain = gain;
        bestPlanet = p;
      }
    }
    if (bestPlanet < 0) break;
    counts[bestPlanet]++;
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

function fallbackOutput(state) {
  return {
    assignments: countsToAssignments(new Uint8Array(planetCount), state),
    spread: 'NONE',
    score: -1e9,
    control: computeControl(state.myU, state.oppU, prevControl)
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

  let spread = 'NONE';
  const src = action ? action.spread : -1;
  if (validId(src)) {
    let effective = state.myU[src];
    for (let i = 0; i < 5; i++) if (assignments[i] === src) effective++;
    if (effective >= 5 && adj[src].length > 0) spread = String(src);
  }
  return { assignments, spread, score: action ? action.score : -1e9, control: action ? action.control : null };
}

function planMove(state, control, opponentCanAssign, deadline) {
  let best = fallbackOutput(state);
  const candidates = buildSpreadCandidates(state);

  for (let c = 0; c < candidates.length; c++) {
    if (Date.now() > deadline) break;
    const candidate = candidates[c];
    const evaluate = makeEvaluator(state, control, opponentCanAssign, deadline);
    const counts = chooseAssignments(state, candidate, evaluate, deadline);
    const verdict = evaluate(counts, candidate.source);
    {
      const used = [];
      for (let p = 0; p < planetCount; p++) if (counts[p]) used.push(p + ':' + counts[p]);
      const ones = [];
      for (let p = 0; p < planetCount; p++) if (verdict.result.control[p] === 1) ones.push(p);
      console.error('[CAND] src=' + candidate.source + ' score=' + Math.round(verdict.score) +
        ' counts=' + used.join('|') + ' ctrl=' + ones.join(','));
    }
    if (verdict.score > best.score) {
      best = {
        assignments: countsToAssignments(counts, state),
        spread: verdict.result && candidate.source >= 0 &&
          state.myU[candidate.source] + counts[candidate.source] >= 5
          && adj[candidate.source].length > 0 ? String(candidate.source) : 'NONE',
        score: verdict.score,
        control: verdict.result.control
      };
    }
  }
  return best;
}

function main() {
  const startTime = Date.now();
  const deadline = startTime + (turn === 0 ? CFG.firstTurnBudgetMs : CFG.turnBudgetMs);

  if (!initialized) {
    const firstLine = readLineSafe();
    if (firstLine === '') return false; // end of input (local harness only)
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
  const opponentCanAssign = computeOpponentCanAssign(state, control);

  if (true) {
    let mine = 0;
    let theirs = 0;
    for (let d = 0; d < planetCount; d++) {
      if (control[d] === 1) mine++;
      else if (control[d] === -1) theirs++;
    }
    if (turn === 0) {
      console.error('[INIT] n=' + planetCount);
      for (let d = 0; d < planetCount; d++) console.error('[ADJ] ' + d + ' ' + adj[d].join(','));
    }
    console.error('[STATE] turn=' + turn + ' n=' + planetCount + ' mine=' + mine + ' opp=' + theirs +
      ' prev=' + prevControl.join(','));

    for (let d = 0; d < planetCount; d++) {
      console.error('[P] ' + d + ' myU=' + state.myU[d] + ' myTol=' + state.myTol[d] +
        ' oppU=' + state.oppU[d] + ' oppTol=' + state.oppTol[d] +
        ' can=' + state.canAssign[d] + ' ctrl=' + control[d]);
    }
  }

  let action;
  try {
    action = planMove(state, control, opponentCanAssign, deadline);
  } catch (err) {
    action = fallbackOutput(state);
    parseError = 'plan';
  }
  action = validateAction(action, state);

  console.error('[RESULTCTRL] ' + (action.control ? action.control.join(',') : 'null') +
    ' score=' + Math.round(action.score) + ' spread=' + action.spread);
  if (action.control && action.control.length === planetCount) prevControl = action.control;

  for (let i = 0; i < 5; i++) console.log(String(action.assignments[i]));
  console.log(String(action.spread));

  const elapsed = Date.now() - startTime;
  console.error('[BOT ' + BOT_VERSION + '] turn=' + turn + ' ms=' + elapsed +
    ' score=' + Math.round(action.score) + ' spread=' + action.spread +
    ' targets=' + action.assignments.join(',') + (parseError ? ' error=' + parseError : ''));
  turn++;
  return true;
}

try {
  // CodinGame calls a single process over many turns; process stdin sequentially.
  while (main()) {
    // next turn
  }
} catch (err) {
  console.error('[BOT fatal] ' + (err && err.stack ? err.stack : String(err)));
}
