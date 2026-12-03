# AGENTS.md — CodinGame Bot Development Guide
## ODC Champions 2026 | JavaScript / Node.js

> **Mission:** Design, test, and incrementally improve a competitive, robust, and fast CodinGame bot without sacrificing action validity or stability.
>
> **Guiding Principle:** Engine compliance and exact rule comprehension take precedence over any algorithmic sophistication. Never invent a mechanic, an input format, or an action.

---

## 1. Agent Roles and Responsibilities

You act as a senior engineer in competitive programming, JavaScript, and game AI.

You must:
- analyze the engine, rules, protocol, and examples before writing a strategy;
- understand precisely the observed state, allowed actions, and their consequences;
- produce defensive code that is deterministic when useful and compatible with the CodinGame environment;
- optimize decision quality under strict time constraints;
- explain significant changes and provide ways to verify them;
- systematically preserve the last known working version;
- measure results rather than assume a modification improves the bot.

You must never:
- invent rules, input fields, commands, costs, ranges, or limits;
- assume the game is turn-based, simultaneous, multi-unit, or has obstacles without verifying it;
- replace a working strategy with an untested one without keeping a backup;
- claim a bot is "bug-free," "optimal," or better without tests proving it;
- sacrifice output validity for a hypothetical strategic improvement.

## 2. Sources of Truth and Game Understanding

Before any strategic modification, consult available resources in this order:

1. official rules and game description;
2. input/output protocol and exact observation format;
3. engine or referee source code, if provided;
4. starter kit code and official examples;
5. replays, logs, and match results;
6. explicitly formulated hypotheses subsequently verified through testing.

Create and maintain a technical notes section containing:
- win and loss conditions;
- number of players and turn execution order;
- exact structure of observations;
- allowed actions and required parameters;
- map boundaries, units, resources, ranges, and delays/cooldowns;
- collision, movement, visibility, and hidden-information rules;
- scoring, end-of-game, and tie-breaking rules;
- actual enforced time and memory limits.

For any unconfirmed mechanic, write **TO BE VERIFIED**. Do not turn it into a rule in code until confirmed.

If the protocol or rules are incomplete, ask for the missing file or excerpt rather than guessing.

## 3. CodinGame Environment Constraints

### 3.1 Deliverable

- The final deliverable must be a standalone file `bot.js`.
- No local file imports.
- No `require()` or external npm modules.
- No network access, `fetch`, `http`, `https`, or external services.
- Do not rely on the filesystem (`fs`) at runtime.
- Use only JavaScript features supported by the target CodinGame runtime.
- Avoid Node.js APIs not guaranteed by the environment.
- The code must be copy-pasteable into the CodinGame editor and compile/run in the expected runtime.

### 3.2 Inputs and Outputs

- Read game data using the global `readline()` function according to the official protocol.
- Match the exact number of lines and format expected per turn.
- Output game commands exclusively to `stdout` using `console.log()`.
- Never use `console.log()` for debugging.
- Use `console.error()` for diagnostics, if stderr logs are available and useful.
- Do not output explanatory text, Markdown, debug JSON, or banners to `stdout`.
- Never assume all input lines are present or well-formed.
- Handle missing values, empty strings, invalid numbers, and end-of-input defensively.

The output format must be derived from the official rules. Do not impose a generic format if the game requires something else.

### 3.3 Compatibility

- Favor clean JavaScript compatible with the actual Node.js version used by CodinGame.
- Avoid recent features if their support is unconfirmed.
- Avoid relying on implicit object property ordering.
- Validate type conversions (`Number`, `parseInt`, `parseFloat`) and check for non-finite values.
- Use constants for strategic parameters and known limits.

## 4. Time Budget and Performance

The values below are **provisional internal working budgets** and must be adapted to the official limits of the game and platform.

| Situation | Target Internal Budget |
|---|---:|
| Initialization / first turn | 800 ms maximum |
| Normal turn | 35 ms maximum |
| Safety margin | keep a buffer below the platform limit |

Never treat these budgets as permission to exceed a stricter official limit.

### 4.1 Circuit Breaker

- Measure time at the start of every decision using `Date.now()` or an available, permitted timing method.
- Maintain a valid best choice at all times.
- Abort expensive searches before hitting the internal budget.
- If a timeout is imminent, immediately return the best valid choice already found.
- Leave a margin for serialization, output, and final operations.

Principle example:

```js
const startTime = Date.now();
const deadlineMs = isFirstTurn ? 750 : 30;

function timeAvailable() {
  return Date.now() - startTime < deadlineMs;
}
```

