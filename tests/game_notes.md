# ODC Champions 2026 — EIS Fixathon Game: Technical Notes

Source: puzzle statement pasted by user on 2026-12-03. The official PDF in the repo is
administrative only (phases, schedules, scoring, legal terms) and contains no mechanics.

## Confirmed rules

- Graph of `planetCount` planets (16..90) and `edgeCount` undirected links (10..200).
- Planets numbered `0..planetCount-1`.
- Each player starts with 5 units on a starting planet on the opposite side of the graph.
  Before turn 1 that planet's tolerance for its owner is already reduced from 5 to 4.
- Control: a player with **more units than the opponent** on a planet controls it.
- Goal: control more planets than the opponent after `planetCount` turns; immediate win if
  you control all planets at the end of a turn.
- Loss: invalid output or no units left in play.
- Every turn, output exactly **5 planet ids** (one unit assigned per line) and one extra
  line: spread source planet id, or `NONE`.
- Assignment target must be reachable: `myTolerance > 0` and (`myUnits > 0` or neighbor of
  a planet you control). The engine provides this as `canAssign` (1/0).
  Out-of-reach ids are ignored.
- Tolerance is per player per planet, starts at 5 (4 for own starting planet). For each
  **turn** in which units are assigned to a planet, that planet's tolerance for that
  player decreases by 1 (not per unit). Assignment is forbidden at tolerance 0.
  Spread does not change tolerance for either player.
- Spread: sacrifice 5 units from one planet; spawn 1 unit on **each** neighbor (net unit
  change = degree - 5). Optional (`NONE`).
- Turn resolution order: (1) both players assign units, (2) spread occurs,
  (3) any planet with more opponent-controlled neighbors than own-controlled neighbors
  loses 1 of your units.
- Limits: first turn <= 1000 ms, later turns <= 50 ms.

## Input format

Initialization:
1. `planetCount edgeCount`
2. `edgeCount` lines: `planetA planetB`

Per turn, `planetCount` lines, five integers each:
`myUnits myTolerance otherUnits otherTolerance canAssign`.

## Output format

6 lines per turn: 5 assignment target ids, then spread source id or `NONE`.

## TO BE VERIFIED (hypotheses, not rules yet)

1. **Tie control.** The statement says a player gains control when strictly ahead, but does
   not define ties. Working hypothesis: previous owner keeps control on a tie (stale star
   color), otherwise neutral. Bot tracks previous control and cross-checks with `canAssign`.
2. **Multiple assignments to the same planet in one turn.** Working hypothesis: allowed;
   tolerance still decreases by only 1 that turn. Required by the "even when less than
   5 valid planets" note. Must confirm in a real match.
3. **Spread with fewer than 5 units on source.** Bot never emits it. Treat as invalid until
   proven otherwise.
4. **Spread from a planet with degree 0.** Bot never emits it (wastes 5 units).
5. **Attrition with 0 units.** Bot clamps at 0.
6. **Opponent control flips** when opponent has strictly more units on a planet we held.
   Working hypothesis: yes, recomputed continuously during the turn.
7. Whether the engine rejects duplicate planet ids in the 5 assignment lines. Bot uses
   duplicates only when fewer than 5 legal distinct targets exist, or deliberately to stack
   units (needs real-match confirmation).

## Strategy constants to tune only with measurements

- Control difference dominates score.
- Prefer safe expansion (capture planets with few opponent-controlled neighbors).
- Spread is strongest from high-degree planets; replenishing source costs assignments and
  tolerance (at most 5 assignment-turns per planet, 4 for the starting planet).
- Defend frontier planets against a 5-unit opponent assignment burst.
