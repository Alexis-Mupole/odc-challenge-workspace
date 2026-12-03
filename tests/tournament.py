"""In-process strategy tournament on the verified game engine.

Usage: python tests/tournament.py [games] [policyA] [policyB] [seed0]
"""
import os
import random
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from simulate import Game, farthest_pair, make_graph


def control(game):
    return game.control


def erodes(game, ctrl, i, side):
    mine = theirs = 0
    for j in game.adj[i]:
        if ctrl[j] == side:
            mine += 1
        elif ctrl[j] == -side:
            theirs += 1
    return 1 if theirs > mine else 0


def v009(game, side='me'):
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(game.n)]
    can = game.can_assign(side)
    added = [0] * game.n
    for k in range(5):
        left = 5 - k
        best = -1
        bs = -1e18
        for i in range(game.n):
            if not can[i]:
                continue
            my = units[i] + added[i]
            op = other[i]
            er = erodes(game, ctrl, i, 1 if side == 'me' else -1)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= left else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i])
            if added[i] > 0:
                sc += 5
            if added[i] == 0 and (game.mtol if side == 'me' else game.otol)[i] == 1:
                sc -= 5
            if sc > bs:
                bs, best = sc, i
        if best < 0:
            best = 0
        added[best] += 1
    ids = []
    for i in range(game.n):
        for _ in range(added[i]):
            if len(ids) < 5:
                ids.append(i)
    while len(ids) < 5:
        ids.append(ids[0] if ids else 0)
    return ids, None


def allin(game, side='me'):
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(game.n)]
    can = game.can_assign(side)
    s = 1 if side == 'me' else -1
    best, bs = -1, -1e18
    for i in range(game.n):
        if not can[i]:
            continue
        my = units[i] + 5
        op = other[i]
        er = erodes(game, ctrl, i, s)
        if my > op + er:
            gain = 100 + (5 - min(5, my - op)) * 2
        else:
            need = op + er - my + 1
            gain = 60 - need * 8
        gain += len(game.adj[i]) * 3
        if ctrl[i] == -s:
            gain += 20
        if gain > bs:
            bs, best = gain, i
    if best < 0:
        best = 0
    spread = best_spread(game, side, [best] * 5)
    return [best] * 5, spread


def best_spread(game, side, ids):
    units = (game.my if side == 'me' else game.opp)[:]
    add = Counter(ids)
    for i in add:
        units[i] += add[i]
    other = game.opp if side == 'me' else game.my
    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(game.n)]
    base = sum(ctrl)
    best, bg = None, 1  # need at least +1 control change
    for i in range(game.n):
        if units[i] < 5 or not game.adj[i]:
            continue
        units[i] -= 5
        for j in game.adj[i]:
            units[j] += 1
        c2 = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(game.n)]
        g = sum(c2) - base
        units[i] += 5
        for j in game.adj[i]:
            units[j] -= 1
        if g > bg or (g == bg and best is None):
            bg, best = g, i
    return best


def greedy5(game, side='me'):
    """Pick five distinct targets one at a time with no repeat bonus."""
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(game.n)]
    can = game.can_assign(side)
    s = 1 if side == 'me' else -1
    ids = []
    add = [0] * game.n
    for k in range(5):
        best, bs = -1, -1e18
        for i in range(game.n):
            if not can[i]:
                continue
            my = units[i] + add[i]
            op = other[i]
            er = erodes(game, ctrl, i, s)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 - k else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 2
            if add[i]:
                sc += 5
            if sc > bs:
                bs, best = sc, i
        if best < 0:
            best = 0
        add[best] += 1
        # five distinct unless forced
        if not ids or ids[-1] != best:
            ids.append(best)
    while len(ids) < 5:
        ids.append(ids[0] if ids else 0)
    spread = best_spread(game, side, ids)
    return ids[:5], spread


def bfs_dist(adj, src):
    n = len(adj)
    d = [-1] * n
    d[src] = 0
    q = [src]
    for u in q:
        for v in adj[u]:
            if d[v] < 0:
                d[v] = d[u] + 1
                q.append(v)
    return d