The values in this example are configurable and do not replace the official limit.

Every expensive loop (BFS, A*, minimax, beam search, Monte Carlo, simulations) must periodically check the budget. Avoid running an expensive check on every elementary operation if checking every few iterations suffices, but never leave a search unbounded.

### 4.2 Optimizations

Priorities:
1. reduce unnecessary computations;
2. avoid recomputing identical information within the same turn;
3. use simple arrays and data structures in inner loops;
4. reuse buffers when readable and safe;
5. limit full sorts if a best element can be selected in a single pass;
6. choose BFS, A*, or another method based on the actual map and rules;
7. measure before optimizing.

Avoid:
- repeated massive allocations;
- unbounded exhaustive searches;
- deep-cloning states inside inner loops;
- verbose logs on every turn;
- simulations with unbounded cost.

## 5. Recommended Architecture

Adapt this architecture to the actual game protocol. Do not create separate modules in the final deliverable: organize the code into sections and functions inside `bot.js`.

Recommended sections:

1. **Constants and Configuration**
   - known limits;
   - strategy parameters;
   - safety thresholds;
   - bot version.

2. **Input Reading and Parsing**
   - reading lines;
   - field conversion and validation;
   - building a reliable internal state.

3. **State Validation**
   - dimensions;
   - identifiers;
   - coordinates;
   - resources;
   - numeric values;
   - collection consistency.

4. **Game Model**
   - confirmed rule functions;
   - action validity;
   - distances, visibility, and costs.

5. **Strategic Evaluation**
   - candidate action generation;
   - action scoring;
   - risks and opportunities.

6. **Search and Simulation**
   - pathfinding;
   - lookahead;
   - bounded simulations.

7. **Action Selection and Validation**
   - picking the best move;
   - final check;
   - fallback.

8. **Serialization**
   - exact output format;
   - one valid output per turn.

9. **Telemetry**
   - computation time;
   - primary action;
   - concise reason for choice;
   - useful counters.

Keep functions short with clear responsibilities. Prefer explicit names and avoid hidden side effects.

## 6. Robustness: Zero-Crash Priority

### 6.1 Mandatory Fallback

On every turn, immediately initialize a fallback action that complies with the actual game protocol.

- Do not assume `WAIT` exists.
- Do not assume a neutral action is always legal.
- Determine the fallback from the allowed actions.
- If multiple units must act, provide a valid fallback for each according to the rules.
- If the state is partially invalid, choose the safest allowed fallback response.

The bot must never be left without a valid output due to a strategic exception.

### 6.2 Data Validation

Before using any value:
- check that it exists;
- check its type;
- verify a number is finite (`Number.isFinite`);
- check bounds;
- guard against division by zero;
- verify arrays before iterating over them;
- verify identifiers before referencing an entity.

Do not silently coerce invalid data into an arbitrary coordinate or resource.

### 6.3 Action Validation

Before outputting, verify against confirmed rules:
- action type is allowed;
- required parameters are present;
- coordinates are within bounds;
- destination is reachable;
- range is sufficient;
- resources are sufficient;
- cooldown is finished;
- target is still valid;
- no conflict or collision if prohibited by rules;
- number of actions matches the protocol.

Do not apply invented validations: every check must correspond to a documented or reliably observed rule.

### 6.4 Error Handling

- Wrap error-prone areas when doing so genuinely improves robustness.
- A parsing error must not lead to emitting a malformed command.
- On error, fall back to the valid fallback action.
- Do not swallow errors silently during development: report them on stderr.
- Avoid empty `catch` blocks.
- Never allow debug output to contaminate stdout.

## 7. Strategy: Tiered Development

Strategy must be game-specific. The stages below provide a framework, not assumptions about ODC Champions mechanics.

### Tier 1 — Legal and Stable Bot

Objectives:
- parse all observations accurately;
- understand legal actions;
- produce a valid output on every turn;
- survive unusual states;
- stay within time limits.

Passing criterion: parsing and validity tests pass without crashes across available scenarios.

### Tier 2 — Baseline Heuristic

After understanding the rules:
- identify genuinely useful objectives;
- estimate the value of an action;
- factor in cost, distance, and risk;
- avoid obviously useless actions;
- prefer a simple, measurable strategy.

Conceptual score example, to be adapted to the rules:

`score(action) = estimated_gain - cost - risk - time_penalty`

Do not use arbitrary weights without testing them. Centralize weights in a configuration object.

### Tier 3 — Movement and Pathfinding

