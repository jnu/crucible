# Solver benchmark

Runs the gridiron autofill solver (`src/lib/gridiron/autofill.ts`) on the grids
in `fixtures.ts` using the production `broda` word list, in Node (no worker).

```bash
npm run bench:solver -- --timeout 60 --json bench/results/<name>.json
```

Options: `--timeout <sec>` per grid (default 30), `--filter <substring>` to run
a subset, `--json <path>` to save results.

Each grid is run cold: fresh `WordBank` and an empty query cache. Solutions are
checked against the word list. The search is deterministic, so `visits`
(search nodes) is the most stable metric to compare; wall time varies ~10%
run to run.
