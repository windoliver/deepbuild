# Acceptance tests for #5708: the device's kept modules, layouts and pipelines are bounded

Written first, blind, by a job that saw only issue #5708 (its Background, Scope and three criteria), the design section
it links (`node scripts/design-section.mjs --issue 5708`: Compile, validate and cache in `docs/canvas-primitives.md`)
and the base commit `d4164943b0` (main). No implementation existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job. This is the second redraft, after the dispute that a
holder dropping its newest entry never evicts document 0, so document 0's second open alone can't fail it.

Read at the base for surfaces only: `crates/deep-gpu/src/counted.rs` (`Wgpu`, its `Kept` with five unbounded maps,
`Counts` and `Reading.pipelines`), `crates/deep-canvas/src/gauge.rs` (#3526's `Gauge` and `Kept` holders with an entry
and a byte bound, named `Type::field` as `Memo::ies` and `Store::textures` are), `crates/deep-gpu/src/footprint.rs` (a
reading lists every gauge a holder used, with its bound, and `over()`), `scripts/cache-lint.mjs`,
`crates/deep-gpu-layer/src/main.rs` and `calls.rs` (`deep-gpu run` and its JSON calls), `view3d_args.rs` (a stored
document drawn, `frames[].pixel_hash`), `envelope/opens.rs` (`envelope_opens`: #1903's first frame wait, each open's
`pipelines` read from the device's `Counts`), `crates/deep-show/src/hub.rs` (deep-show's `footprint` call), and the
suites `tests/acceptance/3526/` (show-helpers.ts `runGpu`, show-ac5-holders.test.ts, README, lane.json, twins.json),
`tests/acceptance/1903/` (first-frame.test.ts) and `tests/acceptance/4681/` (a `gpu.pass@1` in `view3d` and a payload's
shape).

## Run them

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- node_modules/.bin/vitest run --root tests/acceptance/5708 --no-file-parallelism --testTimeout=3600000 --hookTimeout=7200000
npx tsc -p tests/acceptance/5708/tsconfig.json
```

Each file first builds `cargo build --locked --bin deep-gpu` through `scripts/lease` (dev profile, `CARGO_INCREMENTAL=0`
and `CARGO_PROFILE_DEV_DEBUG=0` unless set), copies the binary out of `target/debug` (or `$CARGO_TARGET_DIR/debug`) and
fails each test if the build failed. Every run is `deep-gpu run` on this machine's GPU (the default backend; on Linux
deep-gpu falls back to a software adapter when no other draws). `churn.test.ts` plays one long process and reads it
from its two tests; the run is made once per file, and a failure of it fails both. Each test carries only its own
criterion's tag; the describe titles carry none.

## The surface under test

All of it is at the base except one call: **`{"call": "footprint"}` on `deep-gpu run`, answered
`{"reading": <deep_gpu::footprint::read(SYSTEM).json()>}`**, as deep-show's hub answers its own `footprint` call today.
deep-gpu has no call that reads the process's gauges outside `envelope` and `frame_budget`; the implementer adds this
one. Off macOS the reading's `footprint` and `heap` are unknown; its `gauges` are read on any machine.

The documents: a 48 × 32 scene with a camera, a sky, a box and one `gpu.pass@1` item `grade` on the effects chain that
reads the frame's color. Its program for document k is eleven steps after the color's load, step i a `mul@1` by 0.9
when bit i of k is set and an `add@1` of 0.05 when it isn't, so every one of the 2,000 documents has a program of its
own by its steps, not only by a value. `view3d` draws the stored form (`id`, `layers`, each item's `layer`);
`envelope_opens` checks the writer's payload (without them).

## Criteria to tests

Each ID is `#5708.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed.