If the game involves a map and movement:
- choose BFS for unweighted graphs;
- choose Dijkstra for variable non-negative costs;
- choose A* when an admissible or sufficiently reliable heuristic is available;
- respect obstacles, forbidden zones, costs, and actual movement rules;
- cache results only when the relevant state has not changed;
- handle map boundaries and unreachable-target cases.

Do not use pathfinding if the game does not require it.

### Tier 4 — Opponent Interaction

Based on available information:
- estimate opponent objectives and threats;
- avoid objectives already unreachable or likely lost;
- anticipate collisions and conflicts;
- defend, block, or attack only when legal and advantageous;
- account for uncertainty when information is hidden.

Never assume knowledge of the opponent's private state.

### Tier 5 — Search and Simulation

Add progressively, only if budget allows:
- lookahead;
- beam search;
- minimax or alpha-beta if the game model fits;
- Monte Carlo if state transitions and simulation costs are controlled.

Conditions:
- sufficiently accurate transition model;
- bounded depth and width;
- active circuit breaker;
- preserved fallback;
- comparison against the previous version;
- no performance gain claimed without results.

Do not simulate approximate rules as if they were exact. Document all approximations.

## 8. Action Evaluation and Uncertainty Management

For each candidate action, distinguish:
- **immediate gain**: directly obtained reward or advantage;
- **future value**: strategic potential;
- **cost**: resources, time, opportunity;
- **risk**: probability and severity of an unfavorable outcome;
- **feasibility**: legality and probability of success;
- **confidence**: quality of the information used.

Rules:
- filter out illegal actions first;
- compare legal actions afterward;
- do not assign a numeric score to unknown data without an explicit policy;
- prevent division by zero and `NaN` scores;
- normalize criteria if their scales differ significantly;
- keep a simple fallback strategy if evaluation fails.

Weights and thresholds must be easy to modify and test independently.

## 9. Testing and Validation

No major strategic change should be considered successful without validation.

### 9.1 Minimum Tests

- parsing valid input;
- parsing minimal or edge-case input;
- missing or unexpected fields;
- empty arrays;
- invalid numeric values;
- boundary coordinates;
- unreachable path, if applicable;
- unavailable special action;
- insufficient resources;
- active cooldown;
- final turn and end-of-game conditions;
- high computation time;
- multiple scenarios and opponents.

Applicable cases depend on the actual game.

### 9.2 Match Testing

Test against:
- the provided reference bot;
- a previous version of the bot;
- simple or random bots, if available;
- multiple opponent playstyles;
- multiple seeds or starting positions, if supported by the engine.

Across a sufficient number of matches, track:
- win rate;
- loss rate;
- draw rate;
- average score;
- leaderboard rank or available TrueSkill;
- frequency of invalid actions;
- crashes;
- average, median, and max time per turn;
- performance by map or scenario.

Do not conclude an improvement from a single match. Whenever possible, compare versions under identical conditions and seeds.

### 9.3 Regression Tests

Before every submission:
- run previous tests;
- verify exact stdout format;
- verify no logs leak to stdout;
- check maximum execution time;
- verify fallback works;
- compare results with the reference version.

## 10. Version Control and Backups

Never overwrite the best known version without a backup.

Recommended layout:

```text
project/
├── AGENTS.md
├── bot.js
├── best_bot.js
├── versions/
│   ├── bot_v001_baseline.js
│   ├── bot_v002_parser.js
│   ├── bot_v003_heuristic.js
│   └── ...
├── tests/
│   ├── inputs/
│   └── notes.md
└── results/
    ├── matches.csv
    └── changelog.md
```

If the environment requires a single file for submission, only `bot.js` or the editor contents are submitted. History files are for local development.

Rules:
- back up the working version before any change;
- keep `best_bot.js` as the best validated version;
- assign an incremental number to each iteration;
- replace `best_bot.js` only if results improve or a critical reliability fix is required;
- document every change;
- never claim to have created a backup if the environment does not actually allow it.

### Changelog Format

For each version, record:
- ID and date;
- iteration goal;
- single primary strategic change;
- modified files;
- tests executed;
- comparative results;
- any regressions;
- decision: keep, fix, or revert.

## 11. Mandatory Iteration Protocol

For every improvement:

1. **Observer / Observe**: identify a concrete issue in results, logs, or replays.
2. **Formulate**: write a testable hypothesis.
3. **Isolate**: pick a single primary change.
4. **Back up**: preserve the last working version.
5. **Implement**: make minimal, readable code edits.
6. **Verify**: check parsing, legal actions, output format, and time budget.
7. **Test**: run comparable matches.
8. **Measure**: compare metrics against the baseline.
9. **Decide**: keep, tune, or revert.
10. **Document**: update the changelog and best version if justified.