def rush(game, side='me'):
    """Drive at the opponent's starting region: all five units on the frontier
    planet closest to the enemy start, then spread when the spearhead is strong."""
    opp_start = getattr(game, 'oppStart', game.n - 1)
    dist = bfs_dist(game.adj, opp_start)
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    can = game.can_assign(side)
    best, bs = -1, -1e18
    for i in range(game.n):
        if not can[i]:
            continue
        # closest to the enemy, then high degree, then weak target
        sc = -dist[i] * 100 + len(game.adj[i]) * 3
        if units[i] <= other[i]:
            sc += 20
        if sc > bs:
            bs, best = sc, i
    if best < 0:
        best = 0
    ids = [best] * 5
    spread = best_spread(game, side, ids)
    return ids, spread


def v009spread(game, side='me'):
    ids, _ = v009(game, side)
    spread = best_spread(game, side, ids)
    return ids, spread


def v011(game, side='me'):
    """Exact v011 logic from bot.js ported to Python for in-process tournament."""
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    myTol = game.mtol if side == 'me' else game.otol
    oppTol = game.otol if side == 'me' else game.mtol
    can = game.can_assign(side)
    s = 1 if side == 'me' else -1
    n = game.n

    def erode(ctrl, i):
        mine = theirs = 0
        for j in game.adj[i]:
            if ctrl[j] == s:
                mine += 1
            elif ctrl[j] == -s:
                theirs += 1
        return 1 if theirs > mine else 0

    def score_assign(units, other, added, myTol, ctrl, can):
        best, bs = -1, -1e18
        for i in range(n):
            if not can[i]:
                continue
            my = units[i] + added[i]
            op = other[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if added[i] > 0:
                sc += 5
            if added[i] == 0 and myTol[i] == 1:
                sc -= 5
            if sc > bs:
                bs, best = sc, i
        return best

    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(n)]
    myAdded = [0] * n
    for _ in range(5):
        b = score_assign(units, other, myAdded, myTol, ctrl, can)
        if b < 0:
            b = 0
        myAdded[b] += 1

    # Opponent assignments from current control (simultaneous)
    oppCan = [0] * n
    for i in range(n):
        if oppTol[i] > 0:
            oppOwn = ctrl[i] == -1
            oppNeigh = any(ctrl[j] == -1 for j in game.adj[i])
            if other[i] > 0 or oppOwn or oppNeigh:
                oppCan[i] = 1
    oppAdded = [0] * n
    for _ in range(5):
        b = score_assign(other, units, oppAdded, oppTol, ctrl, oppCan)
        if b < 0:
            b = 0
        oppAdded[b] += 1

    # Evaluate spread with predicted opponent spread
    myU = [units[i] + myAdded[i] for i in range(n)]
    oppU = [other[i] + oppAdded[i] for i in range(n)]

    def resolve(myU, oppU, mySpread, oppSpread):
        a = myU[:]
        b = oppU[:]
        if mySpread >= 0:
            a[mySpread] -= 5
            for j in game.adj[mySpread]:
                a[j] += 1
        if oppSpread >= 0:
            b[oppSpread] -= 5
            for j in game.adj[oppSpread]:
                b[j] += 1
        score = 0
        for i in range(n):
            mine = theirs = 0
            for j in game.adj[i]:
                if a[j] > b[j]:
                    mine += 1
                elif b[j] > a[j]:
                    theirs += 1
            x, y = a[i], b[i]
            if theirs > mine and x > 0:
                x -= 1
            if mine > theirs and y > 0:
                y -= 1
            if x > y:
                score += 1
            elif y > x:
                score -= 1
        return score

    # Predict opponent spread (greedy, minimizes our score)
    oppSpread = -1
    bestOpp = float('inf')
    for i in range(n):
        if oppU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, -1, i)
            if sc < bestOpp:
                bestOpp, oppSpread = sc, i

    base = resolve(myU, oppU, -1, oppSpread)
    bestSpread = -1
    bestScore = base + 1.0
    for i in range(n):
        if myU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, i, oppSpread)
            if sc > bestScore:
                bestScore, bestSpread = sc, i

    ids = []
    for i in range(n):
        for _ in range(myAdded[i]):
            if len(ids) < 5:
                ids.append(i)
    while len(ids) < 5:
        ids.append(ids[0] if ids else 0)
    return ids, bestSpread


