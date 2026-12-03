'use strict';
// ===== moteur =====
let N = 0, NB = null, DEG = null, TURN = 0, TOTAL_TURNS = 0;
let W = { own: 100, terr: 30, unit: 4, threat: 0, erode: 0, predict: 1, stack: 1, split: 1, proj: 3, K: 8, M: 30, robust: 1, budget: 34 };

function initGame(n, edges) {
  N = n; TOTAL_TURNS = n; TURN = 0;
  NB = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) { if (a >= 0 && a < n && b >= 0 && b < n && a !== b) { NB[a].push(b); NB[b].push(a); } }
  DEG = NB.map(x => x.length);
}

// état : u0,t0 (moi) u1,t1 (adversaire) : Int16Array
function ownerOf(u0, u1, i) { return u0[i] > u1[i] ? 0 : (u1[i] > u0[i] ? 1 : -1); }

function canAssignP(u, t, uo, i, own) {
  if (t[i] <= 0) return false;
  if (u[i] > 0) return true;
  const nb = NB[i];
  for (let k = 0; k < nb.length; k++) if (own[nb[k]] === own.me) return true;
  return false;
}

// simulation d'un tour ; add0/add1 : nombre d'unités ajoutées par planète (déjà filtré valide)
function simulate(S, add0, sp0, add1, sp1) {
  const u0 = S.u0.slice(), u1 = S.u1.slice(), t0 = S.t0.slice(), t1 = S.t1.slice();
  for (let i = 0; i < N; i++) {
    if (add0[i] > 0) { u0[i] += add0[i]; t0[i]--; }
    if (add1 && add1[i] > 0) { u1[i] += add1[i]; t1[i]--; }
  }
  if (sp0 >= 0 && u0[sp0] >= 5) { u0[sp0] -= 5; const nb = NB[sp0]; for (let k = 0; k < nb.length; k++) u0[nb[k]]++; }
  if (sp1 >= 0 && u1[sp1] >= 5) { u1[sp1] -= 5; const nb = NB[sp1]; for (let k = 0; k < nb.length; k++) u1[nb[k]]++; }
  const own = new Int8Array(N);
  for (let i = 0; i < N; i++) own[i] = u0[i] > u1[i] ? 0 : (u1[i] > u0[i] ? 1 : -1);
  const l0 = new Uint8Array(N), l1 = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let c0 = 0, c1 = 0; const nb = NB[i];
    for (let k = 0; k < nb.length; k++) { const o = own[nb[k]]; if (o === 0) c0++; else if (o === 1) c1++; }
    if (c1 > c0 && u0[i] > 0) l0[i] = 1;
    if (c0 > c1 && u1[i] > 0) l1[i] = 1;
  }
  for (let i = 0; i < N; i++) { u0[i] -= l0[i]; u1[i] -= l1[i]; }
  return { u0, u1, t0, t1 };
}

// distance BFS multi-source depuis les planètes contrôlées par un joueur
function bfs(own, p, dist, queue) {
  let h = 0, tl = 0;
  for (let i = 0; i < N; i++) { if (own[i] === p) { dist[i] = 0; queue[tl++] = i; } else dist[i] = 999; }
  while (h < tl) { const x = queue[h++]; const nb = NB[x]; const d = dist[x] + 1; for (let k = 0; k < nb.length; k++) { const y = nb[k]; if (dist[y] > d) { dist[y] = d; queue[tl++] = y; } } }
}

const _d0 = new Int16Array(100), _d1 = new Int16Array(100), _q = new Int16Array(100);

