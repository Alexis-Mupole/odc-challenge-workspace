"""Replay a probe log through the confirmed rules and compare with the next state."""
import sys
from collections import Counter

from analyze_probe import parse, parse_state, parse_action


def apply_turn(n, adj, state, me_ids, me_spread, opp_ids, opp_spread):
    """Return the next state after one turn, using the confirmed rule order."""
    mu = [state[i][0] for i in range(n)]
    mt = [state[i][1] for i in range(n)]
    ou = [state[i][2] for i in range(n)]
    ot = [state[i][3] for i in range(n)]
    can_me = [state[i][4] for i in range(n)]
    # opponent reachability is not given; recompute with neutral ties
    own = [0] * n
    for i in range(n):
        own[i] = 1 if mu[i] > ou[i] else (-1 if ou[i] > mu[i] else 0)
    can_op = [0] * n
    for i in range(n):
        reach = any(own[j] == -1 for j in adj.get(i, []))
        can_op[i] = 1 if ot[i] > 0 and (ou[i] > 0 or reach) else 0

    for ids, can, units, tol, who in (
        (me_ids, can_me, mu, mt, 'me'),
        (opp_ids, can_op, ou, ot, 'op'),
    ):
        touched = set()
        for p in ids:
            if isinstance(p, int) and 0 <= p < n and can[p] == 1:
                units[p] += 1
                touched.add(p)
        for p in touched:
            tol[p] = max(0, tol[p] - 1)

    own = [1 if mu[i] > ou[i] else (-1 if ou[i] > mu[i] else 0) for i in range(n)]

    for ids, spread, units, who in ((me_ids, me_spread, mu, 'me'), (opp_ids, opp_spread, ou, 'op')):
        if spread in (None, 'NONE'):
            continue
        if not isinstance(spread, int) or not (0 <= spread < n) or units[spread] < 5 or not adj.get(spread):
            continue
        units[spread] -= 5
        for j in adj[spread]:
            units[j] += 1

    own = [1 if mu[i] > ou[i] else (-1 if ou[i] > mu[i] else 0) for i in range(n)]
    my_loss = [0] * n
    op_loss = [0] * n
    for i in range(n):
        mine = sum(1 for j in adj.get(i, []) if own[j] == 1)
        theirs = sum(1 for j in adj.get(i, []) if own[j] == -1)
        if theirs > mine:
            my_loss[i] = 1
        elif mine > theirs:
            op_loss[i] = 1
    for i in range(n):
        mu[i] = max(0, mu[i] - my_loss[i])
        ou[i] = max(0, ou[i] - op_loss[i])

    own = [1 if mu[i] > ou[i] else (-1 if ou[i] > mu[i] else 0) for i in range(n)]
    can_me = [0] * n
    for i in range(n):
        reach = any(own[j] == 1 for j in adj.get(i, []))
        can_me[i] = 1 if mt[i] > 0 and (mu[i] > 0 or reach) else 0

    return [(mu[i], mt[i], ou[i], ot[i], can_me[i]) for i in range(n)]


def main(path):
    frames = parse(path)
    states = {}
    acts = {}
    for k, f in frames.items():
        t, n, p, adj = parse_state(f)
        if t is not None and p:
            states[t] = (n, p, adj)
        a = parse_action(f)
        if a is not None and f.get('agent') is not None:
            acts[k] = a
    if not states:
        print('no state')
        return
    n = states[min(states)][0]
    base_adj = states[min(states)][2]
    mismatches = 0
    for t in sorted(states):
        if t + 1 not in states:
            break
        n, p, _ = states[t]
        adj = base_adj
        me = acts.get(2 * t + 1)
        op = acts.get(2 * t + 2)
        if not me or not op:
            break
        pred = apply_turn(n, adj, [p[i] for i in range(n)], me[0], me[1], op[0], op[1])
        nxt = states[t + 1][1]
        diffs = []
        for i in range(n):
            if tuple(pred[i]) != tuple(nxt[i]):
                diffs.append((i, pred[i], nxt[i]))
        if diffs:
            mismatches += 1
            print('turn %d mismatch %d planets' % (t, len(diffs)))
            for d in diffs[:4]:
                print('  p%d pred=%s actual=%s' % d)
            if mismatches >= 3:
                break
    print('checked %d turns, mismatched turns=%d' % (max(0, len(states) - 1), mismatches))


if __name__ == '__main__':
    main(sys.argv[1])