| ID | Criterion | Tests | Wrong program each fails on |
|---|---|---|---|
| `#5708.db236d12` | One process draws 2,000 documents, each with one operator whose program differs: the kept entries and bytes stay within the bound | `churn.test.ts`, first test: one deep-gpu process draws documents 0 to 1,999 (`view3d`, one frame, captured), reads `footprint` after 1, 500, 1,000, 1,500 and 2,000 of them and after document 0 drawn again | The base: deep-gpu gives no reading and `Kept` has no gauge, and the failure names the holder, `Kept` (Wgpu's kept shader modules, layouts and pipelines, `crates/deep-gpu/src/counted.rs`). A holder that declares a bound it doesn't keep, or one of 2,000 entries or more |
| `#5708.4a6813be` | After that run, the first document drawn again gives the same pixels as in a fresh process. A planted holder that drops the newest entry fails | `churn.test.ts`, second test: document 0's frame drawn again at the end of the long run, and document 1,999's frame as the run drew it, each against the same document's frame in a fresh deep-gpu process (documents 0 and 1,999 must differ in fresh processes, so the program reaches the pixels); then the first frame waits (`envelope_opens`) of document 0 and then of document 1,999 in the long process, after the redraw, each one's second open making as many pipelines as the same document's second open in a fresh process (0 at the base) | Twin `holder-drops-newest` (below): pixels don't move on it, but the second open of document 1,999 after the run makes its pipelines again |
| `#5708.fc6a2f8f` | Opening a second document with the same programs still makes no pipeline (#1903's first-frame wait) | `second-open.test.ts`: `envelope_opens` of document 0 in a fresh process, the fresh open making at least one pipeline and the second none | Twin `pipelines-never-kept` (below). It guards a regression: it passes at the base, where nothing leaves the holder |

## The twins

`twins.json` maps `#5708.4a6813be` to `holder-drops-newest` and `#5708.fc6a2f8f` to `pipelines-never-kept`. Each one's
`twins/<name>/lines.json` edits the implementation, which didn't exist when this was written, so it is written later,
in line form as `tests/acceptance/3526/twins/holder-drops-newest/lines.json` is. One find-and-replace each, nothing else
changed.

- **`holder-drops-newest`.** In the device's kept holder (`Wgpu`'s, in `crates/deep-gpu/src/counted.rs` or wherever the
  bound lands), past the bound, the entry it kept last leaves instead of the one used longest ago, the one it has just
  made included: a full holder keeps the entries it kept first and refuses each new one. The second test of
  `churn.test.ts` fails on it: after the run the holder is full, so the first open of document 1,999 makes its operator
  pipeline and the holder drops it, and the second open makes it again where a fresh process's makes none. Document 0
  stays kept on it, so document 0's open alone can't fail it.
- **`pipelines-never-kept`.** The device makes every render and compute pipeline anew: `Wgpu`'s pipeline creation never
  finds a kept one (its lookup in the holder always misses, as if each pipeline's key were new), so modules and
  layouts may still be kept but no pipeline is. `second-open.test.ts` fails on it: the second open makes its
  pipelines again.

## Readings where the issue leaves a choice

- **The holder.** The gauges in the `footprint` reading named `Kept::<map>` (one each for `modules`, `group_layouts`,
  `layouts`, `render`, `compute`, or any of them) or `Wgpu::<field>`, after #3526's `Type::field` names for a holder that
  is a struct's field. At least one must be listed. Failures name the holder as `Kept (Wgpu's kept shader modules,
  layouts and pipelines, crates/deep-gpu/src/counted.rs)`.
- **The bound.** Each such gauge's own `bound.entries` and `bound.bytes`, read from the reading, never a number this
  suite chooses. Within means `entries <= bound.entries` and `bytes <= bound.bytes` at each of the six readings. A
  bound of 2,000 entries or more on any of them fails, since a holder that may keep all 2,000 programs bounds nothing
  here. The gauges together hold at least one entry and count at least one byte.
- **Stay within.** Read at 1, 500, 1,000, 1,500, 2,000 and 2,001 documents, not only at the end.
- **The same pixels.** `frames[0].pixel_hash` of a one-frame `view3d` with `capture: [0]`, equal as strings.
  "In a fresh process" is a new deep-gpu process drawing that one document alone.
- **The first document drawn again.** Document 0, drawn by the same `view3d` call after the 2,000. The test also holds
  document 1,999, drawn while it was the newest entry, to a fresh process's.
- **"As in a fresh process", and how the planted holder fails.** A holder that drops its newest entry draws the same
  pixels (the pipeline it made still draws that frame), so pixels alone can't fail it. The test reads "drawn again as in
  a fresh process" as the frame and what drawing it again makes: after the run, the first frame waits of document 0 and
  then of document 1,999 in the long process must make, on their second opens, the pipelines a fresh process's second
  open of the same document makes. Each open builds its own view, so a second open finds an operator pipeline only in
  the device's holder. A least-recently-used holder whose bound holds at least one document's pipelines keeps what the
  first open just made, so its second open makes none.
- **Makes no pipeline.** `envelope_opens` (#1903's first frame wait): its `same_process` open's `pipelines`, the
  device's `Counts.pipelines` from the start of that open's check to its first presented frame, is 0.
- **A second document with the same programs.** The first frame wait's second open of the same document in the same
  process, as #1903's criterion reads it, in a fresh process.

`BASE-FAILURE.txt` says what each test gets at the base.
