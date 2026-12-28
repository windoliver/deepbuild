# Acceptance tests for #459, part A: the oracle lane and its runners

Written blind, from issue #459 ("Oracle lanes: outside renderers through private runners, the oracle contract,
reference formulas and seven fixtures"), the design sections it links and base commit `fe5c2e690b`, by a job that
never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

This folder holds part A: criteria 1, 3, 6, 8, 9, 10, 11, 12 and 17. Part B (fixtures, formulas, lights and the scan:
criteria 2, 4, 5, 7, 13, 14, 15 and 16) is `tests/acceptance/459-fixtures/`, written by another blind job.

## What was read

- The issue: Scope, the 17 acceptance criteria, Proof.
- `node scripts/design-section.mjs --issue 459`: How we know version 0 works (The canvas parity suite and the
  paragraphs after it) and What's decided (Outside renderers as local test oracles; Oracle lanes).
- The owner's surface brief for this job: the oracle lane's suite entry, an oracle fixture's row, the files-in-and-out
  protocol (`request.json`, `result.json`, frame files), the verdict codes the lane reads, comparisons and their
  real-time column, qualification by the light fixtures, the oracle cache, asks, never must-pass, the release report
  and the planted programs.
- At the base, for surfaces only: `scripts/parity-suite.mjs`, `scripts/parity-runner.mjs` (how it finds `deep-show`
  under `CARGO_TARGET_DIR`), `scripts/parity-suite.json`, `scripts/fixture-scan.mjs`, and
  `tests/acceptance/458/suite/` (README, `helpers.ts`, `fixtures/stub-runner.mjs`). These tests import that
  `helpers.ts` read only (`runLane`, `report`, `promote`, `list`, `rowOf`, `entryOf`, `failed`, `none`, `failsNaming`).
- A scene document of the repo (`crates/deep-gpu-layer/fixtures/parity/relation/lights-add.json`) for the shape of
  our documents: `items` keyed by ID, each with `order`, `kind`, `params`, `at.pos` (Y up) and a `material` item.

## Criteria

| Criterion | ID | Tests |
|---|---|---|
| AC1 lanes only through private runners; a missing tool or runner BLOCKED with one ask, answered once; never must-pass; outputs never committed | `#459.e12e962c` | `blocked.test.ts` (2) |
| AC3 settings differ, time limit on, samples short: INCONCLUSIVE; runner version and effective setting miss the cache, unchanged hits | `#459.06685e86` | `inconclusive.test.ts` (2) |
| AC6 a FAIL whose runner is then removed stays FAIL in the report and fails the bar until a run passes or a waiver | `#459.5e5f8154` | `release.test.ts` (2) |
| AC8 startup file, add-on, color config digest, traceback after exit 0, stale output: BLOCKED naming the cause; config digest and add-ons miss the cache; planted `trusts_exit_zero` | `#459.3531c6c0` | `hermetic.test.ts` (2 + twin) |
| AC9 one substituted lobe on one item: that item's color comparison INCONCLUSIVE naming it, other comparisons keep their verdicts | `#459.6914c989` | `translation.test.ts` (1) |
| AC10 strict stop BLOCKED with one ask naming item and field; a planted runner that drops the field fails naming it; translation record and the cache | `#459.cf02fed8` | `translation.test.ts` (2) |
| AC11 "0.01 past the outside real-time path" and "0.20 past"; planted `report_ours_only` | `#459.94728e5c` | `realtime.test.ts` (1 + twin) |
| AC12 "no real-time reference", never 0; real-time and offline effective settings differ: INCONCLUSIVE naming the setting | `#459.766e1bc9` | `realtime.test.ts` (2) |
| AC17 a view transform named `agx` with another digest: display comparison BLOCKED naming both digests, final compares; planted `transforms_by_name` | `#459.4f0d9bc6` | `view-transform.test.ts` (1 + twin) |

