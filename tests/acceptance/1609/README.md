# Acceptance tests for #1609: frame pacing's live check, late frames on the shipped journeys, measured on the reference Mac

Written first, blind, from issue #1609's body (Scope, its ten acceptance criteria, Proof, Depends on; no comments), the design
and the base commit `1c55869618`, by a job that never saw an implementation; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

What was read: `AGENTS.md`; the issue; `node scripts/design-section.mjs --issue 1609` (Replica; Numbers version 0 has to
hold, with the reference Macs and the timing rule: five runs after warm-up, PASS when all are within, FAIL when all are over
by more than the margin, the larger of 5% and the spread); the owner's surface brief for this job (the base's facts and the
lane's output contract); for layout only, `tests/acceptance/1427/` (README, helpers.ts, ac7-shipped.test.ts) and
`tests/acceptance/1808/` (README, helpers.ts: `realAppAccess`, how a suite says BLOCKED); at the base, `scripts/lease`,
`scripts/throttle.mjs` (its table lives under the real home whatever HOME says), the `motion` lane in `scripts/lanes.mjs`,
`benchmarks/canvas.mjs`'s efficiency-bar note.

## Criteria

IDs are `#1609.` and the first 8 hex digits of the SHA-256 of the checkbox's text, `- [ ] ` dropped, trimmed, whitespace
collapsed. Every test's name starts with `AC<n> #1609.<id>`, n the checkbox's place in the issue.

| AC | ID | Criterion, short | Tests | Planted twin |
|---|---|---|---|---|
| 1 | `#1609.9c699f82` | a planted 30 ms row stall fails the scroll journey, naming the step and the count | `ac1-row-stall.test.ts`: plain scroll-list meets its budget; planted stall FAILs | `row-draw-stall` |
| 2 | `#1609.efc23d0f` | a run above the load threshold reads INCONCLUSIVE, naming the load | `ac2-load.test.ts`: the planted stall over an idle floor above the cores reads INCONCLUSIVE naming idle cores, cores and load; with an idle floor of 0 it FAILs | none named |
| 3 | `#1609.93ecc316` | each shipped journey has a pacing budget; one without fails the lane, naming it | `ac3-budgets.test.ts`: every shipped journey has a reference budget and #1427's three run against theirs; needs-you with its budget removed FAILs the lane by name | none named |
| 4 | `#1609.3937746a` | the lane's frame times match the OS frame tool's trace within one frame | `ac4-os-trace.test.ts`: trace mode on scroll-list | none named |
| 5 | `#1609.15aa2567` | the busy live-turn journey stays within its own budget; a planted live-priority recompute fails, naming the work and the frames | `ac5-busy.test.ts` | `recompute-at-live-priority` |
| 6 | `#1609.a97247eb` | on the floor Mac each shipped journey meets a floor budget; no floor result reads INCONCLUSIVE at release | `ac6-floor-journeys.test.ts`: floor run (BLOCKED off a floor Mac); the bar with one journey missing from a floor report, and with no floor report | none named |
| 7 | `#1609.4d1b2a6d` | the showpiece holds its class's frame time on the floor Mac at the ladder's rung, naming rung and reason; a ladder pinned to the top fails, naming the late frames | `ac7-showpiece.test.ts` (both BLOCKED off a floor Mac) | `ladder-pinned-top` |
| 8 | `#1609.eb3c6503` | no frame after the first settled frame creates a pipeline; a renderer compiling on first use fails, naming the pipeline and the frame | `ac8-pipelines.test.ts`: floor run (BLOCKED off a floor Mac); plain and planted open-session on this Mac | `compiles-on-first-use` |
| 9 | `#1609.a3efb3cb` | with no floor Mac the floor lane is BLOCKED with one unblock ask; a reference Mac never stands in; a planted lane that accepts one fails, naming the machine | `ac9-floor-blocked.test.ts`: floor BLOCKED with one ask; the bar fails a floor report taken on this Mac, naming its model; the plant | `floor-takes-reference` |
| 10 | `#1609.9b7f41d5` | the release bar lists every shipped demo with its floor run; one without reads INCONCLUSIVE, naming it | `ac10-demos.test.ts` | none named |

## Run them

