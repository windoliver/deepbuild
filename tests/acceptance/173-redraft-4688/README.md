# #173, blind redraft for #4688: frame history's budgets under the idle rule

Criterion **#173.f5914d9c**: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the
resolve over an 8-frame window adds under 1 ms of GPU at 1080p, a jump renders the castle's window of 8 frames at
scale 0.67 in under 50 ms, the window holds under 100 MB at a 1080p display, and a still scene draws nothing"

## What was read

The issue body (#173), #4609's body (the rule a timing judge follows now), the criterion text, and in this checkout:
`docs/technical-design.md` (How we know version 0 works, Frame history, Decided), `docs/parallel-proof.md`,
`AGENTS.md`, `GLOSSARY.md`, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
`scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, `benchmarks/canvas.mjs` (the `history` bench),
`benchmarks/tasks/0056-canvas-frame-history.json`, the `deep-gpu` sources for the `live` and `view3d` calls and frame
history (`crates/deep-gpu-layer`, `crates/deep-scene3d-render/src/history.rs`, `crates/deep-canvas-scene3d/src/history.rs`,
`crates/deep-gpu/src/meter.rs`), `packs/examples/castle.json` and its look, and other suites' conventions
(`tests/acceptance/1832/README.md` for the line form, 422, 1636, 262-redraft-1830). The issue's own suite was not read.

## How to run

```
npx vitest run tests/acceptance/173-redraft-4688
```

`budgets.test.ts` builds `deep-gpu` (debug, the profile the repo's budgets read: `deep-gpu-layer`, the scene3d crates and
the motion program build at opt-level 3 there) once, then drives `deep-gpu run` over JSON lines. Off macOS every test
skips `INCONCLUSIVE` before building. All four tests are in one file so they never share the GPU with each other.

## The timing rule (#4609)

- Every reading is judged by `judgeLimit` from `scripts/benchmark.mjs`, imported, never copied: a warm-up run and five
  runs, each one `deep-gpu` process. Each call gives `limit`, `runs`, `fingerprint`, `loads` (the one-minute load read
  at each run's start and end) and `idle` (`idleSince(idleMark())` around each process).
- Each run is one whole `deep-gpu run` process (device creation, document checks and tens to hundreds of frames), so it
  lasts seconds, well over the 100 ms under which `idle` reads null.
- The load is pinned: `helpers.ts` replaces `os.loadavg` with one that reads the core count plus 8 and calls
  `syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported, so both the `loads` the test passes and anything
  the judge reads itself are above the cores. `os.cpus()` stays real, so `idle` is the kernel's reading.
- Verdicts: FAIL fails; BLOCKED fails; PASS passes; INCONCLUSIVE (a loaded or unfit machine, or five runs within the
  judge's margin of the limit) skips with a message starting `INCONCLUSIVE`.
- The pinned load must not decide: on a fit reference Mac (asked of `judgeLimit` itself with five zero runs, a load of 0
  and every core idle, so only the fingerprint decides) whose every run left 1,000 or more thousandths of a core idle,
  `judgeLimit` is asked five readings of 0 against 1 under this run's own `loads` and `idle`, and must answer PASS. A
  judge that reads the load answers INCONCLUSIVE there, and the test fails.
- Wall time on a reference Mac with a warm target: the build, six live processes (four calls each) and six castle
  processes, a few minutes; a cold build of `deep-gpu` is most of it.

## Tests and expected values

| Test | Surface | Reading per run | Limit |
|---|---|---|---|
| `#173.f5914d9c the resolve over an 8-frame window adds under 1 ms of GPU at 1080p` | `live`, a 1920 x 1080 view of 48 boxes whose camera orbits, 120 frames at 60 fps, once with `look.history {mode: antialias, window: 8}` and once without history, in one process | median GPU time of the `look.history` pass, by its timestamps, over the frames 31 to 120 drawn at the class's scale | 1 ms |
| `#173.f5914d9c a jump renders the castle's window of 8 frames at scale 0.67 in under 50 ms` | `view3d` on `packs/examples/castle.json` with the composites pack and the castle's look plus `history {mode: upscale, window: 8, scale: 0.67}`, 1920 x 1080, 30 fps, `timings`, six `seeks` | median `wall_ms` of the six frames a seek reaches | 50 ms |
| `#173.f5914d9c the window holds under 100 MB at a 1080p display` | `live`, the orbit at 1920 x 1080 with `history {mode: upscale, window: 8, scale: 0.67}`, `report: ["memory"]` | the largest `frame_history` target row (`device_bytes`, else `bytes`) over frames 11 to 40, in MB of 10^6 bytes | 100 MB |
| `#173.f5914d9c a still scene draws nothing` | `live`, the 48 boxes with no channel, `history {mode: antialias, window: 8}`, 90 frames | frames 31 to 90 whose view drew or that recorded a pass | 0 frames |

Checks on any Mac before the verdict, each a plain assertion:

- Resolve: the GPU time comes from timestamps (else `INCONCLUSIVE`); every measured frame with history draws, keeps an
  8-frame window and runs the `look.history` pass once; every one without draws and runs none; at least 30 measured
  frames with history draw at the scale the view without history opens at.
- Jump: the reply's surface is `internal_scale` 0.67 and `upscale: temporal`; each sought frame's `history` is mode
  `upscale` and renders and resolves 8 grid frames; the frame played after a jump renders 1.
- Memory: every measured frame keeps an 8-frame window at internal scale 0.67 and the memory report has exactly one
  `frame_history` row.
- Still: the still view draws as it opens, and from frame 31 on no frame draws it or records a pass (0 on every run,
  then judged against 0 by `judgeLimit`).

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The merge base has no frame history, so the issue's numbers are absolute limits.
  "Adds" is read against the same build with history off, which draws the frame as the merge base does: the same
  document, size and frames in the same process. This suite doesn't build the merge base.
- **"Adds under 1 ms of GPU."** The resolve is the `look.history` pass, the one pass history adds to a frame, so its
  own GPU interval by the timestamps is what it adds. The meter may step the view with history down its ladder (30
  frames over the class's limits step it one rung), so the two sides' whole frames are not drawn alike and their
  difference is only logged, with the rungs. Only frames at the class's scale are read, so the resolve is the 1080p
  one over full-size window frames; a median, so a frame where the rung changes doesn't decide.
- **"A jump renders ... in under 50 ms."** A wall time: the `view3d` frame's `wall_ms`, from its start to its pixels,
  covering the 8 grid frames' evaluations and renders and the resolve. The castle at a 1920 x 1080 display. The run's
  reading is the median of its six jumps.
- **"The window holds under 100 MB at a 1080p display."** Read as the window at its defaults of 8 frames with upscale at
  0.67, the scale the jump budget names, for a 1920 x 1080 display: "at a 1080p display" (unlike "at 1080p" for the
  resolve) names the display, not the render size. An antialias window at full 1080p is not what this budget holds.
  MB is 10^6 bytes; the device's own size for the row when it gives one.
- **"A still scene draws nothing."** In the live view with frame history on, once at rest (frame 31 on of 90): no frame
  draws the view or records a pass. It is a count, judged against a limit of 0.
- **"Reference Mac."** `judgeLimit`'s own fingerprint (`references` and conditions in `scripts/benchmark.mjs`).

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`: `judgeLimit` calls a run loaded when its one-minute
load at start or end is at or above `cpus().length`, and ignores `idle`. Under it, with the load pinned above the cores,
every verdict reads INCONCLUSIVE; on a fit reference Mac with each run leaving a core idle each test fails at
`decide`'s `expect(read.status ...).toBe('PASS')`. Off a reference Mac the tests skip under the twin as they do without it.

## What this suite does not prove

- The merge base's own frames are not drawn; see the first reading above.
- The GPU time of a jump's 8 renders on their own: `view3d` reports the GPU time of a frame's last draw only, so the
  jump is held to its wall time.
- The memory reading is the window's own row in the live view's memory report; other allocations frame history might
  make outside that row are not counted here.
- "In the local preflight": `lane.json` names `budgets.test.ts` as timed; the preflight's scheduling itself is not
  exercised here.
