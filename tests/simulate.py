"""Local referee for the EIS Fixathon game (development only, never submitted).

Runs bot.js as a fresh Node process per turn (feeding init + full history) and
compares it against simple inline opponents under identical seeds.

Usage: python tests/simulate.py [bot_file] [seeds] [opponent]
"""

import csv
import os
import random
import re
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE = r"C:\Program Files\nodejs\node.exe"
HARNESS = (
    "const fs=require('fs');const L=fs.readFileSync(0,'utf8').split(/\\r?\\n/);"
    "let i=0;global.readline=()=>(i<L.length?L[i++]:'');require(process.argv[1]);"
)


def make_graph(rng, n, m):
    edges = set()
    order = list(range(n))
    rng.shuffle(order)
    for k in range(1, n):
        a, b = order[k], order[rng.randrange(k)]
        edges.add((min(a, b), max(a, b)))
    attempts = 0
    while len(edges) < m and attempts < 5000:
        attempts += 1
        a, b = rng.randrange(n), rng.randrange(n)
        if a != b:
            edges.add((min(a, b), max(a, b)))
    adj = [[] for _ in range(n)]
    for a, b in edges:
        adj[a].append(b)
        adj[b].append(a)
    return adj


def farthest_pair(adj, rng):
    n = len(adj)
    def bfs(src):
        dist = [-1] * n
        dist[src] = 0
        q = [src]
        for cur in q:
            for nxt in adj[cur]:
                if dist[nxt] < 0:
                    dist[nxt] = dist[cur] + 1
                    q.append(nxt)
        return dist
    start = rng.randrange(n)
    dist = bfs(start)
    far = max(range(n), key=lambda i: (dist[i], -i))
    d2 = bfs(far)
    other = max(range(n), key=lambda i: (d2[i], -i))
    return far, other


class Game:
    def __init__(self, adj, start_me, start_opp):
        self.adj = adj
        self.n = len(adj)
        self.my = [0] * self.n
        self.opp = [0] * self.n
        self.mtol = [5] * self.n
        self.otol = [5] * self.n
        self.my[start_me] = 5
        self.opp[start_opp] = 5
        self.mtol[start_me] = 4
        self.otol[start_opp] = 4
        self.control = [0] * self.n  # 1 me, -1 opp, 0 neutral
        self.update_control()

    def update_control(self):
        # Verified against the engine: control is strict majority only, ties
        # are neutral (the previous owner does not keep the planet).
        for i in range(self.n):
            if self.my[i] > self.opp[i]:
                self.control[i] = 1
            elif self.opp[i] > self.my[i]:
                self.control[i] = -1
            else:
                self.control[i] = 0

    def can_assign(self, who):
        units = self.my if who == 'me' else self.opp
        tol = self.mtol if who == 'me' else self.otol
        own = 1 if who == 'me' else -1
        out = []
        for i in range(self.n):
            ok = tol[i] > 0 and (units[i] > 0 or any(self.control[j] == own for j in self.adj[i]))
            out.append(1 if ok else 0)
        return out

    def turn_input(self):
        lines = []
        for i in range(self.n):
            lines.append('%d %d %d %d %d' % (
                self.my[i], self.mtol[i], self.opp[i], self.otol[i],
                self.can_assign('me')[i]))
        return lines

    def init_input(self):
        edges = []
        for a in range(self.n):
            for b in self.adj[a]:
                if a < b:
                    edges.append('%d %d' % (a, b))
        return ['%d %d' % (self.n, len(edges))] + edges

    def apply(self, me_action, opp_action):
        invalid = 0
        me_ids, me_spread = me_action
        opp_ids, opp_spread = opp_action
        inv_me, inv_opp = 0, 0
        if len(me_ids) != 5:
            invalid += 1
            inv_me += 1
        if len(opp_ids) != 5:
            invalid += 1
            inv_opp += 1
        me_can, opp_can = self.can_assign('me'), self.can_assign('opp')

        touched_me, touched_opp = set(), set()
        for ids, can, units, touched, who in (
            (me_ids, me_can, self.my, touched_me, 'me'),
            (opp_ids, opp_can, self.opp, touched_opp, 'opp'),
        ):
            for pid in ids[:5]:
                if isinstance(pid, int) and 0 <= pid < self.n and can[pid] == 1:
                    units[pid] += 1
                    touched.add(pid)
                else:
                    invalid += 1
                    if who == 'me':
                        inv_me += 1
                    else:
                        inv_opp += 1
        for i in touched_me:
            self.mtol[i] = max(0, self.mtol[i] - 1)
        for i in touched_opp:
            self.otol[i] = max(0, self.otol[i] - 1)
        self.update_control()

        for spread, units, who in ((me_spread, self.my, 'me'), (opp_spread, self.opp, 'opp')):
            if spread is None or spread == 'NONE':
                continue
            if not isinstance(spread, int) or not (0 <= spread < self.n) or units[spread] < 5 or not self.adj[spread]:
                invalid += 1
                if who == 'me':
                    inv_me += 1
                else:
                    inv_opp += 1
                continue
            units[spread] -= 5
            for j in self.adj[spread]:
                units[j] += 1
        self.update_control()

        my_loss, opp_loss = [0] * self.n, [0] * self.n
        for i in range(self.n):
            mine = sum(1 for j in self.adj[i] if self.control[j] == 1)
            theirs = sum(1 for j in self.adj[i] if self.control[j] == -1)
            if theirs > mine:
                my_loss[i] = 1
            elif mine > theirs:
                opp_loss[i] = 1
        for i in range(self.n):
            self.my[i] = max(0, self.my[i] - my_loss[i])
            self.opp[i] = max(0, self.opp[i] - opp_loss[i])
        self.update_control()
        return invalid, inv_me, inv_opp


