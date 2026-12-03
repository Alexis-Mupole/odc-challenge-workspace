# Changelog

## Format

For each version, record:
- ID and date
- Iteration goal
- Single primary strategic change
- Modified files
- Tests executed
- Comparative results
- Any regressions
- Decision: keep, fix, or revert

---

## v001 - 2026-12-03 - Baseline

**Goal:** Establish a legal, stable bot that parses input and outputs valid actions

**Primary Change:** Initial baseline implementation

**Modified Files:** `bot.js`, `versions/bot_v001_baseline.js`

**Tests Executed:** None yet

**Results:** N/A

**Regressions:** N/A

**Decision:** Keep as baseline

---

## v002 - 2026-12-03 - Parser

**Goal:** Improve input parsing robustness

**Primary Change:** Enhanced parser with validation

**Modified Files:** `versions/bot_v002_parser.js`

**Tests Executed:** None yet

**Results:** N/A

**Regressions:** N/A

**Decision:** Pending validation

---

## v003 - 2026-12-03 - Heuristic

**Goal:** Add baseline heuristic for action scoring

**Primary Change:** Simple scoring function for candidate actions

**Modified Files:** `versions/bot_v003_heuristic.js`

**Tests Executed:** None yet

**Results:** N/A

**Regressions:** N/A

**Decision:** Pending validation

---

## v004 - 2026-12-03 - Greedy planner

**Goal:** Replace the naive baseline with a scored planner.

**Primary Change:** Candidate plans scored by simulated control after one turn.

**Modified Files:** `versions/bot_v004_greedy.js`

**Tests Executed:** 1 real test game vs `default` (933975042); 3 debug test games.

**Results:** LOSS 14-24. Debug logs showed the planner timing out and emitting the
fallback, plus control state polluted by hypothetical spreads. Spread never used.

**Regressions:** Turn 0 up to 878 ms.

**Decision:** Superseded by v005.

---

## v005 - 2026-12-03 - Shortlist planner

**Goal:** Make the search fast enough to finish inside the turn budget.

**Primary Change:** Rank targets once, then evaluate only a shortlist; always emit 5 legal assignments.

**Modified Files:** `versions/bot_v005_shortlist.js`

**Tests Executed:** 1 real test game vs `default` (933991020).

**Results:** WIN 21-19 (previous version lost 14-24). No crash, no invalid action.
Spread never used; normal turns reached 43 ms.

**Regressions:** None observed.

**Decision:** Keep as new baseline.

---

## v006 - 2026-12-03 - Circuit breaker

**Goal:** Never overrun the 50 ms limit and stop dumping all units on one planet.

**Primary Change:** Degrade gracefully: fill leftover assignment slots over the ranked targets
instead of stacking them on a single planet.

**Modified Files:** `bot.js` (not archived before v007), probes `tests/bot_state.js`

**Tests Executed:** 2 real test games vs `default` (934000792, 934003834).
Engine-truth analysis of `canAssign` over 600 planet-turns.

**Results:** DRAW 18-18, WIN 29-10. Analysis proved control is strict majority and ties are
neutral (203 zero-zero ties never conferred reachability); the previous tie-retention
hypothesis was false. Tolerance rule confirmed exactly (14/14 transitions, duplicates
count once per turn).

**Regressions:** The budget was still measured from turn start.

**Decision:** Keep the graceful fallback; fix the tie model and the budget in v007/v008.

---

## v007 - 2026-12-03 - Neutral ties

**Goal:** Correct the control model using verified engine behaviour.

**Primary Change:** Control is strict majority; ties are neutral. Removed the
`reconcileControl` hack and the previous-control state.

**Modified Files:** `bot.js`, `tests/simulate.py` (referee updated to the verified rule)

**Tests Executed:** Local: 5 seeds vs greedy (5-0), 4 seeds vs random (4-0), 0 invalid actions
by the bot. Real: 3 games vs `default` (934012437, 934012585, 934012653).

**Results:** Local 9-0. Real WIN 20-14, LOSS 8-22, LOSS 17-20. Logs showed `evals=1` on most
turns: the 10 ms budget was consumed by referee overhead before planning began, so the bot
played its degraded fallback and never spread (0 spread turns in the 8-22 loss).

**Regressions:** None in legality; strategy was starved by the budget.

**Decision:** Keep the model; fix the budget in v008.

---

## v008 - 2026-12-03 - Search budget measured from planner entry

**Goal:** Let the real search run every turn despite large referee overhead.

**Primary Change:** The search clock starts at planner entry rather than turn start, and is
capped by a hard per-turn ceiling (40 ms normal, 900 ms first turn).

**Modified Files:** `bot.js`, `tests/simulate.py` (per-player invalid accounting),
`versions/bot_v008_budget.js`

**Tests Executed:** Local 5 seeds vs greedy (5-0, 0 invalid by bot), 4 vs random (4-0).
Real: 4 games vs `default` (934017606, 934017760, 934017798, 934017924) plus a phase-timing probe.

**Results:** 4 wins: 15-3, 38-0, 64-17, 30-8. Spread now fires (up to 43 spread turns).
`evals` median 152 (evaluation cap binds). Turn 0 total ~870-900 ms is almost entirely
referee input wait (`entry=893 ms`, `plan=5 ms`), not computation.

**Regressions:** 7 of 81 turns in one game took 61-104 ms wall time with `evals=1`: the
referee's own input overhead alone exceeded the per-turn limit. No timeout or invalid
action was reported by the referee in any game.

**Decision:** Keep. Best validated version at this point.
