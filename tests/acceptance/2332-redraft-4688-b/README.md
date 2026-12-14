# #2332's idle memory, second blind redraft for #4688

One criterion, `#2332.c3784d34`: "`benchmarks/hub.mjs idle` reads no more resident memory than on main".

## What was read

- Issue #2332's body and issue #4688's body (the idle-unread rule: a timing run counts only on the cores it left idle).
- The design sections #2332 links, "One hub per user" and "Numbers version 0 has to hold" (Memory, Every task carries
  its own budgets, The reference Macs). #2332 is closed, so `node scripts/design-section.mjs --issue 2332` prints no
  section; they were read from `docs/technical-design.md` by their anchors.
- At the base `cf269a749`: `AGENTS.md`, `GLOSSARY.md`, `benchmarks/hub.mjs` (its `idle` mode), `benchmarks/process-reader.mjs`,
  `scripts/benchmark.mjs` (`fingerprint`, `judgeMachine`, `idleMark`, `idleSince`, `judgeLimit`), `scripts/lease`,
  `packages/hub/src/paths.ts` (`deepHook`), `packages/hub/src/core.ts` (`init`), `packages/hub/src/server.ts` (the
  ready line), and for conventions only `tests/acceptance/1832/README.md`, `210-redraft-4688-b/`, `3237-redraft-4688/`,
  `4382-redraft-c70930bc/` and `2648/`. Nothing under any `tests/acceptance/2332*` folder was opened. The helpers are
  written here.

## What the test reads

- **Two trees.** The change's side is this checkout's files as they stand, built packages included, cloned with
  `cp -Rc` into a scratch folder without `.git` and `target/`. Main's side is `git merge-base HEAD origin/main`, exported
  with `git archive`, installed with `npm ci` and built with `npm run build --workspaces`, each under `scripts/lease`
  (the build once more if the first fails). Each tree gets this checkout's debug `deep-hook` in its own
  `target/debug/`, built with `scripts/lease cargo build --locked -p deep-hook`: a hub starts only with one built under
  its checkout, and it runs as the hub's child, outside the hub's resident memory.
- **One reading** is `node <tree>/benchmarks/hub.mjs idle`, each side's own script: its `rssBytes`, the hub's resident
  memory after 20 s idle, from its last JSON line. `idleMark`/`idleSince` bracket the whole run.
- **The rounds.** One untimed warm-up a side, then five rounds, the change first in rounds 1, 3 and 5 and main first in
  2 and 4.
- **The judgement.** `judgeLimit` with the limit main's largest of its five readings, the change's five as `runs`, the
  machine's `fingerprint()`, and as each run's idle cores the smaller of that round's two readings, so a loaded run on
  either side counts neither way. Before any build the test asks `judgeMachine()`, and off the reference Macs it throws
  `INCONCLUSIVE` at once.
- `loads` is planted at the core count plus 8 for every run. It decides nothing in `judgeLimit` as #4609 leaves it; a
  judge that decided by the load would read every run loaded.

`PASS` only from `judgeLimit`. `FAIL` fails the assertion. `INCONCLUSIVE` or `BLOCKED` throws, naming the readings: never
a pass.

## Planted twins

In `twins/`, in the line form of `tests/acceptance/1832/README.md`, named in `twins.json` under `#2332.c3784d34`:

- `holds_256_mib_from_start`: the core's `init` keeps 256 MiB of random words on `globalThis` once it has started, so
  every one of the change's idle hubs reads about 256 MiB over main's largest and `judgeLimit` reads `FAIL`.
- `grows_16_mib_a_second_idle`: the core's `init` starts a timer that keeps 16 MiB of random words more each second,
  so by its reading each idle hub holds some 300 MiB more than main's and `judgeLimit` reads `FAIL`.
- `judge_decides_by_load`: `judgeLimit` reads the runs' one-minute loads in place of their idle cores, so the planted
  load makes every run loaded and the verdict `INCONCLUSIVE`, which throws.

The memory twins hold random words, not a constant fill, so macOS's memory compressor can't shrink them out of the
resident set.

## Readings a redraft may revisit

- **"Than on main"** is read as the merge base of `HEAD` and `origin/main`, the design's comparison for a task, and
  **"no more"** as every one of the change's five readings at or under main's largest of five taken in the same run,
  alternated. A change that holds what main holds reads `PASS` or `INCONCLUSIVE` by chance, never `FAIL`; one that holds
  less reads `PASS`. Main's median or smallest would let an equal program fail by noise.
- Once the change is on main the merge base is `HEAD`, and the test reads main against itself.

## How to run

```sh
npm ci
npm run build --workspaces --if-present
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2332-redraft-4688-b
```

It runs alone (`lane.json`) on a reference Mac: about 10 minutes of idle hubs after the merge base's install and build.