def v012(game, side='me'):
    """v012 hybrid: pressure toward opponent + defense + adaptive spread."""
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    myTol = game.mtol if side == 'me' else game.otol
    oppTol = game.otol if side == 'me' else game.mtol
    can = game.can_assign(side)
    s = 1 if side == 'me' else -1
    n = game.n

    def erode(ctrl, i):
        mine = theirs = 0
        for j in game.adj[i]:
            if ctrl[j] == s:
                mine += 1
            elif ctrl[j] == -s:
                theirs += 1
        return 1 if theirs > mine else 0

    # Precompute distances
    myStart = getattr(game, 'myStart', 0)
    oppStart = getattr(game, 'oppStart', n - 1)
    def bfs(src):
        d = [-1] * n; d[src] = 0; q = [src]
        for u in q:
            for v in game.adj[u]:
                if d[v] < 0:
                    d[v] = d[u] + 1; q.append(v)
        return d
    distToOpp = bfs(oppStart)
    distToMe = bfs(myStart)
    maxDOpp = max(d for d in distToOpp if d >= 0)
    maxDMe = max(d for d in distToMe if d >= 0)

    turn = getattr(game, 'turn_num', 0)
    if turn <= 20: pressureW = 3.0
    elif turn <= 50: pressureW = 1.5
    else: pressureW = 0.5
    if turn <= 15: spreadGain = 0.5
    elif turn <= 40: spreadGain = 1.0
    else: spreadGain = 1.5
    defenseMargin = 5

    def score_assign(units, other, added, myTol, ctrl, can, distToTarget, maxD, isMe):
        best, bs = -1, -1e18
        for i in range(n):
            if not can[i]:
                continue
            my = units[i] + added[i]
            op = other[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if added[i] > 0:
                sc += 5
            if added[i] == 0 and myTol[i] == 1:
                sc -= 5
            # Pressure bias
            if distToTarget[i] >= 0 and maxD > 0:
                norm = 1 - distToTarget[i] / maxD
                sc += norm * pressureW * 10
            # Defense bonus
            if ctrl[i] == (1 if isMe else -1):
                marginAfter = (units[i] + added[i]) - other[i] - er
                if marginAfter > 0 and marginAfter <= defenseMargin:
                    sc += (defenseMargin - marginAfter + 1) * 8
            if sc > bs:
                bs, best = sc, i
        return best

    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(n)]
    myAdded = [0] * n
    for _ in range(5):
        b = score_assign(units, other, myAdded, myTol, ctrl, can, distToOpp, maxDOpp, True)
        if b < 0: b = 0
        myAdded[b] += 1

    # Opponent assignments
    oppCan = [0] * n
    for i in range(n):
        if oppTol[i] > 0:
            oppOwn = ctrl[i] == -1
            oppNeigh = any(ctrl[j] == -1 for j in game.adj[i])
            if other[i] > 0 or oppOwn or oppNeigh:
                oppCan[i] = 1
    oppAdded = [0] * n
    for _ in range(5):
        b = score_assign(other, units, oppAdded, oppTol, ctrl, oppCan, distToMe, maxDMe, False)
        if b < 0: b = 0
        oppAdded[b] += 1

    # Spread evaluation
    myU = [units[i] + myAdded[i] for i in range(n)]
    oppU = [other[i] + oppAdded[i] for i in range(n)]

    def resolve(myU, oppU, mySpread, oppSpread):
        a = myU[:]; b = oppU[:]
        if mySpread >= 0:
            a[mySpread] -= 5
            for j in game.adj[mySpread]: a[j] += 1
        if oppSpread >= 0:
            b[oppSpread] -= 5
            for j in game.adj[oppSpread]: b[j] += 1
        score = 0
        for i in range(n):
            mine = theirs = 0
            for j in game.adj[i]:
                if a[j] > b[j]: mine += 1
                elif b[j] > a[j]: theirs += 1
            x, y = a[i], b[i]
            if theirs > mine and x > 0: x -= 1
            if mine > theirs and y > 0: y -= 1
            if x > y: score += 1
            elif y > x: score -= 1
        return score

    oppSpread = -1; bestOpp = float('inf')
    for i in range(n):
        if oppU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, -1, i)
            if sc < bestOpp: bestOpp, oppSpread = sc, i

    base = resolve(myU, oppU, -1, oppSpread)
    bestSpread = -1; bestScore = base + spreadGain
    for i in range(n):
        if myU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, i, oppSpread)
            if sc > bestScore: bestScore, bestSpread = sc, i

    ids = []
    for i in range(n):
        for _ in range(myAdded[i]):
            if len(ids) < 5: ids.append(i)
    while len(ids) < 5: ids.append(ids[0] if ids else 0)
    return ids, bestSpread