const _pu0 = new Int16Array(100), _pu1 = new Int16Array(100), _po = new Int8Array(100);
function project(u0, u1, K) {
  for (let i = 0; i < N; i++) { _pu0[i] = u0[i]; _pu1[i] = u1[i]; }
  for (let s = 0; s < K; s++) {
    for (let i = 0; i < N; i++) _po[i] = _pu0[i] > _pu1[i] ? 0 : (_pu1[i] > _pu0[i] ? 1 : -1);
    for (let i = 0; i < N; i++) {
      let c0 = 0, c1 = 0; const nb = NB[i];
      for (let k = 0; k < nb.length; k++) { const x = _po[nb[k]]; if (x === 0) c0++; else if (x === 1) c1++; }
      if (c1 > c0 && _pu0[i] > 0) _pu0[i]--;
      if (c0 > c1 && _pu1[i] > 0) _pu1[i]--;
    }
  }
}
function evaluate(S, remaining) {
  let { u0, u1, t0, t1 } = S;
  if (W.proj && remaining > 0) { project(u0, u1, Math.min(W.proj, remaining)); u0 = _pu0; u1 = _pu1; }
  const own = _own;
  let score = 0, U0 = 0, U1 = 0;
  for (let i = 0; i < N; i++) { const o = u0[i] > u1[i] ? 0 : (u1[i] > u0[i] ? 1 : -1); own[i] = o; score += o === 0 ? W.own : (o === 1 ? -W.own : 0); U0 += u0[i]; U1 += u1[i]; }
  if (remaining <= 0) return score;
  score += W.unit * (U0 - U1);
  if (W.terr) {
    bfs(own, 0, _d0, _q); bfs(own, 1, _d1, _q);
    for (let i = 0; i < N; i++) if (own[i] === -1) { const a = _d0[i], b = _d1[i]; if (a < b) score += W.terr / a; else if (b < a) score -= W.terr / b; }
  }
  if (W.threat || W.erode) {
    for (let i = 0; i < N; i++) {
      const o = own[i]; if (o === -1) continue;
      let c0 = 0, c1 = 0; const nb = NB[i];
      for (let k = 0; k < nb.length; k++) { const x = own[nb[k]]; if (x === 0) c0++; else if (x === 1) c1++; }
      if (o === 0) {
        if (c1 > c0) score -= W.erode;
        const oppReach = t1[i] > 0 && (u1[i] > 0 || c1 > 0);
        if (oppReach && u0[i] - u1[i] <= 5) score -= W.threat * (6 - (u0[i] - u1[i])) / 6;
      } else {
        if (c0 > c1) score += W.erode;
        const myReach = t0[i] > 0 && (u0[i] > 0 || c0 > 0);
        if (myReach && u1[i] - u0[i] <= 5) score += W.threat * (6 - (u1[i] - u0[i])) / 6;
      }
    }
  }
  return score;
}

const _own = new Int8Array(100);

function readState(rows) {
  const u0 = new Int16Array(N), t0 = new Int16Array(N), u1 = new Int16Array(N), t1 = new Int16Array(N), ca = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const r = rows[i]; u0[i] = r[0]; t0[i] = r[1]; u1[i] = r[2]; t1[i] = r[3]; ca[i] = r[4]; }
  return { u0, t0, u1, t1, ca };
}

function caFor(S) {
  const ca = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (S.t0[i] <= 0) continue;
    if (S.u0[i] > 0) { ca[i] = 1; continue; }
    const nb = NB[i];
    for (let k = 0; k < nb.length; k++) { const j = nb[k]; if (S.u0[j] > S.u1[j]) { ca[i] = 1; break; } }
  }
  return ca;
}

// meilleure réponse gloutonne, du point de vue de S (u0 = celui qui planifie)
function greedyPlan(S, forcedSpread, deadline, oppAdd, oppSp, remaining) {
  const add = new Int16Array(N);
  const cands = [];
  for (let i = 0; i < N; i++) if (S.ca[i]) cands.push(i);
  if (forcedSpread >= 0) {
    const needed = Math.max(0, 5 - S.u0[forcedSpread]);
    if (needed > 0) { if (!S.ca[forcedSpread] || needed > 5) return null; add[forcedSpread] = needed; }
  }
  let used = 0; for (let i = 0; i < N; i++) used += add[i];
  let bestVal = -1e18;
  for (let k = used; k < 5; k++) {
    let bi = -1, bv = -1e18;
    for (let c = 0; c < cands.length; c++) {
      const i = cands[c];
      add[i]++;
      const v = evaluate(simulate(S, add, forcedSpread, oppAdd, oppSp), remaining);
      add[i]--;
      if (v > bv) { bv = v; bi = i; }
    }
    if (bi < 0) break;
    add[bi]++; bestVal = bv;
    if (Date.now() > deadline) break;
  }
  if (bestVal === -1e18) bestVal = evaluate(simulate(S, add, forcedSpread, oppAdd, oppSp), remaining);
  return { add, spread: forcedSpread, val: bestVal };
}

function spreadCands(S, limit) {
  const sp = [];
  for (let i = 0; i < N; i++) {
    const need = Math.max(0, 5 - S.u0[i]);
    if (DEG[i] >= 3 && (need === 0 || (S.ca[i] && need <= 5))) sp.push(i);
  }
  sp.sort((a, b) => (DEG[b] - DEG[a]) || (S.u0[b] - S.u0[a]));
  return [-1].concat(sp.slice(0, limit));
}

