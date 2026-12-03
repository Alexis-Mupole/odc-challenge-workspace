/**
 * Auto-generated code below aims at helping you parse
 * the standard input according to the problem statement.
 **/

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

// game loop
while (true) {
    for (let i = 0; i < planetCount; i++) {
        var inputs = readline().split(' ');
        const myUnits = parseInt(inputs[0]);
        const myTolerance = parseInt(inputs[1]);
        const otherUnits = parseInt(inputs[2]);
        const otherTolerance = parseInt(inputs[3]);
        const canAssign = parseInt(inputs[4]);
    }

    // Write an action using console.log()
    // To debug: console.error('Debug messages...');

    console.log('0');
    console.log('0');
    console.log('0');
    console.log('0');
    console.log('0');
    console.log('NONE');
}
