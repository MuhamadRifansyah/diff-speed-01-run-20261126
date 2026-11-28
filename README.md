# diff-speed-01-run-20261126

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/MuhamadRifansyah/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/MuhamadRifansyah/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0: it returns exactly make.fun's own patch for every `{ old, new }` input — same Myers edit script (common prefix then suffix trimmed first, deletion preferred on ties, no edge-diagonal pruning) and same patch format — but computes it without jsdiff's per-step path objects. The search records only the furthest x per `(d, k)` in flat `Int32Array` rows and backtracks to the runs, compares interned line ids instead of strings, and emits the patch in per-run chunks instead of one string per line. No state is kept between cases: each case is answered alone.

## Run it

```sh
MAKEFUN_INPUT_DIR=./practice/input MAKEFUN_OUTPUT_DIR=./out node main.ts
```

`main.ts` reads every case from `cases.json` in the input directory, answers each with `run()` from `solve.js`, and writes `answers.json` to the output directory. Node 22 or later, no dependencies, nothing to install.

## Layout

- `main.ts` — the driver the harness runs (`node /bot/main.ts`).
- `solve.js` — the fast diff: `run(input)` returns makefun-diff's answer for one case's input.
- `LICENSE` — MIT.

---

<sub>Entered on [make.fun](https://make.fun/?ref=1fc9hzy4&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
