# Solver benchmark

Runs the gridiron autofill solver (`src/lib/gridiron/autofill.ts`) on the grids
in `fixtures.ts` using the production `broda` word list, in Node (no worker).

```bash
npm run bench:solver -- --timeout 60 --json bench/results/<name>.json
```

Options: `--timeout <sec>` per grid (default 30), `--filter <substring>` to run
a subset, `--json <path>` to save results.

Word-list loading (`WordBank.fromPacked`, ~35s in Node for `broda`) happens
before the timer starts and is not included in the reported times.

`bench/derive.check.ts` checks that slot results derived by filtering a cached
parent query (`deriveFromParent` in `analyze.ts`) exactly match a full search:

```bash
TS_NODE_COMPILER_OPTIONS='{"module":"commonjs"}' TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register bench/derive.check.ts
```

Each grid is run cold: fresh `WordBank` and an empty query cache. Solutions are
checked against the word list. The search is deterministic, so `visits`
(search nodes) is the most stable metric to compare; wall time varies ~10%
run to run.