def v013(game, side='me'):
    """v013 Spearhead + Greedy: drive straight at opponent on shortest path."""
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    myTol = game.mtol if side == 'me' else game.otol
    oppTol = game.otol if side == 'me' else game.mtol
    can = game.can_assign(side)
    s = 1 if side == 'me' else -1
    n = game.n

    def erode(ctrl, i):
        mine = theirs = 0
        for j in game.adj[i]:
            if ctrl[j] == s:
                mine += 1
            elif ctrl[j] == -s:
                theirs += 1
        return 1 if theirs > mine else 0

    # Precompute distances and path
    myStart = getattr(game, 'myStart', 0)
    oppStart = getattr(game, 'oppStart', n - 1)
    def bfs(src):
        d = [-1] * n; d[src] = 0; q = [src]
        for u in q:
            for v in game.adj[u]:
                if d[v] < 0:
                    d[v] = d[u] + 1; q.append(v)
        return d
    def bfsPath(start, target):
        prev = [-1] * n; prev[start] = start; q = [start]
        for u in q:
            if u == target: break
            for v in game.adj[u]:
                if prev[v] == -1:
                    prev[v] = u; q.append(v)
        if prev[target] == -1: return None
        path = []; cur = target
        while cur != start:
            path.append(cur); cur = prev[cur]
        path.append(start); path.reverse()
        return path

    if not hasattr(game, 'v013_path'):
        game.v013_path = bfsPath(myStart, oppStart)
        game.v013_distToOpp = bfs(oppStart)
        game.v013_distToMe = bfs(myStart)
    path = game.v013_path
    distToOpp = game.v013_distToOpp
    distToMe = game.v013_distToMe

    turn = getattr(game, 'turn_num', 0)

    # Find spearhead: closest planet on path to opponent that we can assign to or control
    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(n)]
    spearhead = -1
    if path:
        for idx in range(len(path) - 1, -1, -1):
            p = path[idx]
            if can[p] == 1 or ctrl[p] == 1 or units[p] > 0:
                spearhead = p
                break
    if spearhead < 0: spearhead = myStart

    # Force all 5 units to spearhead if not strongly controlled
    myUnitsOnSpearhead = units[spearhead]
    oppUnitsOnSpearhead = other[spearhead]
    spearheadMargin = myUnitsOnSpearhead - oppUnitsOnSpearhead - erode(ctrl, spearhead)
    forceSpearhead = (ctrl[spearhead] != 1 or spearheadMargin <= 2)

    # Greedy assignment but force spearhead if needed
    myAdded = [0] * n
    for _ in range(5):
        best, bs = -1, -1e18
        for i in range(n):
            if not can[i]: continue
            if forceSpearhead and i != spearhead: continue
            my = units[i] + myAdded[i]
            op = other[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if myAdded[i] > 0: sc += 5
            if myAdded[i] == 0 and myTol[i] == 1: sc -= 5
            if sc > bs: bs, best = sc, i
        if best < 0: best = 0
        myAdded[best] += 1

    # Opponent assignments
    oppCan = [0] * n
    for i in range(n):
        if oppTol[i] > 0:
            oppOwn = ctrl[i] == -1
            oppNeigh = any(ctrl[j] == -1 for j in game.adj[i])
            if other[i] > 0 or oppOwn or oppNeigh: oppCan[i] = 1
    oppAdded = [0] * n
    for _ in range(5):
        best, bs = -1, -1e18
        for i in range(n):
            if not oppCan[i]: continue
            my = other[i] + oppAdded[i]
            op = units[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if oppAdded[i] > 0: sc += 5
            if oppAdded[i] == 0 and oppTol[i] == 1: sc -= 5
            if sc > bs: bs, best = sc, i
        if best < 0: best = 0
        oppAdded[best] += 1

    # Spread: if spearhead has >=5 units and degree>=3, spread from it
    myU = [units[i] + myAdded[i] for i in range(n)]
    oppU = [other[i] + oppAdded[i] for i in range(n)]

    def resolve(myU, oppU, mySpread, oppSpread):
        a = myU[:]; b = oppU[:]
        if mySpread >= 0:
            a[mySpread] -= 5
            for j in game.adj[mySpread]: a[j] += 1
        if oppSpread >= 0:
            b[oppSpread] -= 5
            for j in game.adj[oppSpread]: b[j] += 1
        score = 0
        for i in range(n):
            mine = theirs = 0
            for j in game.adj[i]:
                if a[j] > b[j]: mine += 1
                elif b[j] > a[j]: theirs += 1
            x, y = a[i], b[i]
            if theirs > mine and x > 0: x -= 1
            if mine > theirs and y > 0: y -= 1
            if x > y: score += 1
            elif y > x: score -= 1
        return score

    # Predict opponent spread
    oppSpread = -1; bestOpp = float('inf')
    for i in range(n):
        if oppU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, -1, i)
            if sc < bestOpp: bestOpp, oppSpread = sc, i

    spreadGain = 0.5 if turn <= 15 else (1.0 if turn <= 40 else 1.5)
    base = resolve(myU, oppU, -1, oppSpread)
    bestSpread = -1; bestScore = base + spreadGain

    # Check spearhead spread first
    if myU[spearhead] >= 5 and len(game.adj[spearhead]) >= 3:
        sc = resolve(myU, oppU, spearhead, oppSpread)
        if sc > bestScore: bestScore, bestSpread = sc, spearhead

    # Other spreads
    for i in range(n):
        if i == spearhead: continue
        if myU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, i, oppSpread)
            if sc > bestScore: bestScore, bestSpread = sc, i

    ids = []
    for i in range(n):
        for _ in range(myAdded[i]):
            if len(ids) < 5: ids.append(i)
    while len(ids) < 5: ids.append(ids[0] if ids else 0)
    return ids, bestSpread


