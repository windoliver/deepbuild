# Blind redraft for #4688 of #408's timing criterion

Criterion `#408.5416e245`: "film.layout's results are equal on macOS and Linux, and 60 cue ends × 40 texts × 200
strokes of 64 segments check in under 50 ms on the reference Mac". The ID is the first 8 hex digits of SHA-256 of that
text, as `scripts/proof-change.mjs` computes it.

Written blind, under #4609's rule: a timing run counts as loaded by the cores the machine left idle over it (`idle`),
never by the one-minute load. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What I read

- Issue #408's body and #4609's body, and this job's requirements.
- `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs), `docs/parallel-proof.md`
  (12a, the table in 3), `AGENTS.md`, `GLOSSARY.md`, `tests/acceptance/1832/README.md` (the line-twin form).
- `docs/canvas-primitives.md`: Film layout (fields, semantics, the Cost line "about 60 cue ends × 40 texts × 200
  strokes in under 50 ms"), Text `text@1`, Path `path@1`.
- At the base, for surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`,
  `idleSince`); `crates/deep-show/src/film_layout.rs` (`film_layout`, `times_of`, `layout_frame`),
  `crates/deep-show/src/verdict.rs` (the row's `timing.check_ms`), `crates/deep-canvas/src/film_layout.rs` (`check`,
  frames equal by data checked once, the crossing rule), `crates/deep-canvas-motion/src/doc.rs` (markers),
  `crates/deep-canvas/src/grammar/time.rs`, `crates/deep-canvas-marks/src/scene.rs` (`text_marks`: a text's origin is
  its `at.pos`), `crates/deep-canvas-marks/src/relations.rs`.
- For form only: `tests/acceptance/405-redraft-ac4/` (the `deep-show run` scenario of a claim and a verdict),
  `tests/acceptance/1163/helpers.ts` (a film's markers and camera), `tests/acceptance/1899/helpers.ts` (top-level
  channels), `tests/acceptance/1406-redraft-4689/README.md`, `tests/acceptance/3694/` (a line twin),
  `tests/acceptance/2365/reads.ts` (`syncBuiltinESMExports`). Nothing is imported from another suite.

## Run

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 CARGO_INCREMENTAL=0 npx vitest run --root tests/acceptance/408-redraft-4688
npx tsc --noEmit -p tests/acceptance/408-redraft-4688
```

`beforeAll` builds `cargo build --locked --release --bin deep-show --no-default-features --features full` (bound 14
min) and copies the binary into a temporary folder. The test then runs seven fresh `deep-show run` processes (30 s bound
each, 4 min in all). It is listed `alone` and `timed` in `lane.json`.

## The surface

`deep-show run` with one scenario line: the working agent's `deep_show` of the film as a whole revision, then the
`verdict` on its claim, whose one requirement is `{"kind": "film.layout"}` (every field at its default, so `at: cues`).
The requirement's row in the verdict gives:

- `result`, and `issues`: each with `code`, `severity`, `text` and `stroke` (for `layout.crossing`), `t` and `ts` in
  flicks, and `fix_ops`;
- `timing.check_ms`: film.layout's own time on the requirement, from the evaluated arrays at its times to its issues
  (the scheduler's evaluation isn't in it). This is the reading judged against 50 ms.

## The film (`helpers.ts` `film`)

A `film` profile document, 1920 × 1080, an orthographic `camera@1` over the whole frame, 7 s at 30 fps:

- **60 cue markers**, `cue-00` … `cue-59`, at 0.1 s … 6.0 s (each a point, so its end is its time): 60 cue ends.
- **40 texts**: `text@1` items `label-<row>-<col>`, 5 rows × 8 columns, `Label <row letter><col letter>` (`Label AA` … `Label EH`: no digit or number word, which the document's
  honest-numbers rule would refuse as `number_unsourced`) at size 24, each at
  `at.pos` = (240·col + 45, 216·row + 88).
- **200 strokes of 64 segments**: `path@1` items, each `M` and 64 `L`s (straight segments, so flattening keeps 64).
  199 `rule-000` … `rule-198` are zigzags across the frame in the four bands between the rows (centre 216·g + 201,
  at most 19 u either side), each at least 50 u from any label's glyphs. The 200th, `sweep`, is a zigzag 1840 u wide
  and 90 u tall, drawn over the labels; channels move it: `at.pos[0]` from 0 to 60 u linearly over 6 s, so no two cue
  ends are equal by evaluated data and each of the 60 is checked; `at.pos[1]`, keyed at each cue end k (0-based), on
  row k mod 10 ÷ 2 (y = 216·row + 93) when k mod 10 is even, and otherwise parked in a band between rows.

The test first checks the document holds 40 texts, 200 strokes all of 64 segments and 60 cues.

## Expected values

On every run, on any platform:

- The agent's show is `presented`; the row is `FAIL`.
- Its errors are exactly 40 `layout.crossing` issues, one per label, each naming the label as `text` and `sweep` (or
  a part of it, `sweep#…`) as `stroke`, with `t` its first cue end and `ts` the six cue ends at which the sweep sits on
  its row: for row r, (2r + 1 + 10m) × 70,560,000 flicks, m = 0 … 5 (0.1 s is 70,560,000 flicks). No other error.
  Each crossing carries `fix_ops`.