def parse_bot_output(lines, n):
    if len(lines) < 6:
        return None
    ids = []
    for s in lines[:5]:
        try:
            ids.append(int(s.strip()))
        except ValueError:
            ids.append(-1)
    spread_raw = lines[5].strip().upper()
    if spread_raw == 'NONE':
        spread = None
    else:
        try:
            spread = int(spread_raw)
        except ValueError:
            spread = -1
    return ids, spread


def run_bot(bot_path, game, history):
    lines = game.init_input() + [line for state in history for line in state] + game.turn_input()
    started = time.time()
    try:
        proc = subprocess.run(
            [NODE, '-e', HARNESS, bot_path],
            input='\n'.join(lines) + '\n', text=True,
            capture_output=True, timeout=20,
        )
    except subprocess.TimeoutExpired:
        return None, 20000, 'TIMEOUT', ''
    out = [l for l in proc.stdout.splitlines() if l.strip() != '']
    err = proc.stderr
    if proc.returncode != 0 or len(out) < 6:
        return None, (time.time() - started) * 1000, 'CRASH', err[-500:]
    last = out[-6:]
    action = parse_bot_output(last, game.n)
    ms = re.findall(r'ms=(\d+)', err)
    internal_ms = int(ms[-1]) if ms else -1
    return action, internal_ms, 'OK', err


def random_opponent(game, rng):
    can = game.can_assign('opp')
    targets = [i for i in range(game.n) if can[i] == 1]
    if not targets:
        targets = [0]
    ids = [rng.choice(targets) for _ in range(5)]
    spread = None
    sources = [i for i in range(game.n) if game.opp[i] >= 5 and game.adj[i]]
    if sources and rng.random() < 0.5:
        spread = rng.choice(sources)
    return ids, spread


def greedy_opponent(game, rng):
    can = game.can_assign('opp')
    bonus = {}
    for i in range(game.n):
        if can[i] != 1:
            continue
        v = 0
        if game.opp[i] + 1 > game.my[i]:
            v += 20
        if game.opp[i] + 1 == game.my[i]:
            v += 5
        v += len(game.adj[i]) * 0.5
        if game.my[i] > game.opp[i]:
            v += 3
        bonus[i] = v
    ranked = sorted(bonus, key=lambda i: (-bonus[i], i))
    ids = []
    for k in range(5):
        ids.append(ranked[k % len(ranked)] if ranked else 0)
    spread = None
    best, best_v = None, 0
    for i in range(game.n):
        if game.opp[i] >= 5 and game.adj[i]:
            v = len(game.adj[i]) + (1 if game.control[i] == -1 else 0)
            if v > best_v:
                best, best_v = i, v
    if best is not None and best_v >= 6:
        spread = best
    return ids, spread


