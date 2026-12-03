const [N, E] = readline().split(' ').map(Number);
const adj = Array.from({ length: N }, () => []);
for (let i = 0; i < E; i++) {
    const [a, b] = readline().split(' ').map(Number);
    adj[a].push(b);
    adj[b].push(a);
}

let owner = new Array(N).fill(0); // 1 = moi, -1 = adversaire, 0 = personne
let turn = 0;

// En cas d'├⌐galit├⌐, le propri├⌐taire pr├⌐c├⌐dent garde la plan├¿te
function own(my, ot, prev) { return my > ot ? 1 : ot > my ? -1 : prev; }

// Note la position : contr├┤le apr├¿s la phase d'├⌐rosion + marge de s├⌐curit├⌐
function evaluate(my, ot, otTol) {
    const o = new Array(N);
    for (let i = 0; i < N; i++) o[i] = own(my[i], ot[i], owner[i]);

    let s = 0;
    for (let i = 0; i < N; i++) {
        let m = 0, t = 0;
        for (const j of adj[i]) { if (o[j] === 1) m++; else if (o[j] === -1) t++; }
        let mi = my[i], oi = ot[i];
        if (t > m && mi > 0) mi--;          // ├⌐rosion de mes unit├⌐s
        if (m > t && oi > 0) oi--;          // ├⌐rosion des siennes
        const oo = own(mi, oi, o[i]);
        s += oo * 100;
        const w = otTol[i] > 0 ? 3 : 1;     // plan├¿te attaquable ou non par l'adversaire
        if (oo === 1) s += Math.min(mi - oi, 4) * w;
        else if (oo === -1) s -= Math.min(oi - mi, 4) * 3;
    }
    return s;
}

while (true) {
    turn++;
    const my = [], ot = [], otTol = [], can = [];
    for (let i = 0; i < N; i++) {
        const [a, b, c, d, e] = readline().split(' ').map(Number);
        my.push(a); ot.push(c); otTol.push(d); can.push(e);
    }
    for (let i = 0; i < N; i++) owner[i] = own(my[i], ot[i], owner[i]);

    const turnsLeft = N - turn;
    const TOL_COST = turnsLeft <= 0 ? 0 : 10; // co├╗t d'utiliser 1 point de tol├⌐rance

    // 1) Placer les 5 unit├⌐s une par une (glouton)
    const used = new Set();
    const out = [];
    for (let k = 0; k < 5; k++) {
        let best = -1, bestScore = -Infinity;
        for (let i = 0; i < N; i++) {
            if (!can[i]) continue;
            my[i]++;
            const sc = evaluate(my, ot, otTol) - (used.has(i) ? 0 : TOL_COST);
            my[i]--;
            if (sc > bestScore) { bestScore = sc; best = i; }
        }
        if (best === -1) { out.push(0); continue; } // ignor├⌐ par l'arbitre
        my[best]++; used.add(best); out.push(best);
    }

    // 2) Propagation : seulement si elle rapporte nettement
    const base = evaluate(my, ot, otTol);
    let spread = 'NONE', bestGain = 50;
    for (let i = 0; i < N; i++) {
        if (my[i] < 5) continue;
        my[i] -= 5; for (const j of adj[i]) my[j]++;
        const g = evaluate(my, ot, otTol) - base;
        my[i] += 5; for (const j of adj[i]) my[j]--;
        if (g > bestGain) { bestGain = g; spread = i; }
    }

    out.forEach(x => console.log(x));
    console.log(spread);
}