`twins.json` lists the three planted programs (`--planted <name>` on `run oracle`). AC10's planted runner, which
drops the field and exits 0, is a stub tool of the test (`outside-2`), so it isn't a planted program.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/459 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/459/tsconfig.json
```

Every test writes into its own temporary folder (a suite file, a store, documents and stub runners) and deletes it.
No GPU, no outside tool and no network. `view-transform.test.ts` builds `deep-show` with
`scripts/lease cargo build --locked -p deep-show` (the final comparison's tone map runs there) and expects the lane to
find it where `scripts/parity-runner.mjs` does, under `CARGO_TARGET_DIR` or `target/`. `BASE-FAILURE.txt` is the run at
the base: every test fails because `scripts/oracle-lane.mjs`, or the shipped suite's oracle lane, is missing.

## The world

A world is a temporary folder: `suite.json`, `store/`, `docs/` and `runners/`. Its suite has one lane,
`lanes.oracle = {runner: ["node", "scripts/oracle-lane.mjs"], ours: [node, runners/ours.mjs], tools: {<tool>:
{runner: runners/<tool>.mjs, kind: "outside"}}}`, and fixtures written as the brief's oracle fixture rows. Each
runner is a copy of `fixtures/stub-runner.mjs` laid as an executable, so removing the file removes the runner. Every
world holds three light fixtures (`lightFixtures()`) so the tool qualifies in the same run; the tests read
`oracle.tools.<tool>` of each row through `toolOf`, `toolRow` and `comparisonOf`.

## Surfaces this job chose (beyond the brief)

All of these are this job's, marked here so a dispute can name them:

1. **The stub's plan.** A stub runner reads `<runner>.plan.json` beside it: `{tool, runner, default: Fault, fixtures:
   {<fixture name>: Fault}}`, the fixture's fault over the default, and appends `{fixture, variant, mode}` to
   `<plan>.log`. A `Fault` may set `missing`, `startup_file`, `addons`, `color_config`, `render_color_config` (the digest
   reported in render mode only), `effective` (over the request's settings), `time_limit`, `completed`, `realtime`
   (`null`: no real-time renderer; else `{effective, add}` over the offline one), `add` and `scale` (per pass, a number or
   `{item: number}`), `view_transform`, `inexact` (`{item, field, used, touches}`), `drop` (`{item, field}`), `traceback`
   (stderr holds a traceback after a render, exit 0) and `stale` (frame files dated 2000-01-01; `result.json` fresh).
2. **The stub's frames.** The `mark.*` items of the document split the frame's columns in document order; each pixel
   of `base_color`, `display` and `scene_linear` is its item's material `base_color` × `scale` + `add`; `direct` is the
   illuminance under each light (point and spot `power / 4πh²`, sun `illuminance`, rect the analytic corner sum at its
   height); `object_id` comes from the request's `ids`.
3. **The world's light fixtures** are named as the shipped ones (`parity/oracle/light-point-sun`, `light-spot`,
   `light-rect`) but carry this job's documents and probes (`point-1m` 1 lx, `sun-1m` 100 lx, `spot-1m` 1 lx,
   `rect-0.5-1m` 235.1 lx), no comparisons, and a twin each that doubles the light. The tests assume the lane knows
   light fixtures by their `probes` and that these qualify a tool.
4. **Twin and probe paths** are RFC 6901 JSON pointers with a leading `/` (`/items/lamp/params/power`).
5. **`touches`** is the string `"color"`.
6. **AC3** names `bounces` as the setting that differs, and `samples_short`'s reason must hold both 37 and 64.
   **AC8**: `startup_file`'s reason holds the path and `addons`' the add-on's name; a run whose result can't count
   reports no comparison with a PASS or FAIL verdict; the add-on change's run still reads `cache` and `key`.
7. **AC6** reads "the reason names the earlier failure" as holding the earlier run's commit or its row's reason, and
   applies the waiver through a run after it is added, then the report.
8. **AC10's ask** names the item and field anywhere in the ask object.
9. **AC17's final comparison** reads PASS at score 0: both sides' `scene_linear` is 100, which our AgX takes to 1.
10. **Commits and clock.** Each run gets its own commit ID and a `--now` from 2026-03-02 on, an hour apart.