def play_match(bot_path, seed, opponent='random', n=None, verbose=False):
    rng = random.Random(seed)
    if n is None:
        n = rng.randrange(16, 91)
    m = min(rng.randrange(10, 201), n * (n - 1) // 2)
    adj = make_graph(rng, n, m)
    start_me, start_opp = farthest_pair(adj, rng)
    game = Game(adj, start_me, start_opp)
    history = []
    invalid_total = 0
    invalid_me = 0
    invalid_opp = 0
    ms_list = []
    status = 'RUNNING'
    opponent_fn = random_opponent if opponent == 'random' else greedy_opponent

    for t in range(n):
        action, ms, state, err = run_bot(bot_path, game, history)
        if state != 'OK':
            status = state
            break
        ms_list.append(ms)
        opp_action = opponent_fn(game, rng)
        bad, bad_me, bad_opp = game.apply(action, opp_action)
        invalid_total += bad
        invalid_me += bad_me
        invalid_opp += bad_opp
        history.append(game.turn_input())
        mine = sum(1 for c in game.control if c == 1)
        theirs = sum(1 for c in game.control if c == -1)
        if verbose:
            print('  t=%2d ctrl=%2d/%2d myu=%3d oppu=%3d botms=%2d spread=%s' %
                  (t, mine, theirs, sum(game.my), sum(game.opp), ms, action[1]))
        if mine == n:
            status = 'WIN'
            break
        if theirs == n or sum(game.my) == 0:
            status = 'LOSE'
            break
    if status == 'RUNNING':
        mine = sum(1 for c in game.control if c == 1)
        theirs = sum(1 for c in game.control if c == -1)
        status = 'WIN' if mine > theirs else ('LOSE' if mine < theirs else 'DRAW')

    mine = sum(1 for c in game.control if c == 1)
    theirs = sum(1 for c in game.control if c == -1)
    return {
        'seed': seed, 'opponent': opponent, 'n': n, 'result': status,
        'control': '%d/%d' % (mine, theirs), 'turns': t + 1,
        'avg_ms': round(sum(ms_list) / len(ms_list), 2) if ms_list else -1,
        'max_ms': max(ms_list) if ms_list else -1,
        'invalid': invalid_total,
        'invalid_me': invalid_me,
        'invalid_opp': invalid_opp,
    }


def main():
    bot_path = os.path.join(ROOT, sys.argv[1] if len(sys.argv) > 1 else 'bot.js')
    seeds = int(sys.argv[2]) if len(sys.argv) > 2 else 10
    opponent = sys.argv[3] if len(sys.argv) > 3 else 'random'
    results = []
    for seed in range(1, seeds + 1):
        row = play_match(bot_path, seed, opponent)
        results.append(row)
        print('%s seed=%2d n=%2d %-7s ctrl=%s turns=%2d avg=%5.1fms max=%4dms invalid=%d(me=%d opp=%d)' %
              (bot_path.split(os.sep)[-1], seed, row['n'], row['result'], row['control'],
               row['turns'], row['avg_ms'], row['max_ms'], row['invalid'],
               row['invalid_me'], row['invalid_opp']))
    wins = sum(1 for r in results if r['result'] == 'WIN')
    losses = sum(1 for r in results if r['result'] == 'LOSE')
    draws = sum(1 for r in results if r['result'] == 'DRAW')
    print('SUMMARY wins=%d losses=%d draws=%d invalid_me=%d invalid_opp=%d max_ms=%d' %
          (wins, losses, draws, sum(r['invalid_me'] for r in results),
           sum(r['invalid_opp'] for r in results),
           max(r['max_ms'] for r in results)))
    return results


if __name__ == '__main__':
    main()