- `timing.check_ms` is a finite number ≥ 0 and no longer than the process.
- The issues of all seven runs, and of every verdict in them, are byte-identical (SHA-256 of the canonical JSON, printed with the platform).

Then `judgeLimit({limit: 50, runs, fingerprint, loads, idle})` over the five runs after the warm-up:

- `runs`: each run's `timing.check_ms`.
- `idle`: `idleSince(idleMark())` taken around each whole process. `idleSince` reads nothing under 100 ms, so a first
  process with one verdict is timed, and when it ends under 300 ms the warm-up and the five runs each ask the same
  claim's verdict enough times in one process to last 300 ms (at most 200). Every verdict's row must give the same
  issues, and the run's reading is the largest `timing.check_ms` among them, so the limit is still per check of the
  whole film.
- `loads`: `{start, end}` per run from `os.loadavg()`, which the test file replaces before anything is timed with a
  function returning the cores + 8, followed by `syncBuiltinESMExports()`. The cores' ticks (`os.cpus()`) stay real. So
  the verdict can only come from `idle`.

Verdicts: PASS passes. FAIL fails. BLOCKED throws. INCONCLUSIVE fails the test when the machine is a fit reference Mac
(a reference model, mains power, Low Power Mode off, thermal state nominal, a macOS build), every run's `idle` is
≥ 1000 and the five runs are all within 50 ms or all over it by more than the judge's margin, because then the judge
read the load. Five runs on both sides of the limit skip as `INCONCLUSIVE`, the judge's own word for a mixed set. Any other INCONCLUSIVE skips with a reason starting `INCONCLUSIVE`.

## Twin

`twins/judge-reads-load/lines.json`, named for `#408.5416e245` in `twins.json`: in `scripts/benchmark.mjs`'s
`judgeLimit` it replaces the three lines that read `idle` (one `find` of three lines, which match once) with lines
that read `loads` instead: INCONCLUSIVE when a run's load `start` or `end` is ≥ `cpus().length` (`cpus` is already
imported there), and `idle` ignored. I applied it to a scratch copy and `node --check` passed. On a fit reference Mac
with each run leaving a core or more idle, the planted loads make that judge read INCONCLUSIVE, and the test fails at
`expect.fail` ("it read the load"), after every earlier assertion has passed.

## Readings where the issue leaves a choice

- **"Equal on macOS and Linux".** One run can't see the other platform. Each platform's run asserts the same exact
  expected list, which comes from the film's geometry, not from a platform's reading. Every field compared is an ID
  or an integer count of flicks, with no float that could round differently. If both pass, the two platforms'
  results are equal. Also, all seven runs on one platform must be byte-identical, and the digest is printed so two
  platforms' logs can be compared by hand. On Linux and on any machine that isn't a fit reference Mac, the result
  checks still run in full. Only the timing ends as an `INCONCLUSIVE` skip.
- **"Check in under 50 ms"** is the row's `timing.check_ms` for the whole film (all 60 cue ends), on a release build,
  judged by `judgeLimit` (all five runs within 50 ms). The design's Cost line places it off the UI thread and leaves
  the scheduler's evaluation out, which the binary's own clock does.
- **"60 cue ends"** are 60 cue markers read at their ends (`at: cues`), all distinct by evaluated data, so the check's
  "a run of equal frames is checked once" can't shrink the work.
- **"200 strokes of 64 segments"** are 200 stroked `path@1` items of 64 straight segments. One of them moves so that
  the results are non-trivial and pin every crossing time. The other 199 stay clear of every label, so the work
  includes testing strokes that don't cross.
- **The build.** It is release only, a single build to keep the folder inside the lane's 20 minutes. The result
  checks run on that build too.

## Not covered

- A second platform in the same run. Equality is shown through the shared expected list and the printed digest.
- Overlap, covered and cut results in the timed film. Their fields carry floats (`share`, `by`), and other criteria
  cover them.
