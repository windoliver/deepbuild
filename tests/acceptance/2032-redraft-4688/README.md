# #2032's budget, redrafted blind for #4609: 16 lights and 4,096 occluder segments, judged on each run's idle cores

Written blind from issue #2032 (its body, with the note that the budget moved to #2844 and keeps its tag), issue #4609
(the rule a timing judge follows now) and the export of `main` at `8bb1ff2e8`. The issue's own test folders were not
in the export and were not looked for. No implementation file was read for an expected value.

## Criterion to test

| ID | Criterion | Test |
|---|---|---|
| `#2032.1a4ae9f6` | Budget, on the reference Mac in the local preflight: 16 lights and 4,096 occluder segments at 1920 × 1080 cost under 2 ms of GPU time a frame (a target, to be measured) | `budget.test.ts`, one test named `AC8 #2032.1a4ae9f6 16 lights and 4,096 occluder segments at 1920 × 1080 cost under 2 ms of GPU time a frame, on the reference Mac, judged on each run's idle cores` |

Expected value: every one of five runs' cost at or under 2 ms of GPU time a frame (`judgeLimit` PASS). The base
is reported (in #2844's README) at 2.82 to 2.85 ms on the reference Mac at rest, so this test is expected to FAIL
at the base on a fit reference Mac, and to pass once the shadow pass meets the budget.

## What the test does

1. **The scene, on any machine.** A 1920 × 1080 document: the group `lamps` lit with ambient 0.25 and 16 lights, 15
   point lights on a 4 × 4 grid of cell corners (one place left out; range 420, energy 0.4, roles `ground`, `accent`,
   `focus` in turn) and a sun at 30° (energy 0.3); a white floor over the whole document; 64 closed `path@1` outlines
   with `occlude: true`, one at the centre of each cell of an 8 × 8 grid, each of 64 straight corners (64 segments, `M`,
   63 `L`, `Z`), so 4,096 occluder segments with no curve to flatten; and a small rect outside the group moving across
   the frame by a keyed channel, so every frame is drawn anew. The test first asserts those counts.
2. **The build.** On macOS only: `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, as
   `benchmarks/canvas.mjs` builds it, and `<CARGO_TARGET_DIR or target>/release/deep-gpu` copied out. A debug build is
   never timed. Off macOS the test skips `INCONCLUSIVE` (the GPU layer draws on Metal); so does an
   `unsupported_platform` answer. A failed build fails the test.
3. **Warm-up, unjudged.** One `deep-gpu run` process plays three `film2d` films of 120 frames at 60 fps with `hash`:
   the shadowed scene, the same scene with the group's `light` removed and no `occlude` ("unlit"), and the lit scene
   with no `occlude` ("unshadowed"). It asserts that the shadowed first frame differs from both, so the run measures
   lights that draw and occluders that cast shadows. Its medians are printed.
4. **Five timed runs.** Each is one `deep-gpu run` process playing the shadowed and the unlit film side by side
   (order swapped every other run). A run's cost is the median `gpu_ms` of the shadowed film's 120 frames less the
   unlit film's, floored at 0: what the 16 lights and the 4,096 occluder segments add to a frame's GPU time.
5. **The judge.** `judgeLimit` from `scripts/benchmark.mjs`, imported, never copied, with `limit` 2, the five costs,
   `fingerprint()`, `loads` and `idle`.

### Each run's idle reading spans well over 100 ms

`idleMark()` is taken just before each timed run's `deep-gpu` process starts and `idleSince(mark)` just after it ends,
so the reading spans the whole process: its start, the Metal device and window, and 240 frames at 1920 × 1080, each
hashed. That is seconds on a reference Mac, not tens of ms. A run that still read null would make the judge
INCONCLUSIVE and the test skip; it can't pass.

### The load is pinned

At the top of the test file, before `scripts/benchmark.mjs` is imported (it is imported dynamically in the test), the
CommonJS `node:os` object's `loadavg` is replaced by one that reads `2 × cores + 1` for every average, and
`module.syncBuiltinESMExports()` carries it to every ES import of `loadavg`. `os.cpus()` is not touched, so the cores'
ticks `idleSince` reads stay real. Each run's `loads` entry is read from that pinned `loadavg` at the run's start and
end, so the deciding `judgeLimit` call always sees a load above the core count.

### Verdicts

- `FAIL` fails the test at `expect(verdict.status).not.toBe('FAIL')`.
- `PASS` passes.
- Anything else: the test asks `judgeLimit` once more with the same runs, fingerprint and `idle`, and `loads` of 0 at
  every start and end (the control). If the control is not INCONCLUSIVE, the judge itself found the machine a fit
  reference Mac with every run's idle at one core or more and the runs decisive, and only the load differs: the test
  fails at `expect(verdict.status).toBe(control.status)`, "the judge read the one-minute load". If the control is
  INCONCLUSIVE too (not a reference Mac, mains, Low Power Mode, thermal state, a run with idle under 1000 or unread,
  or five runs neither all within nor all over the limit by the margin), the test skips with a message starting
  `INCONCLUSIVE`, the readings and both reasons printed.

## Wrong program

| Twin | Edit | Where the test fails |
|---|---|---|
| `twins/decides-by-load` | `scripts/benchmark.mjs`: `judgeLimit` takes `idle: _idle` and ignores it; in place of the idle check it reads `cpus().length` and calls a run loaded when its load at start or end is at or above the core count (or the loads are missing) | On a fit reference Mac with decisive runs: the pinned load makes the verdict INCONCLUSIVE while the control (load 0) reads FAIL at the base or PASS once the budget holds, so the test fails at `expect(verdict.status).toBe(control.status)` |

The twin's two `find` blocks each match once in the export's `scripts/benchmark.mjs`; the edited file passes
`node --check`. Off a reference Mac, or with five indecisive runs, the twin and the right program both skip
INCONCLUSIVE: the twin is shown failing only where the budget can be judged.

## Run it

```sh
npm ci   # once
npx vitest run tests/acceptance/2032-redraft-4688/
npx tsc -p tests/acceptance/2032-redraft-4688 --noEmit
```

On a reference Mac at rest, on mains power, through the timed lane (`lane.json`: alone, timed).

**Wall time, estimated, not measured:** the release build of `deep-gpu-layer` is the bulk, a few minutes cold and
seconds warm; the warm-up and five runs are six processes of two or three 2 s films, about a minute. Well under 18
minutes on a reference Mac with a warm or moderately cold target. The build hook's cap is 15 minutes, the test's 8.

## Readings where the issue leaves a choice

- **"Cost … of GPU time a frame"** is the cost the lights and occluders add: the shadowed scene's median `gpu_ms`
  less the same scene with no `light` and no `occlude`, as #2031's own light budget read its lights' cost. The walls
  are drawn as filled paths on both sides, so their fills are not counted; the lights, the ambient term and the
  shadow pass are.
- **"16 lights"** is 15 point lights and one sun, so both kinds the issue adds are in the timed pass. A sun's shadows
  run to the group's bounds, the longest a shadow gets.
- **"4,096 occluder segments"** is exactly the cap: 64 outlines × 64 straight segments, every outline closed with
  `Z`. Outlines are star-shaped round their centres (radius 24 to 44 u, five lobes), so none crosses itself, and no
  light stands inside one.
- **The frame's GPU time** is `film2d`'s per-frame `gpu_ms` on the release `deep-gpu`, the median of 120 frames per
  run, as the base's other 2D budgets read it.
- **"in the local preflight"** is read, as the design's budget windows read it, as the reference Mac and the
  timing judge; this file does not register a `benchmarks/budgets.json` task.

## What this does not prove

- Nothing on a machine other than a reference Mac: there the test only skips INCONCLUSIVE.
- Where the time goes inside the pass, or any budget other than this one.
- That 4,096 segments are accepted and 4,097 refused (another criterion of #2032).

## What was read

`inputs/issue-2032.md`, `inputs/issue-4609.md`, `inputs/criteria.md`; in the export: `AGENTS.md`,
`docs/technical-design.md` (budget and proof sections), `docs/parallel-proof.md` 12a, `docs/canvas-primitives.md`
(Path `path@1`, Frame and group), `scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`, `fingerprint`),
`scripts/loads-lint.mjs`, `benchmarks/canvas.mjs` and `benchmarks/cities.mjs` (the release build, `film2d`/`gpu_ms`
readings), `crates/deep-gpu-layer/src/film.rs` (what `gpu_ms` holds), `crates/deep-canvas-marks/src/light.rs` (a sun
light's field names), and for conventions `tests/acceptance/2031/`, `467/helpers.ts`, `2844/`, `2844-redraft-moving/`,
`4291-redraft-4609/`, `262-redraft-1830/`, `1832/README.md` (the line form). Nothing was built or run except
`node --check` on the twin's edited copy of `scripts/benchmark.mjs`.