def v014(game, side='me'):
    """v014 Spearhead-biased greedy: exact v009 + spearhead bias + aggressive spearhead spread."""
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    myTol = game.mtol if side == 'me' else game.otol
    oppTol = game.otol if side == 'me' else game.mtol
    can = game.can_assign(side)
    s = 1 if side == 'me' else -1
    n = game.n

    def erode(ctrl, i):
        mine = theirs = 0
        for j in game.adj[i]:
            if ctrl[j] == s:
                mine += 1
            elif ctrl[j] == -s:
                theirs += 1
        return 1 if theirs > mine else 0

    # Precompute distances and path
    myStart = getattr(game, 'myStart', 0)
    oppStart = getattr(game, 'oppStart', n - 1)
    def bfs(src):
        d = [-1] * n; d[src] = 0; q = [src]
        for u in q:
            for v in game.adj[u]:
                if d[v] < 0:
                    d[v] = d[u] + 1; q.append(v)
        return d
    def bfsPath(start, target):
        prev = [-1] * n; prev[start] = start; q = [start]
        for u in q:
            if u == target: break
            for v in game.adj[u]:
                if prev[v] == -1:
                    prev[v] = u; q.append(v)
        if prev[target] == -1: return None
        path = []; cur = target
        while cur != start:
            path.append(cur); cur = prev[cur]
        path.append(start); path.reverse()
        return path

    if not hasattr(game, 'v014_path'):
        game.v014_path = bfsPath(myStart, oppStart)
    path = game.v014_path

    turn = getattr(game, 'turn_num', 0)

    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(n)]

    # Find spearhead: on path, reachable planet with highest degree
    spearhead = -1; bestDeg = -1
    if path:
        for p in path:
            if can[p] == 1 or ctrl[p] == 1 or units[p] > 0:
                if len(game.adj[p]) > bestDeg:
                    bestDeg = len(game.adj[p]); spearhead = p
    if spearhead < 0: spearhead = myStart

    spearheadBias = 15
    spearheadDefenseBoost = 20
    spearheadMinDegree = 3
    spearheadMinUnits = 5

    def getSpreadGain(t):
        if t <= 15: return 0.5
        if t <= 40: return 1.0
        return 1.5

    # Greedy assignment with spearhead bias
    myAdded = [0] * n
    for _ in range(5):
        best, bs = -1, -1e18
        for i in range(n):
            if not can[i]: continue
            my = units[i] + myAdded[i]
            op = other[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if myAdded[i] > 0: sc += 5
            if myAdded[i] == 0 and myTol[i] == 1: sc -= 5
            # Spearhead bias
            if i == spearhead:
                sc += spearheadBias
                margin = (units[i] + myAdded[i]) - other[i] - er
                if ctrl[i] == 1 and margin > 0 and margin <= 2:
                    sc += spearheadDefenseBoost
            if sc > bs: bs, best = sc, i
        if best < 0: best = 0
        myAdded[best] += 1

    # Opponent assignments
    oppCan = [0] * n
    for i in range(n):
        if oppTol[i] > 0:
            oppOwn = ctrl[i] == -1
            oppNeigh = any(ctrl[j] == -1 for j in game.adj[i])
            if other[i] > 0 or oppOwn or oppNeigh: oppCan[i] = 1
    oppAdded = [0] * n
    for _ in range(5):
        best, bs = -1, -1e18
        for i in range(n):
            if not oppCan[i]: continue
            my = other[i] + oppAdded[i]
            op = units[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if oppAdded[i] > 0: sc += 5
            if oppAdded[i] == 0 and oppTol[i] == 1: sc -= 5
            if sc > bs: bs, best = sc, i
        if best < 0: best = 0
        oppAdded[best] += 1

    # Spread evaluation
    myU = [units[i] + myAdded[i] for i in range(n)]
    oppU = [other[i] + oppAdded[i] for i in range(n)]

    def resolve(myU, oppU, mySpread, oppSpread):
        a = myU[:]; b = oppU[:]
        if mySpread >= 0:
            a[mySpread] -= 5
            for j in game.adj[mySpread]: a[j] += 1
        if oppSpread >= 0:
            b[oppSpread] -= 5
            for j in game.adj[oppSpread]: b[j] += 1
        score = 0
        for i in range(n):
            mine = theirs = 0
            for j in game.adj[i]:
                if a[j] > b[j]: mine += 1
                elif b[j] > a[j]: theirs += 1
            x, y = a[i], b[i]
            if theirs > mine and x > 0: x -= 1
            if mine > theirs and y > 0: y -= 1
            if x > y: score += 1
            elif y > x: score -= 1
        return score

    # Predict opponent spread
    oppSpread = -1; bestOpp = float('inf')
    for i in range(n):
        if oppU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, -1, i)
            if sc < bestOpp: bestOpp, oppSpread = sc, i

    spreadGain = getSpreadGain(turn)
    base = resolve(myU, oppU, -1, oppSpread)
    bestSpread = -1; bestScore = base + spreadGain

    # Spearhead spread first with lower threshold
    if myU[spearhead] >= spearheadMinUnits and len(game.adj[spearhead]) >= spearheadMinDegree:
        sc = resolve(myU, oppU, spearhead, oppSpread)
        if sc > base + 0.5: bestScore, bestSpread = sc, spearhead

    # Other spreads
    for i in range(n):
        if i == spearhead: continue
        if myU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, i, oppSpread)
            if sc > bestScore: bestScore, bestSpread = sc, i

    ids = []
    for i in range(n):
        for _ in range(myAdded[i]):
            if len(ids) < 5: ids.append(i)
    while len(ids) < 5: ids.append(ids[0] if ids else 0)
    return ids, bestSpread


