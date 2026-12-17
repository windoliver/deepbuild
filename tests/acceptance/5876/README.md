# Acceptance tests for #5876: where a frame's time went, `deep_query` `what: "frame_cost"`

Written first, blind, from issue #5876 (its Scope, Fields, six acceptance criteria and Proof), the five design sections
`node scripts/design-section.mjs --issue 5876` prints (The cost model; Meter and degrade ladder; Frame budget; Check
input: playtest; Check input: logic kinds) and base commit `acee732048`, by a job that never saw an implementation. The
implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Each test's title starts with its criterion's ID, the first 8 hex digits of SHA-256 of the checkbox text, trimmed,
white space collapsed: AC1 `#5876.272b8824`, AC2 `#5876.3c548282`, AC3 `#5876.2cdd10ee`, AC4 `#5876.68ba2782`,
AC5 `#5876.651ba07b`, AC6 `#5876.13e84bf5`.

## The surface

`deep-show run` (#393's scenario: one JSON line in, `{ok, replies}` out), with the agent's `deep_show` of each revision
and #411's `deep_query` bound to the session:
`{call: "deep_query", session, doc, what: "frame_cost", of: {t: "0s"}, at: "flick" | "step", window: 120, against?, trace?, cap?}`.
The reply is read by the issue's Fields: `machine`, `profile`, `frame.cpu_ms` and `frame.gpu_ms` each `{p50, p95}`,
`rows: [{kind, id, cpu_ms, gpu_ms, share, saves_ms}]`, `against: [{id, before_ms, after_ms, outside_spread}]`,
`trace: sha256`. The builds, scenario, evidence store and WebAssembly assembler are `../213/helpers.ts`'s, imported
read only; the 3D documents are `benchmarks/effects-scene.mjs`'s `sceneDoc` and `effectsDoc`; the reference-Mac
gate is `scripts/benchmark.mjs`'s `judgeMachine` (`crates/deep-show/reference-macs.json` through `references`).

## Choices

- *(chosen)* `of` is `{t: "0s"}` in every read: the document's own transport from 0 s, so no track is recorded first.
  AC3's planted comparison is the scenario's `planted: "frame_cost_other_track"`: a wrong program in deep-show that
  replays a different track on the other revision; its read must answer with a `code`, no `against` rows, and name
  two different SHA-256s.
- *(chosen)* The pass that shades every pixel eight times: eight `mark.box@1` planes 200 × 200 m, 1 cm thick, half
  opaque (`paint.opacity: 0.5`), stacked 1 to 8 m from the camera's target toward the camera and turned to face it,
  in the #379 bench's 8-box scene at 3024 × 1964. Its frame is far over the work product class's 2 ms, but a document
  over its class is refused before it shows (The cost model: Before it shows), so the fixture names the `export`
  class, which has no frame cap, and presents. The planted pass is the one pass row the read of the same scene
  without the planes doesn't have; the test names no pass itself.
- *(chosen)* The fixture whose estimate and measurement disagree is the #380 effects bench document at 3024 × 1964 with
  the same planes, in the `export` class; the test first requires that the honest read's order by `saves_ms` differs from its order by
  measured time. The planted read that ranks by the estimate alone is `planted: "frame_cost_ranks_by_estimate"`.
- *(chosen)* The game: #213's scene form with two logic items at 60 Hz: `sorter`, which every step fills 10,000 i32 rows
  from a seed and Shell-sorts them, and `ticker`, which writes its step. The first CPU row is the first of the module,
  logic and world rows by `cpu_ms`; the sum is over those rows against `frame.cpu_ms.p50`. Its twin is the same read
  with the sorter's row left out.
- *(chosen)* AC3's revisions: revision 1 is the scene without the planes, revision 2 with them, the read is of revision
  2 with `against: 1`. Untouched rows are every row but the planted pass and the planes.
- *(chosen)* The trace: in the evidence store under its hash, trace-event JSON (an array or `{traceEvents}`), complete
  events (`ph: "X"`, `ts`, `dur` in µs); a pass's spans have `cat: "pass"` and its row's `id` as `name`, a step's
  `cat: "step"`. A pass has one span for each of the window's 120 frames and their mean equals its row's `gpu_ms`
  within 0.01 ms; the game at 60 Hz and 60 fps steps 120 times in the window.
- *(chosen)* INCONCLUSIVE: one of the reply's top-level strings is `INCONCLUSIVE`, its text names the reference Mac off
  one (the GPU's other users on one), and it has no `frame`, `rows` or `against` and no number under a `_ms` or
  `share` key. AC5's twin is `planted: "frame_cost_any_machine"`, a read that measures off the reference Mac. The GPU
  load beside a read is a second `deep-show run` reading frame_cost 20 times, started by the test and stopped by PID.
- Criteria 1 to 4 measure only on the reference Mac. Off it each of their tests asserts the read is INCONCLUSIVE with
  no number, as AC5 asks, and asserts the ranked rows only on a reference Mac.
- AC6's tokens are counted with `gpt-tokenizer`'s o200k_base over the reply's JSON. Its twin is a page holding the
  cap's 200 rows, which is at least 2,000 tokens.
- AC6's timing is `timing.test.ts`, the lane's timed file: a release `deep-gpu` built at head and at
  `git merge-base HEAD origin/main` (a detached worktree), each timed five times after a warm-up on the #379 bench's
  48-box scene at 3024 × 1964, 90 frames, a frame's GPU time from the first pass's start to the last pass's end, p95
  a run, judged by `judgeLimit` with `main` (no more than the merge base, within its margin) under the GPU lease.
  Off the reference Mac it fails `INCONCLUSIVE:` before building.

## Run

```sh
npm ci --ignore-scripts
scripts/lease cargo build --locked -p deep-show --bin deep-show
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876 --no-file-parallelism --testTimeout=3600000 ac
node scripts/throttle.mjs timed --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876 timing.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/5876/tsconfig.json
```