```sh
npm ci --ignore-scripts
npx tsc -p tests/acceptance/1609/tsconfig.json
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1609 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

macOS on a reference Mac, with the screen unlocked and Accessibility granted to the process the tests run under. Each file that
runs the app first builds it once, under `scripts/lease`: `cargo build --locked -p deep-app --bin deep-app --features
env-plants,frame-log` into `$CARGO_TARGET_DIR` (or `target/`), then `npm run build --workspaces`. Bar-mode runs build nothing.
The tests never drive the app: each runs `node scripts/pacing.mjs <mode> ... --app <target>/debug/deep-app` and reads the
report on the last line of its stdout. The lane takes its own timed grant inside the run. The suite runs in the `alone` block
(`lane.json`).

What reads what, on this machine:

- Under load (the usual state), every reference-mode judgement against a budget reads INCONCLUSIVE, and the test fails
  `INCONCLUSIVE: <the journey's why>`, never passes. The exceptions are the claims the contract makes on any machine: a missing
  budget (AC3), a pipeline after the first settled frame (AC8's twin), the load gate itself (AC2) and the floor gate (AC9).
- No floor Mac is reachable, so AC6's floor run, both AC7 tests and AC8's floor run fail `BLOCKED: no floor Mac is leased`.
- With Accessibility missing or the screen locked, the lane reads BLOCKED naming which, and so does the test.

## Surfaces this job invented beyond the owner's brief (mine, each a place the implementer may disagree)

1. The lane runs with its own `HOME` (`<tmp>/home`), `CARGO_HOME` and `RUSTUP_HOME` set to the real ones unless given, every
   `GIT_*` variable and every variable with `PLANT` in its name removed, and `--app` naming the build above.
2. A late frame's `ms` is how far it is past its vsync and is over 1.5 refresh intervals (`ms > 1.5 × refresh_ms`).
3. A run's `late_per_s` is its `late` over its `motion_s`, within 2%.
4. A stall FAIL's `why` contains a step's name (`scroll down` or `scroll up`) and a count of late frames that the report holds:
   the list's length, a run's `late`, their sum, or a step's count.
5. A load INCONCLUSIVE's `why` contains the words idle and load and the numbers: the cores exactly, the 1-minute load and an
   idle-core figure each within 0.51 (any rounding). `load.load_1m` lies between half the lower and twice the higher of this
   Mac's 1-minute loads read before and after the run (plus or minus 1). `--idle-floor 0` turns the load gate off.
6. `--idle-floor` above the core count forces the load gate: no run can have more idle cores than cores.
7. The busy journey's `work` names match `/recompute/i`, `/wiki/i` and `/playtest/i`, one each; a background priority matches
   `/background/i`; `during` holds names from `work`; the planted FAIL's `why` contains the recompute's work name and the number
   of one of its late frames.
8. The trace: `tool` matches `/hud/i`; `intervals_lane` and `intervals_os` come aligned by index; `max_diff_ms` is the worst
   aligned difference within 0.01 ms; at least 30 aligned intervals; the OS intervals are not equal to the lane's.
9. The showpiece is the piece whose `name` matches `/showpiece/i`; floor budgets are keyed by the piece's name; the pinned
   ladder's FAIL `why` matches `/late/i` and holds a number.
10. A journey's `pipelines` lists only the pipelines created after its first settled frame (empty when none). In
    `open-session` those fall in its one step, `press row`, and the FAIL's `why` contains one's label and its frame number.
11. Floor mode honours `--journeys` (the twin of AC9 runs only scroll-list to keep it short).
12. The BLOCKED floor report runs no journey (no `runs`) and judges no piece PASS or FAIL; its ask's `what` matches
    `/floor Mac/i` and `/lease/i`.
13. The lane's top-level `why` names the journey with no budget (AC3) and the machine's model (AC9).
14. The bar judges a floor report by its machine: one whose `machine.model` is this reference Mac's FAILs even when it says
    `floor: true` (a planted lane's report would). The floor Mac is the one the design names in "Numbers version 0 has to
    hold": the first sentence there that says "floor Mac" and then gives a model identifier (`MacBookAir10,1` form), a chip
    (`M1`) and a memory (`8 GB`). The fixture floor reports carry that model, `Apple M1`, that memory, `floor: true`,
    `reference: false`, and a `pacing.report@1` floor report's shape with PASS journeys and pieces; the bar takes each
    journey's claim from it.
15. A `--floor-report` path with no file reads every shipped journey INCONCLUSIVE; `bar.journeys` lists exactly the seven
    shipped journeys; `bar.demos` lists each demo of `--demos` once, keyed by `issue` and `name`, a demo with a floor report
    reading that report's claim. The fixture demos are issues 90001 and 90002.
16. "Just above the measured value": the ceiling is at least the highest run's value and at most 1.25 times it plus a slack of
    0.5 late frames a second, or one refresh interval for the longest frame.
17. A lane run past 50 minutes is stopped by its own process group and the test reads INCONCLUSIVE.

## Ambiguities this job resolved

1. **#1427's list.** Read as its three journeys (`needs-you`, `session`, `project`) for the live run; budgets are required for
   all seven shipped journeys, the issue's own among them.
2. **A missing budget under load or without Accessibility.** Read as FAIL regardless: the contract judges it before the load.
3. **AC8 is stated on the floor Mac**, but the contract says a pipeline after the first settled frame fails on any machine, so
   the twin runs on this Mac in reference mode, beside an unplanted run that must create none; the floor run is BLOCKED here.
4. **AC9's "a planted lane that accepts one fails, naming the machine"**: the FAIL is the floor lane's own claim. The bar's
   refusal of a reference Mac's floor report is a second test, for "a run on a reference Mac never stands in for it".
5. **AC5's "stays within its own late-frame budget"**: the journey PASSes and every run's `late_per_s` is at or under its own
   entry's ceiling.
6. **AC2's twin of sorts**: the issue names none; the same planted stall reading FAIL at an idle floor of 0 shows the load
   alone made the first run INCONCLUSIVE.