function planKey(p) { let k = ''; for (let i = 0; i < N; i++) if (p.add[i]) k += i + ':' + p.add[i] + ','; return k + '/' + p.spread; }

// génère des plans candidats triés, évalués contre (oppAdd, oppSp)
function genPlans(S, deadline, oppAdd, oppSp, remaining, limit, keep) {
  const out = []; const seen = new Set();
  const push = (p) => { const k = planKey(p); if (seen.has(k)) return; seen.add(k); out.push(p); };
  const sps = spreadCands(S, limit);
  if (W.stack) {
    const add = new Int16Array(N);
    for (let i = 0; i < N; i++) {
      if (!S.ca[i]) continue;
      add[i] = 5;
      for (const sp of [-1, i].concat(sps.slice(1, 8))) {
        const v = evaluate(simulate(S, add, sp, oppAdd, oppSp), remaining);
        push({ add: add.slice(), spread: sp, val: v });
      }
      add[i] = 0;
      if (Date.now() > deadline) break;
    }
    // 3 + 2
    if (W.split) {
      const top = out.slice().sort((x, y) => y.val - x.val).slice(0, 8).map(p => { for (let i = 0; i < N; i++) if (p.add[i]) return i; return -1; });
      const uniq = [...new Set(top)].filter(i => i >= 0);
      for (const i of uniq) for (const j of uniq) if (i !== j) {
        add[i] = 3; add[j] = 2;
        for (const sp of sps.slice(0, 4)) push({ add: add.slice(), spread: sp, val: evaluate(simulate(S, add, sp, oppAdd, oppSp), remaining) });
        add[i] = 0; add[j] = 0;
      }
    }
  }
  for (const sp of sps) {
    if (out.length && Date.now() > deadline) break;
    const plan = greedyPlan(S, sp, deadline, oppAdd, oppSp, remaining);
    if (plan) push(plan);
  }
  out.sort((x, y) => y.val - x.val);
  return out.slice(0, keep);
}

function playTurn(rows) {
  const t0ms = Date.now();
  TURN++;
  const budget = TURN === 1 ? 400 : W.budget;
  const S = readState(rows);
  const remaining = TOTAL_TURNS - TURN;
  const O = { u0: S.u1, t0: S.t1, u1: S.u0, t1: S.t0, ca: null };
  O.ca = caFor(O);
  // 1. réponses adverses plausibles (contre moi passif)
  const opp = genPlans(O, t0ms + budget * 0.25, null, -1, remaining, 6, W.K);
  const o0 = opp.length ? opp[0] : null;
  // 2. mes candidats contre la réponse la plus probable
  const mine = genPlans(S, t0ms + budget * 0.65, o0 ? o0.add : null, o0 ? o0.spread : -1, remaining, 40, W.M);
  // 3. choix robuste
  let best = mine[0], bestScore = -1e18;
  if (opp.length > 1 && W.robust > 0) {
    for (const m of mine) {
      let mn = 1e18, sum = 0;
      for (const o of opp) {
        const v = evaluate(simulate(S, m.add, m.spread, o.add, o.spread), remaining);
        if (v < mn) mn = v; sum += v;
      }
      const sc = W.robust * mn + (1 - W.robust) * sum / opp.length;
      if (sc > bestScore) { bestScore = sc; best = m; }
      if (Date.now() > t0ms + budget) break;
    }
  }
  const ids = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < best.add[i]; k++) ids.push(i);
  let fallback = 0; for (let i = 0; i < N; i++) if (S.ca[i]) { fallback = i; break; }
  while (ids.length < 5) ids.push(ids.length ? ids[0] : fallback);
  return { ids: ids.slice(0, 5), spread: best.spread };
}
//__IO__
(function main() {
  const first = readline().trim().split(' ').map(Number);
  const n = first[0], m = first[1];
  const edges = [];
  for (let i = 0; i < m; i++) edges.push(readline().trim().split(' ').map(Number));
  initGame(n, edges);
  console.error('G ' + n + ' ' + edges.map(e => e[0] + '-' + e[1]).join(' '));
  while (true) {
    const rows = [];
    for (let i = 0; i < n; i++) rows.push(readline().trim().split(' ').map(Number));
    console.error('S ' + rows.map(r => r.join(',')).join(' '));
    const r = playTurn(rows);
    console.log(r.ids.join('\n') + '\n' + (r.spread >= 0 ? r.spread : 'NONE'));
  }
})();