# Acceptance tests for #5213: the sidebar's project label draws over the last Needs you row

Written first and blind, at base commit `14e7fcca3` (main, Merge pull request #5211; `e612e94c4`, the base named for this job, holds the same `crates/deep-app`, `packages/hub`, `packages/cli` and suites 16 and 1806), from issue #5213 (its problem, Scope,
two acceptance criteria and Proof), the base and #1844's AC3 pictures it cites, before any implementation. The
implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). `TASTE.json` is the one file here a person's call changes.

## What was read

- Issue #5213. `node scripts/design-section.mjs --issue 5213` prints nothing: the issue links no design section. The
  reference window is `docs/technical-design.md`'s (1512 × 982 points at 2×, light theme).
- #1844's AC3 pictures at `2eee21045`: `docs/evidence/1844/receipt-after-answer.png` and `card-after-refused-send.png`.
  Five rows under Needs you (two choice asks, three asks the hub's own doctor raised in the test's fresh home), and
  "shop" drawn over the fifth.
- At the base: `crates/deep-app/src/{list.rs,rows.rs,views.rs,plain.rs}`, `packages/hub/src/{doctor-tasks.ts,inbox.ts}`,
  the suites `1806` (whose worlds, builds, app driver and probe this suite imports, not copies), `16`, `1461` (the list's
  ids: `heading:<project>`, a row per open ask identified by its handle) and #1844's on its branch (its `shown.test.ts` and
  `TASTE.json`, whose pattern AC2 follows).

## How to run

With Node 24.22 and cargo first on `PATH`, the workspaces built, Xcode's command line tools (`swiftc`), on macOS, in a
logged-in, unlocked session whose test runner has Accessibility (and Screen Recording, for `shown.test.ts`):

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5213 --no-file-parallelism --testTimeout=600000
DA5213_SCREENS=<dir> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5213 shown --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5213/tsconfig.json
```

- **Builds.** `tests/acceptance/1806/helpers.ts`'s: one `scripts/throttle.mjs build` grant when a binary is older than a
  Rust source, `deep-hook` into the checkout's target, `deep-drive` and `deep-app --features env-plants,test-confirm,
  test-secrets` copied to `$TMPDIR/da1806-bin-<uid>-<8 hex of the checkout's path>/`, then both plain. `CARGO_TARGET_DIR`
  is honored.
- **Folders and processes.** Every HOME is a temp folder (#16's `makeHome`). Nothing touches the real `~/.deepbuild`.
  Only what a test started is stopped, by PID. No network, no model.
- **Lanes.** `lane.json`: alone, since the real window shares the screen; all three files are slow.
- Vitest writes `tests/acceptance/5213/node_modules/.vite/` under `--root`; delete it before committing.

## The surface

The real `deep-app` on a real hub in a temp home (#1806's `world` and `App.launch`), placed at the reference window in the
light theme and read from outside its process by `tests/acceptance/1806/probe.swift` as an assistive client reads it. In
the node identified `list`: each Needs you row is a node identified by its ask's handle (`ask:<ULID>`), the project label
the node identified `heading:shop`. A frame is the node's `AXPosition` and `AXSize`; two frames overlap when they cross by
more than half a point both ways. The record beside it is `deep inbox --json`, the hub's list of open asks.

Each world raises its asks through the real record and asks core, as #1806's does: for each, a session in the git folder
`shop` with its task's title, then a choice ask (`deep_ask.choice`, due in two days). The hub's doctor adds its own asks
in a fresh home (`packages/hub/src/doctor-tasks.ts`; three in #1844's pictures, two "DeepB…" and one "Claude…"); they
are Needs you rows too, so a world with `n` raised asks has `n` plus the doctor's rows, and the check covers every one of
them.

A missing row or label is never a pass: if the list never draws every raised ask's row and `heading:shop` with a frame, or
drops one while it settles, or the record holds an open ask the settled list doesn't draw, the test stops `BLOCKED: …`.

### Plant

Selected by `DEEP_HUB_PLANT=projects-at-fixed-height` and read through `deep_app::plain::planted` in the `env-plants`
build above. None exists on the base; the implementer adds it.

| Plant | Criterion | The wrong program | Must fail naming |
|---|---|---|---|
| `projects-at-fixed-height` | AC1 | the projects under Needs you (their headings and rows) are placed at a fixed height, whatever Needs you holds, one that the rows of eight asks reach | the overlapping Needs you row |

The twin first holds the app without the plant to the same check on the same world, so a program that already overlaps
can't make its plant look caught (it reads INCONCLUSIVE then, never a pass); a plant that does nothing fails it.

## Criterion to tests

IDs are `#5213.<first 8 hex of SHA-256 of the criterion's text, whitespace collapsed>` (`scripts/proof-change.mjs`).

| Criterion | ID | Test | What it checks |
|---|---|---|---|
| AC1 no Needs you row overlaps the project label, 1 to 8 asks | `#5213.1361a177` | `overlap.test.ts` | for 1, 2, … 8 raised asks, one world and one launch each: from the moment the list draws every raised row and the label, every read for 20 s and then until the list draws every open ask in the record, no Needs you row's frame overlaps `heading:shop`'s; each overlap is named by the row's name and handle, the count of rows and the label's frame |
| AC1's planted twin | `#5213.1361a177` | `twin.test.ts` | eight raised asks: the clean app reads no overlap, then the app with `projects-at-fixed-height` reads at least one, each naming its row |
| AC2 Shown to you | `#5213.da0ee4f9` | `shown.test.ts`, `TASTE.json` | five raised asks, the list drawn with their rows and the label and 20 s settled, the window pictured to `sidebar-five-asks.png`; judged only by `TASTE.json`'s verdict on exactly the files the run wrote, by SHA-256, INCONCLUSIVE until it is recorded |

None of the three has run yet, on the base or anywhere: this job's hour passed waiting for build and test grants
(`BASE-RUN.txt`). So whether the base's accessibility frames overlap, as #1844's pictures show its pixels do, is not read;
the first run on the merge base settles it.

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **"1 to 8 asks in Needs you"** is read as 1 to 8 asks the world raises; the doctor's own asks in a fresh home are
   Needs you rows beside them, so the rows the check covers run from 1 + the doctor's to 8 + the doctor's. A world with
   fewer rows than the doctor raises can't be made without leaving #1806's world.
2. **"the project label below it"** is the project's heading node, `heading:shop` (#1461's id), the only project, every
   session being in `shop`.
3. **The moment** is every read from the first one that holds the world's rows and the label, for 20 s, so the doctor's
   asks landing while the app runs are read too, and then until the list holds every open ask the record does.
4. **"Shown to you … attached to the PR"** no test can see; the screenshot is the whole window, which holds the sidebar,
   and "five asks open" is five raised asks, the doctor's beside them.

## Scope the criteria don't cover

Nothing here judges the list's scroll, a narrow window, the dark theme, or rows past the window's foot.

## Files

`helpers.ts` (IDs, the plant, the worlds' asks, the sidebar's reading and the overlap check), `overlap.test.ts` (AC1),
`twin.test.ts` (AC1's plant), `shown.test.ts` (AC2), `TASTE.json`, `lane.json`, `tsconfig.json`, `BASE-RUN.txt`.
