# Acceptance test for #1316's third criterion: upscale frame history, not an export

Written first, from issue #1316 (its text, its three acceptance criteria and its one comment), the design and the base
commit `a75521550` ("Merge pull request #3838 …"), by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one file, one test. The suite for the issue's first two criteria is `tests/acceptance/1316/`, which
this folder imports from and does not change.

## What was read

- Issue #1316 and its comment (the one-sample geometry pass a look with `history: {mode: "upscale"}` reaches when the
  call is not an export; AC1 uses no history).
- `docs/technical-design.md`: Dogfooding; The reference Macs; temporal rendering only in the live view, as frame
  history, over a fixed window that a jump renders again. `AGENTS.md` (Proof).
- At the base: `tests/acceptance/1316/` (helpers, both tests, README: the scene, the check, the reference-Mac list),
  `crates/deep-gpu-layer/src/view3d/parse.rs:305-309` (a call's `class`: absent or `live` is not an export; `export`
  and `render_back` are), `crates/deep-canvas-scene3d/src/history.rs:74-138` (`history` is an object; `mode` is
  `none`, `antialias` or `upscale`; `window`, `step`, `scale` and `reject` are optional, scale 0.67 by default),
  `crates/deep-gpu-layer/src/view3d/history.rs:361-378, 444-449` and `view3d.rs:1663-1669, 2054-2068` (what the reply
  reports), `tests/acceptance/173/` (how its tests read `history.mode` and `surface.upscale`),
  the 1316 helpers' PNG reader (copied here: it isn't exported), `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`,
  `scripts/lanes-lists.mjs`, `scripts/proof-binaries.mjs`.

## The scene and the call

The 1316 suite's scene, unchanged: each Khronos sample (SheenChair, DispersionTest), fetched by its pinned SHA-256
(never committed), as one `mesh.asset@1` item in the three-quarter view, under the `sky@1` that lights by its
environment (`environment: {from: sky, intensity: 1}`, no flat ambient) and the sun (1.89 lx, no shadow), filmic,
1280 × 800. The look is that suite's with one more member, `history: {mode: "upscale"}`, exactly as the criterion
writes it (no `window`, `step`, `scale` or `reject`). The call is
`{call: "view3d", doc, look, size, frames: 1, capture: [0], targets: ["final", "linear"], assets, licenses}`: it names
no `class`, so it is a live view, not an export. One call per fresh `deep-gpu run` process, 10 processes per sample.

## The check (`helpers.ts`: `sameEveryRunUnderUpscale`)

Each run's reply must show the path the criterion names, as far as a reply shows it:

- frame 0's `history.mode` is `upscale`. An export, a render-back and a look without history report `none`, so this
  one field shows both the look's history and that the call is not an export.
- the reply's `surface.upscale` is `temporal`: the view drew through frame history's window below scale 1.

Nothing in the reply names the call's class itself, and the criterion fixes no sample count, so neither is asserted;
the `surface.msaa` each run reports is logged only.

Then every run's final (PNG) and linear (f32) SHA-256 is compared with the first run's. The function returns `null`,
or a problem string that starts with the sample's name and lists each differing run, the target and how many pixels
differ (linear: pixels whose 16 bytes differ, with the worst relative change; final: decoded RGBA pixels that differ).
The test asserts with a plain `expect(problems).toEqual([])` on the returned values. Not a reference Mac, or
`unsupported_platform`: INCONCLUSIVE, never a pass. A sample neither cached nor reachable: BLOCKED.

## How to run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1316-redraft-4a7ba9f4 --no-file-parallelism --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/1316-redraft-4a7ba9f4/tsconfig.json
```

The file builds deep-gpu (`cargo build --locked --bin deep-gpu`, through the 1316 suite's `useGpu`) once and copies it
out of `target/`. `lane.json` runs the folder alone: it shares the GPU. The folder is named `1316-redraft-4a7ba9f4`
because `scripts/lanes-lists.mjs` reads a `lane.json` only in a folder named `<issue>` or `<issue>-…redraft…`; it is
the first draft for this criterion, not a redraft of another suite.

## Criterion to test

| Criterion | ID | Test | Wrong programs it catches |
|---|---|---|---|
| Khronos SheenChair and DispersionTest, drawn by a `view3d` call that is not an export, under a look with `history: {mode: "upscale"}`, an environment-lit `sky@1` and a sun, give byte-identical final and linear targets at frame 0 in 10 fresh processes on the reference Mac | `#1316.4a7ba9f4` | `ac3-upscale-identical.test.ts`: `AC3 #1316.4a7ba9f4 SheenChair and DispersionTest, drawn by a view3d call that is not an export under a look with history upscale, an environment-lit sky@1 and a sun, give the same final and linear bytes at frame 0 in 10 fresh deep-gpu run processes each` | The base, if its one-sample pass races as the issue's comment reports (any run's final or linear bytes differ from the first's); a renderer that differs only in the linear target, or only in the final; a race that touches only one sample; a fix that makes the frames identical by dropping history or drawing the call as an export (`history.mode` is then `none`) |

No twins here; the implementer adds them.
