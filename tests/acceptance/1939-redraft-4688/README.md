# Acceptance tests for #1939's time budget (blind redraft 4688)

Written blind for one criterion of issue #1939 ("Light readings on every snapshot: deep_show returns render.exposure's
numbers for the kept subject"), from the issue's body, issue #4609's body (the rule a timing judge follows now), the
design and the export of `main` at `8bb1ff2e8`. The implementing agent doesn't edit these files (AGENTS.md, Proof). A
dispute goes to a blind redraft of this job (design: Dogfooding).

The criterion, `#1939.9c67dc55`:

> The readings add under 20 ms to a render-back at 1936 × 1584 on the reference Mac

## What was read

- Issue #1939 (Scope, Fields, both criteria, Proof) and issue #4609 (a run is loaded when the cores left idle over it
  are under one core's worth; the load decides nothing; a run with no `idle` or under 100 ms reads INCONCLUSIVE).
- `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md` (12a: no result comes from a timed debug build), `AGENTS.md`,
  `GLOSSARY.md`.
- At the export, for surfaces and conventions only: `scripts/benchmark.mjs` (`fingerprint`, `idleMark`, `idleSince`,
  `judgeLimit`, the reference Macs), `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, `benchmarks/canvas.mjs`
  (how a benchmark builds a release binary: `cargo build --locked --release -p <pkg> --bin <bin>`, and how it reads
  `idle` per run), `crates/deep-show/src/hub.rs` (render-back's `pending_light`, the snapshot entry's `light`),
  `crates/deep-show/src/pixels.rs` (`light3d`), `crates/deep-canvas-loop/src/exposure.rs` (`kept_drawn`), and the suites
  `tests/acceptance/2513` (its fixture and kept-open `deep-show run`), `4291-redraft2-merge-base` (idle per run),
  `1015-redraft-4644a` (twins and skips) and `1832`'s README (the line form). Nothing is imported from another suite.

## Run it

```sh
npm ci
npx vitest run tests/acceptance/1939-redraft-4688/
npx tsc -p tests/acceptance/1939-redraft-4688/tsconfig.json
```

The file runs alone (`lane.json`: `alone`, `timed`). It draws on the Mac's GPU. Off a fit reference Mac it skips
before it builds anything, with a message starting `INCONCLUSIVE`.

## The test

| ID | File | Test |
|---|---|---|
| `#1939.9c67dc55` | `budget.test.ts` | `#1939.9c67dc55 the readings add under 20 ms to a render-back at 1936 × 1584 on the reference Mac: …` |

1. **Fit first.** `judgeLimit` is asked, with five zero runs, no load (`{0, 0}` each) and every core idle, whether this
   machine is a fit reference Mac (its own fingerprint check: model, chip, memory, mains power, Low Power Mode off,
   thermal state nominal, a macOS build). Anything but PASS skips `INCONCLUSIVE` before the build.
2. **The release build.** `cargo build --locked --release -p deep-show --bin deep-show` in this checkout (honoring
   `CARGO_TARGET_DIR`; cargo reuses a fresh build), copied to a temporary folder. A failed build fails the test.
3. **The surface.** One `deep-show run` process kept open, one scenario a line. Each scenario mints one document on
   panel `main` and sends alpha's `deep_show` of it as a whole revision at `t: 0s`, `size: [1936, 1584]`,
   `include: ['issues', 'pixels']`.
4. **On and off.** Both documents hold the same scene at 1936 × 1584: an orthographic camera, a black sky, a middle
   grey unlit card 1584/1936 m square, and a hidden (`visible: false`) stand-in card of the same size in the same place.
   "On" keeps the card, so its snapshot carries `light: {clipped, crushed, key_ev}`; "off" keeps the stand-in, which
   draws no px, so there is no subject to read and its snapshot carries none. The camera frames the kept item's bounds,
   the same either way, so both draw one picture. The test asserts each reply is presented with one 1936 × 1584
   snapshot, on with readings and off without, and that the two snapshots have one SHA-256.
5. **Timing.** One warm-up run, then five runs. A run is 20 rounds; each round renders back on and off, alternating
   which goes first, each timed from writing its line to reading its answer. A run's value is the median of the 20
   per-round differences (on less off), in ms, read as 0 if negative (the raw values are printed). Every timed reply is
   checked as in step 4, so every "on" carried readings and every "off" none.
6. **The judge.** `judgeLimit({ limit: 20, runs, fingerprint, loads, idle })` from `scripts/benchmark.mjs`, with
   `idle` from `idleMark()` before each run and `idleSince(mark)` after it, and `loads` read from the pinned
   `os.loadavg` at each run's start and end. FAIL fails. PASS passes. INCONCLUSIVE fails at the assertion on the verdict
   when a second `judgeLimit` call (five zero runs, no load, the five measured `idle` readings) reads PASS: the machine
   is a fit reference Mac and every run left a core or more idle, so the judge must have read the load. Any other
   INCONCLUSIVE (not a reference Mac, a run with under one core idle or unread) skips with a message starting
   `INCONCLUSIVE`.

Expected value: every run under 20 ms (the issue's limit); nothing else is a threshold here.

**Each run lasts well over 100 ms.** A run is 40 render-backs of a 1936 × 1584 3D frame, each a scenario with its
own snapshot PNG, so it runs for seconds.

**The load is pinned.** At the top of `budget.test.ts`, before `scripts/benchmark.mjs` is imported, `os.loadavg` is
replaced with one that reads twice the core count plus one, and `syncBuiltinESMExports()` carries it into the ES
module bindings. `os.cpus()` stays real, so `idleMark`/`idleSince` read the kernel's counters. The machine's own load
is printed beside the run for the Proof. A judge that decides by the load reads INCONCLUSIVE; one that decides by
`idle` doesn't.

The test prints `PROOF #1939` lines: the on and off snapshots, then the verdict, the five runs, each run's idle cores,
the loads the judge was given and the machine's own loads, and the fingerprint.

## Wrong programs

`twins.json` maps `#1939.9c67dc55` to:

| Twin | Edit | Expected |
|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs`, `judgeLimit`: the three lines that read `idle` are replaced by lines that call a run loaded when its one-minute load at start or end is at or above `cpus().length`, ignoring `idle` | On a fit reference Mac the fit probe (no load) reads PASS and the timed verdict (load pinned above the cores) reads INCONCLUSIVE, so the test fails at its assertion on the verdict |

## Readings where the issue leaves a choice

- **"The readings add … to a render-back"** is on against off in one process: the same picture rendered back with the
  readings (the camera keeps the drawn card) and without them (it keeps a hidden stand-in, so the readings find no
  subject). Off still computes the kept set and looks it up in the frame's picks before it finds nothing, so the
  difference slightly undercounts that lookup; the GPU reduction and its readback, the readings' work, are all on the
  "on" side.
- **"At 1936 × 1584"** is the request's `size` and the document's own size.
- **"On the reference Mac"** is `judgeLimit`'s own list and conditions; on a fit one, a verdict is PASS or FAIL unless
  a run left under one core idle.
- **The build** is the default feature set of `deep-show` (`full`), as the benchmarks build it, for release.

## Wall time

About 2 to 4 minutes on a reference Mac with a warm release build (242 render-backs, a few hundred ms each). A cold
release build of `deep-show` adds its build time, which this job can't measure; the build is bounded at 15 minutes and
the test at 19, so a cold build on a busy machine can overrun the folder's budget. Off a reference Mac the file takes
a few seconds.

## Not tested

Nothing else of the criterion is left out. The issue's first criterion (the readings equal render.exposure's) is not
this job's.