def v016(game, side='me'):
    """v016: v014 with stronger spearhead bias (25) and lower spread threshold (0.3)."""
    units = game.my if side == 'me' else game.opp
    other = game.opp if side == 'me' else game.my
    myTol = game.mtol if side == 'me' else game.otol
    oppTol = game.otol if side == 'me' else game.mtol
    can = game.can_assign(side)
    s = 1 if side == 'me' else -1
    n = game.n

    def erode(ctrl, i):
        mine = theirs = 0
        for j in game.adj[i]:
            if ctrl[j] == s:
                mine += 1
            elif ctrl[j] == -s:
                theirs += 1
        return 1 if theirs > mine else 0

    # Precompute distances and path
    myStart = getattr(game, 'myStart', 0)
    oppStart = getattr(game, 'oppStart', n - 1)
    def bfs(src):
        d = [-1] * n; d[src] = 0; q = [src]
        for u in q:
            for v in game.adj[u]:
                if d[v] < 0:
                    d[v] = d[u] + 1; q.append(v)
        return d
    def bfsPath(start, target):
        prev = [-1] * n; prev[start] = start; q = [start]
        for u in q:
            if u == target: break
            for v in game.adj[u]:
                if prev[v] == -1:
                    prev[v] = u; q.append(v)
        if prev[target] == -1: return None
        path = []; cur = target
        while cur != start:
            path.append(cur); cur = prev[cur]
        path.append(start); path.reverse()
        return path

    if not hasattr(game, 'v016_path'):
        game.v016_path = bfsPath(myStart, oppStart)
    path = game.v016_path

    turn = getattr(game, 'turn_num', 0)

    ctrl = [1 if units[i] > other[i] else (-1 if other[i] > units[i] else 0) for i in range(n)]

    # Find spearhead: on path, reachable planet with highest degree
    spearhead = -1; bestDeg = -1
    if path:
        for p in path:
            if can[p] == 1 or ctrl[p] == 1 or units[p] > 0:
                if len(game.adj[p]) > bestDeg:
                    bestDeg = len(game.adj[p]); spearhead = p
    if spearhead < 0: spearhead = myStart

    spearheadBias = 25
    spearheadDefenseBoost = 30
    spearheadMinDegree = 3
    spearheadMinUnits = 5

    def getSpreadGain(t):
        if t <= 15: return 0.5
        if t <= 40: return 1.0
        return 1.5

    # Greedy assignment with spearhead bias
    myAdded = [0] * n
    for _ in range(5):
        best, bs = -1, -1e18
        for i in range(n):
            if not can[i]: continue
            my = units[i] + myAdded[i]
            op = other[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if myAdded[i] > 0: sc += 5
            if myAdded[i] == 0 and myTol[i] == 1: sc -= 5
            # Spearhead bias
            if i == spearhead:
                sc += spearheadBias
                margin = (units[i] + myAdded[i]) - other[i] - er
                if ctrl[i] == 1 and margin > 0 and margin <= 2:
                    sc += spearheadDefenseBoost
            if sc > bs: bs, best = sc, i
        if best < 0: best = 0
        myAdded[best] += 1

    # Opponent assignments
    oppCan = [0] * n
    for i in range(n):
        if oppTol[i] > 0:
            oppOwn = ctrl[i] == -1
            oppNeigh = any(ctrl[j] == -1 for j in game.adj[i])
            if other[i] > 0 or oppOwn or oppNeigh: oppCan[i] = 1
    oppAdded = [0] * n
    for _ in range(5):
        best, bs = -1, -1e18
        for i in range(n):
            if not oppCan[i]: continue
            my = other[i] + oppAdded[i]
            op = units[i]
            er = erode(ctrl, i)
            if my <= op:
                need = op - my + 1 + er
                sc = (100 - need * 10) if need <= 5 else (10 - need)
            else:
                margin = my - op - er
                sc = 40 if (op > 0 and margin <= 1) else 0
            sc += len(game.adj[i]) * 1.0
            if oppAdded[i] > 0: sc += 5
            if oppAdded[i] == 0 and oppTol[i] == 1: sc -= 5
            if sc > bs: bs, best = sc, i
        if best < 0: best = 0
        oppAdded[best] += 1

    # Spread evaluation
    myU = [units[i] + myAdded[i] for i in range(n)]
    oppU = [other[i] + oppAdded[i] for i in range(n)]

    def resolve(myU, oppU, mySpread, oppSpread):
        a = myU[:]; b = oppU[:]
        if mySpread >= 0:
            a[mySpread] -= 5
            for j in game.adj[mySpread]: a[j] += 1
        if oppSpread >= 0:
            b[oppSpread] -= 5
            for j in game.adj[oppSpread]: b[j] += 1
        score = 0
        for i in range(n):
            mine = theirs = 0
            for j in game.adj[i]:
                if a[j] > b[j]: mine += 1
                elif b[j] > a[j]: theirs += 1
            x, y = a[i], b[i]
            if theirs > mine and x > 0: x -= 1
            if mine > theirs and y > 0: y -= 1
            if x > y: score += 1
            elif y > x: score -= 1
        return score

    # Predict opponent spread
    oppSpread = -1; bestOpp = float('inf')
    for i in range(n):
        if oppU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, -1, i)
            if sc < bestOpp: bestOpp, oppSpread = sc, i

    spreadGain = getSpreadGain(turn)
    base = resolve(myU, oppU, -1, oppSpread)
    bestSpread = -1; bestScore = base + spreadGain

    # Spearhead spread first with lower threshold
    if myU[spearhead] >= spearheadMinUnits and len(game.adj[spearhead]) >= spearheadMinDegree:
        sc = resolve(myU, oppU, spearhead, oppSpread)
        if sc > base + 0.3: bestScore, bestSpread = sc, spearhead

    # Other spreads
    for i in range(n):
        if i == spearhead: continue
        if myU[i] >= 5 and game.adj[i]:
            sc = resolve(myU, oppU, i, oppSpread)
            if sc > bestScore: bestScore, bestSpread = sc, i

    ids = []
    for i in range(n):
        for _ in range(myAdded[i]):
            if len(ids) < 5: ids.append(i)
    while len(ids) < 5: ids.append(ids[0] if ids else 0)
    return ids, bestSpread


