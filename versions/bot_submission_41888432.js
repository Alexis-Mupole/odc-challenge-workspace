// ===== Param├¿tres (r├⌐gl├⌐s par simulation locale) =====
const CAP = 6;          // marge de s├⌐curit├⌐ max prise en compte
const W_THREAT = 6;     // poids de la marge sur une plan├¿te que l'adversaire peut atteindre
const W_NEIGH = 3;      // bonus de coh├⌐sion (contre l'├⌐rosion)
const TOL_COST = 45;    // co├╗t d'utiliser 1 point de tol├⌐rance
const SPREAD_MIN = 50;  // gain minimal pour propager
const ALPHA = 0.5;      // poids de la pr├⌐diction adverse (0 = ignorer, 1 = y croire totalement)
const PREDICT = 1;      // 1 = pr├⌐dire le coup adverse
const LOCAL = 1;        // 1 = am├⌐lioration locale apr├¿s le glouton
const TIME_LIMIT = 30;  // ms : on arr├¬te l'am├⌐lioration locale au-del├á (limite CodinGame = 50 ms)

const [N, E] = readline().split(' ').map(Number);
const adj = Array.from({ length: N }, () => []);
for (let i = 0; i < E; i++) {
    const [a, b] = readline().split(' ').map(Number);
    adj[a].push(b);
    adj[b].push(a);
}

const owner = new Array(N).fill(0); // 1 = moi, -1 = adversaire, 0 = personne
let turn = 0;
let t0 = 0;
const own = (m, o, prev) => (m > o ? 1 : o > m ? -1 : prev);
const o = new Array(N);

// ├ëvalue la position du point de vue de A (contre B). side = 1 pour moi, -1 pour l'adversaire.
function evaluate(A, B, side, reachB) {
    for (let i = 0; i < N; i++) o[i] = own(A[i], B[i], owner[i] * side);
    let s = 0;
    for (let i = 0; i < N; i++) {
        let m = 0, t = 0;
        for (const j of adj[i]) { if (o[j] === 1) m++; else if (o[j] === -1) t++; }
        let a = A[i], b = B[i];
        if (t > m && a > 0) a--;
        if (m > t && b > 0) b--;
        const oo = own(a, b, o[i]);
        s += oo * 100;
        if (oo === 1) s += reachB[i] ? Math.min(a - b, CAP) * W_THREAT : Math.min(a - b, 2);
        else if (oo === -1) s -= Math.min(b - a, 4) * 3;
        s += (m - t) * W_NEIGH;
    }
    return s;
}

// Choisit 5 placements pour A (glouton + am├⌐lioration locale). score(A) doit renvoyer une note.
function choose(A, canA, score, tolCost) {
    const cnt = new Array(N).fill(0), out = [];
    const cost = () => { let c = 0; for (let i = 0; i < N; i++) if (cnt[i] > 0) c += tolCost; return c; };
    for (let k = 0; k < 5; k++) {
        let best = -1, bs = -Infinity;
        for (let i = 0; i < N; i++) {
            if (!canA[i]) continue;
            A[i]++;
            const sc = score() - (cnt[i] > 0 ? 0 : tolCost);
            A[i]--;
            if (sc > bs) { bs = sc; best = i; }
        }
        if (best < 0) break;
        A[best]++; cnt[best]++; out.push(best);
    }
    if (LOCAL && out.length) {
        let cur = score() - cost(), improved = true, iter = 0;
        while (improved && iter++ < 3 && Date.now() - t0 < TIME_LIMIT) {
            improved = false;
            for (let k = 0; k < out.length; k++) {
                if (Date.now() - t0 > TIME_LIMIT) break;
                const from = out[k];
                A[from]--; cnt[from]--;
                let best = from, bs = cur;
                for (let i = 0; i < N; i++) {
                    if (!canA[i] || i === from) continue;
                    A[i]++; cnt[i]++;
                    const sc = score() - cost();
                    A[i]--; cnt[i]--;
                    if (sc > bs + 1e-9) { bs = sc; best = i; }
                }
                A[best]++; cnt[best]++; out[k] = best;
                if (best !== from) { cur = bs; improved = true; }
            }
        }
    }
    for (const x of out) A[x]--; // on remet A dans son ├⌐tat d'origine
    return out;
}

while (true) {
    turn++;
    const my = [], myTol = [], ot = [], otTol = [], can = [];
    for (let i = 0; i < N; i++) {
        const [a, b, c, d, e] = readline().split(' ').map(Number);
        if (i === 0) t0 = Date.now(); // le chrono d├⌐marre ├á la r├⌐ception du tour
        my.push(a); myTol.push(b); ot.push(c); otTol.push(d); can.push(e);
    }
    for (let i = 0; i < N; i++) owner[i] = own(my[i], ot[i], owner[i]);

    // Port├⌐es : o├╣ chacun peut poser ce tour-ci
    const oReach = new Array(N).fill(0), mReach = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
        if (otTol[i] > 0 && (ot[i] > 0 || adj[i].some(j => owner[j] === -1))) oReach[i] = 1;
        if (can[i]) mReach[i] = 1;
    }
    const tolCost = turn >= N ? 0 : TOL_COST;

    // 1) Pr├⌐dire les 5 placements adverses (avec ma propre heuristique, de son point de vue)
    const otPred = ot.slice();
    if (PREDICT) {
        const pred = choose(ot, oReach, () => evaluate(ot, my, -1, mReach), tolCost);
        for (const x of pred) otPred[x]++;
    }

    // 2) Mes placements : compromis entre ┬½ il ne bouge pas ┬╗ et ┬½ il joue la pr├⌐diction ┬╗
    const myScore = () => (1 - ALPHA) * evaluate(my, ot, 1, oReach) + ALPHA * evaluate(my, otPred, 1, oReach);
    const out = choose(my, can, myScore, tolCost);
    while (out.length < 5) out.push(out.length ? out[0] : 0); // toujours 5 lignes
    for (const x of out) my[x]++;

    // 3) Propagation si elle rapporte nettement (dans les deux sc├⌐narios)
    let spread = 'NONE', bestGain = SPREAD_MIN;
    const b1 = evaluate(my, ot, 1, oReach), b2 = evaluate(my, otPred, 1, oReach);
    for (let i = 0; i < N; i++) {
        if (my[i] < 5) continue;
        my[i] -= 5; for (const j of adj[i]) my[j]++;
        const g = Math.min(evaluate(my, ot, 1, oReach) - b1, evaluate(my, otPred, 1, oReach) - b2);
        my[i] += 5; for (const j of adj[i]) my[j]--;
        if (g > bestGain) { bestGain = g; spread = i; }
    }

    out.forEach(x => console.log(x));
    console.log(spread);
}

