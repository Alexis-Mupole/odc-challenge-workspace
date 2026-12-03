"""Decode a CodinGame test-game log produced by tests/bot_probe.js.

Prints opponent (agent 1) assignment patterns per turn together with the full
state our probe logged before the turn.
"""
import re
import sys
from collections import Counter

BOX = re.compile(r'[\u2500-\u257f]')


def clean(s):
    return BOX.sub('', s).strip()


def parse(path):
    lines = open(path, encoding='utf-8', errors='replace').read().splitlines()
    frames = {}
    cur = None
    section = None
    for raw in lines:
        line = raw.rstrip('\r\n')
        m = re.match(r'^frame (\d+)(?: agent (\d+))?$', line)
        if m:
            cur = int(m.group(1))
            frames[cur] = {'agent': int(m.group(2)) if m.group(2) else None,
                           'stderr': [], 'stdout': []}
            section = None
            continue
        if cur is None:
            continue
        if line.startswith('  stderr:'):
            section = 'stderr'
            frames[cur][section].append(clean(line[len('  stderr:'):]))
            continue
        if line.startswith('  stdout:'):
            section = 'stdout'
            frames[cur][section].append(clean(line[len('  stdout:'):]))
            continue
        if line.startswith('  error:') or line.startswith('  tooltip:'):
            section = None
            continue
        if section and line.startswith('      '):
            frames[cur][section].append(clean(line[6:]))
    return frames


def parse_state(frame):
    stderr = frame['stderr']
    t = None
    n = None
    planets = {}
    adj = {}
    for line in stderr:
        if line.startswith('[STATE]'):
            m = re.search(r't=(\d+) n=(\d+)', line)
            if m:
                t, n = int(m.group(1)), int(m.group(2))
        elif line.startswith('[P]'):
            f = line.split()
            if len(f) >= 7:
                p = int(f[1])
                planets[p] = tuple(int(x) for x in f[2:7])
        elif line.startswith('[ADJ]'):
            f = line.split()
            if len(f) >= 3:
                idx = int(f[1])
                rest = f[2]
                adj[idx] = [int(x) for x in rest.split(',') if x != '']
    return t, n, planets, adj


def parse_action(frame):
    ids = []
    for s in frame['stdout'][:6]:
        s = s.strip()
        if not s:
            continue
        try:
            ids.append(int(s))
        except ValueError:
            ids.append(s.upper())
    if len(ids) < 6:
        return None
    return ids[:5], ids[5]


def main(path):
    frames = parse(path)
    state = {}
    for k, f in frames.items():
        t, n, planets, adj = parse_state(f)
        if t is not None and planets:
            state[t] = (n, planets, adj)
    if not state:
        print('no state found')
        return
    n = state[min(state)][0]
    timings = []
    print('t | opp targets (count) spread | control me/opp/neu | opp units tol used | categories')
    totals = Counter()
    first = None
    for t in sorted(state):
        n, p, adj = state[t]
        me = sum(1 for x in p.values() if x[0] > x[2])
        opp = sum(1 for x in p.values() if x[2] > x[0])
        neu = n - me - opp
        # opponent frame for turn t
        of = frames.get(2 * t + 2)
        if of is None:
            continue
        act = parse_action(of)
        if act is None:
            continue
        ids, spread = act
        cnt = Counter(ids)
        # control from opponent's point of view
        control = [0] * n
        for i, (mu, mt, ou, ot, ca) in p.items():
            control[i] = -1 if ou > mu else (1 if mu > ou else 0)
        cats = []
        targets = []
        for pid, c in sorted(cnt.items(), key=lambda kv: (-kv[1], kv[0])):
            mu, mt, ou, ot, ca = p[pid]
            if control[pid] == -1:
                cat = 'OWN'
            elif ou > 0:
                cat = 'CONTEST'
            elif mu == 0:
                cat = 'EMPTY'
            else:
                cat = 'OURS'
            # is it reachable for opponent?
            reach = ot > 0 and (ou > 0 or any(control[j] == -1 for j in adj.get(pid, [])))
            cats.append(cat)
            targets.append('%d%s' % (pid, '*' if c > 1 else ''))
            totals[cat] += 1
        if first is None:
            first = (t, targets, spread)
        print('%2d | %-24s %-4s | %2d/%2d/%2d | %3d | %s' % (
            t, ' '.join(targets), spread, me, opp, neu,
            sum(x[2] for x in p.values()), '/'.join(cats)))
    print('category totals:', dict(totals))
    if first:
        print('first move:', first)


if __name__ == '__main__':
    main(sys.argv[1])