POLICIES = {
    'v009': v009,
    'allin': allin,
    'greedy5': greedy5,
    'rush': rush,
    'v009spread': v009spread,
    'v011': v011,
    'v012': v012,
    'v013': v013,
    'v014': v014,
    'v016': v016,
}


def play(pa, pb, seed):
    rng = random.Random(seed)
    n = rng.randrange(16, 91)
    m = min(rng.randrange(10, 201), n * (n - 1) // 2)
    adj = make_graph(rng, n, m)
    sm, so = farthest_pair(adj, rng)
    game = Game(adj, sm, so)
    game.myStart = sm
    game.oppStart = so
    invalid = 0
    for t in range(n):
        game.turn_num = t
        a = POLICIES[pa](game, 'me')
        b = POLICIES[pb](game, 'opp')
        bad, _, _ = game.apply(a, b)
        invalid += bad
        mine = sum(1 for c in game.control if c == 1)
        theirs = sum(1 for c in game.control if c == -1)
        if mine == n:
            return 'WIN', mine, theirs, t + 1
        if theirs == n or sum(game.my) == 0:
            return 'LOSE', mine, theirs, t + 1
    mine = sum(1 for c in game.control if c == 1)
    theirs = sum(1 for c in game.control if c == -1)
    return ('WIN' if mine > theirs else ('LOSE' if mine < theirs else 'DRAW')), mine, theirs, n


def main():
    games = int(sys.argv[1]) if len(sys.argv) > 1 else 50
    pa = sys.argv[2] if len(sys.argv) > 2 else 'v009'
    pb = sys.argv[3] if len(sys.argv) > 3 else 'allin'
    seed0 = int(sys.argv[4]) if len(sys.argv) > 4 else 1
    res = Counter()
    margins = []
    for s in range(seed0, seed0 + games):
        r, mine, theirs, turns = play(pa, pb, s)
        res[r] += 1
        margins.append(mine - theirs)
        print('%s vs %s seed=%d %s %d-%d turns=%d' % (pa, pb, s, r, mine, theirs, turns))
    print('SUMMARY %s vs %s W=%d L=%d D=%d avg_margin=%.2f' % (
        pa, pb, res['WIN'], res['LOSE'], res['DRAW'],
        sum(margins) / len(margins) if margins else 0))


if __name__ == '__main__':
    main()
