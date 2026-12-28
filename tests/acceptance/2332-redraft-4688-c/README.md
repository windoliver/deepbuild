# #2332's idle memory, third blind redraft for #4688

One criterion, `#2332.c3784d34`: "`benchmarks/hub.mjs idle` reads no more resident memory than on main".

## What was read

- Issue #2332's body.
- The design, `docs/technical-design.md`: "One hub per user" (`#arch`) and "Numbers version 0 has to hold" (`#perf`),
  with its rules for a timed or memory result: the reference Macs, five runs after warm-up, the margin, INCONCLUSIVE,
  and "a limit of no more than main", which is main's highest of its own five runs with main's spread as its margin.
  #2332 is closed, so `node scripts/design-section.mjs --issue 2332` prints no section; the two were read whole.
- At the base commit `0d0ac8ca0c`: `AGENTS.md`, `GLOSSARY.md`, `benchmarks/hub.mjs` (its `idle` mode and `rssBytes`),
  `scripts/benchmark.mjs` (`judgeLimit` with `main`, `idleMark`, `idleSince`, `fingerprint`), `packages/hub/src/server.ts`
  (`runHub`), `packages/hub/src/paths.ts` and `packages/evidence/src/helper.ts` (where the hub finds its native helpers),
  and, for conventions only, `tests/acceptance/1832/README.md`, `210-redraft-4688-b/` and `1018/redraft-ac6/`. Nothing
  under any `tests/acceptance/2332*` folder was opened.

## What the test reads

- **The two sides.** This checkout, and main: the merge base of `HEAD` and `origin/main`, checked out in a worktree of
  its own. Each side is built the same way under `scripts/lease`: `npm ci` where it has no `node_modules`,
  `npm run build --workspaces --if-present`, and `cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list`
  into its own `target/`, where its hub finds them. A step that fails is `BLOCKED`, naming it.
- **The reading.** `node benchmarks/hub.mjs idle`, run from each side's own checkout, and its report's `rssBytes`. One
  warm-up run a side, then five rounds, each running both sides, the side that runs first swapping every round. A run
  that exits other than 0 or reports no resident memory is `BLOCKED`.
- **The verdict.** `scripts/benchmark.mjs`'s `judgeLimit` with main's five readings as `main` and this change's five as
  `runs`: the limit is main's highest, its margin main's spread. It passes when all five of the change's runs are
  within the limit plus that margin and fails when all five are over it by more. Each round's idle cores are the fewer
  of its two runs', so a round where either side ran loaded counts neither way. Off the reference Macs, off mains
  power, with Low Power Mode on, a thermal state other than nominal or a round under one idle core, the result is a
  reading, and the test throws `INCONCLUSIVE`, never passes.

## Planted twin

In `twins/`, in the line form of `tests/acceptance/1832/README.md`:

- `idle_hub_holds_96_mib`: `runHub` keeps a 96 MiB buffer, filled so its pages are resident, for the hub's life. Every
  idle reading of the change is then about 96 MiB over main's highest, far past main's spread, so `judgeLimit` reads
  `FAIL` and the test fails at its assertion.

## How to run

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2332-redraft-4688-c
```

It must run alone (`lane.json`): it builds two checkouts and reads twelve idle hubs of about forty seconds each.
