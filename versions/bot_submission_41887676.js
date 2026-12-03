function readInts() {
    const line = readline();
    if (line === undefined || line === null) return null;
    return line.trim().split(' ').map(x => parseInt(x, 10))

}

const first = readInts();
const planetCount = first[0];
const edgeCount = first[1];

const neighbors = [];
for (let i = 0; i < planetCount; i++) neighbors.push([]);

for (let i = 0; i < edgeCount; i++) {
    const e = readInts();
    const a = e[0];
    const b = e[1];
    if (a >= 0 && a < planetCount && b >= 0 && b < planetCount) {
        neighbors[a].push(b);
        neighbors[b].push(a);
    }
}

function choosePlanets(planets) {
    const added = new Array(planetCount).fill(0);
    const plan = [];

    for (let k = 0; k < 5; k++) {
        const unitsLeft = 5 - k;
        let best = -1;
        let bestScore = -Infinity;

        for (let i = 0; i < planetCount; i++) {
            const p = planets[i];
            if (p.canAssign !== 1) continue;

            const my = p.myUnits + added[i];
            const other = p.otherUnits;

            let myNb = 0, otherNb = 0;
            for (const n of neighbors[i]) {
                if (planets[n].myUnits > planets[n].otherUnits) myNb++;
                else if (planets[n].otherUnits > planets[n].myUnits) otherNb++;
            }
            const erodes = otherNb > myNb ? 1 : 0;

            let score;
            if (my <= other) {
                const need = other - my + 1 + erodes;
                if (need <= unitsLeft) score = 100 - need * 10;
                else score = 10 - need;
            } else {
                const margin = my - other - erodes;
                score = (other > 0 && margin <= 1) ? 40 : 0;
            }

            score += neighbors[i].length;
            if (added[i] > 0) score += 5;
            if (added[i] === 0 && p.myTolerance === 1) score -= 5;

            if (score > bestScore) {
                bestScore = score;
                best = i;
            }
        }

        if (best === -1) best = 0;
        plan.push(best);
        added[best]++;
    }
    return plan;
}

while (true) {
    const planets = [];                                  
    for (let i = 0; i < planetCount; i++) {
        var inputs = readline().split(' ');
        const myUnits = parseInt(inputs[0]);
        const myTolerance = parseInt(inputs[1]);
        const otherUnits = parseInt(inputs[2]);
        const otherTolerance = parseInt(inputs[3]);
        const canAssign = parseInt(inputs[4]);
        planets.push({ myUnits, myTolerance, otherUnits, otherTolerance, canAssign }); 
    }

    const plan = choosePlanets(planets);                 

    console.error('plan=' + plan.join(','));             

    console.log(plan[0]);
    console.log(plan[1]);
    console.log(plan[2]);
    console.log(plan[3]);
    console.log(plan[4]);
    console.log('NONE');
}