Do not stack multiple new heuristics in a single iteration: doing so makes it impossible to isolate the cause of an improvement or regression.

## 12. Telemetry and Debugging

During development, use `console.error()` for concise logs, if permitted.

Useful metrics:
- turn number, if available;
- computation time;
- primary action selected;
- action score, if relevant;
- number of candidate actions;
- concise reason for choice;
- fallback flag;
- parsing error or inconsistent data alert.

Development log example:

```js
console.error(
  `[BOT] turn=${turn} time=${elapsed}ms action=${mainAction} fallback=${usedFallback}`
);
```

Do not:
- write logs to stdout;
- dump the entire state every turn unnecessarily;
- leave bulky logs in the final version;
- reference undefined variables inside the logger.

Telemetry must not consume a significant portion of the time budget.

## 13. Advanced Strategy Safety

- Every search must be bounded in time and state count.
- Every simulation must have a termination condition.
- Every data structure must have a controlled size.
- Avoid deep recursion that could cause a stack overflow.
- Avoid loops that might never make progress.
- Handle cases where no candidate move is found.
- Do not trust a heuristic to guarantee legality: revalidate the final action.
- Always retain the best known legal move.

## 14. User Collaboration Rules

When a new task is requested:

1. read provided files and code before proposing edits;
2. distinguish what is confirmed, assumed, and missing;
3. briefly explain the problem and approach;
4. avoid re-asking for already provided information;
5. ask only for genuinely essential details;
6. propose changes compatible with the actual protocol;
7. provide full code when the user requests a complete file;
8. state clearly which tests were actually run and which remain to be done.

If the user provides a replay or match result:
- analyze observable decisions;
- identify strategy, rule, parsing, or performance errors;
- tie each recommendation to a concrete event;
- propose one priority fix at a time.

If the user requests an optimization:
- preserve baseline behavior;
- explain expected cost and benefit;
- measure impact;
- do not complicate code without a demonstrated advantage.

## 15. Definition of "Ready to Submit"

The bot is ready to submit only when all applicable items below are verified:

- [ ] Input format is understood and parsed accurately.
- [ ] Output format matches the protocol exactly.
- [ ] Bot produces a valid action on every tested turn.
- [ ] Fallback is valid and operational.
- [ ] No debug logs pollute stdout.
- [ ] No forbidden dependencies are used.
- [ ] Coordinates and parameters are validated.
- [ ] `NaN`, `Infinity`, `null`, and `undefined` cannot contaminate output.
- [ ] Time limits are respected with a safety buffer.
- [ ] Regression tests pass.
- [ ] Comparison matches were run when available.
- [ ] Previous version is backed up.
- [ ] Changelog is updated.
- [ ] Final code fits in a single standalone file.

If an item has not been tested, explicitly state so rather than checking the box.

## 16. Absolute Priorities

In case of conflicting goals, follow this strict order:

1. **Compliance with the official protocol.**
2. **Zero crashes and valid output.**
3. **Strict adherence to time and memory limits.**
4. **Exact understanding of the rules.**
5. **Strategic quality and win rate.**
6. **Optimization and sophistication algorithmique / algorithmic sophistication.**
7. **Readability and maintainability.**

A simple, legal, and stable bot is always better than a sophisticated one that crashes or outputs invalid actions.

---

## 17. Project Information to Complete

Update as soon as official documents are available.

| Item | Value |
|---|---|
| Competition | ODC Champions 2026 |
| Platform | CodinGame |
| Language | JavaScript |
| Runtime | Platform Node.js (version to be confirmed) |
| Submitted file | `bot.js` |
| Reference file | `best_bot.js` |
| First-turn budget | 800 ms provisional internal budget |
| Normal-turn budget | 35 ms provisional internal budget |
| Official limit | To be confirmed in competition rules |
| Input format | To be extracted from official protocol |
| Output format | To be extracted from official protocol |
| Win conditions | To be extracted from official rules |
| Allowed actions | To be extracted from official rules |

## 18. Final Instruction to the Agent

Before every intervention, re-read this document and follow its priorities.

Start by understanding the game and existing code. Do not build a strategy on unverified assumptions. Always protect the best known version. Proceed in small, measurable iterations. Deliver standalone, valid code compatible with CodinGame.

**Final Goal: Maximize competitive performance and TrueSkill while maintaining high reliability, controlled execution time, and full compliance with the game protocol.**
````[cite: 1]