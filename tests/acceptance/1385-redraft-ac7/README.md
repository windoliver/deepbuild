# Blind redraft of #1385's taste criterion (AC7)

A blind redraft of one criterion of issue #1385, `#1385.0826e246`, word for word: "Shown to you: a river network and a
filled lake on a plate, taken by the check run from the fixture document, with a recording of a low pass, are attached
to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run
stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it".

`ac7-taste.test.ts` here replaces `tests/acceptance/1385/ac7-taste.test.ts` for that criterion. Every other file of
`tests/acceptance/1385/` stands as it is, and this folder edits none of them. Written at base b4ff51eeea (main at
85163f49e1 plus ../1385) by a job that saw no implementation of #1385; none existed, and no other worktree, branch,
pull request, stash or remote ref was read.

## What was read

- AGENTS.md, GLOSSARY.md, issue #1385, and `node scripts/design-section.mjs --issue 1385`: Asset job: modeling,
  simulation and render kinds (with "As built (#969)"), and Builder plate: terrain.
- All of `tests/acceptance/1385/`: README.md (its Fixtures and Assumed surfaces), helpers.ts, gpu.ts,
  ac7-taste.test.ts, ac5-reflection.test.ts, BASE-FAILURE.txt, twins.json.
- For names and shapes only: `packages/jobs/asset-tools/nav/terrain.mjs` (the plate expression functions: max, min,
  abs, sign, floor, ceil, sqrt), `packages/jobs/asset-tools/erode/{plate,drainage,erode}.mjs` (the plate reader and
  the priority flood, receivers and accumulation the hydro job reuses), and the design's `camera@1` (`fov` is "across
  the wider side").

## Why a redraft

../1385's network shot draws the uneven fork (240 × 120 m at 2 m) with the default law w = a × A^b, a = 2, b = 0.5
(A in km², w in m). Its rivers drain 0.001 to 0.028 km², so they are 0.07 to 0.33 m wide. Its camera stands about
210 m from the origin at 1280 × 720 with `fov` 45° across the wider side, so one pixel spans about 0.14 m there.
Routing that plate with erode's own flood and receivers and projecting each river's cross-section through that
camera gives 0.3 to 2.4 px for every river sample in frame, and under half a pixel at the heads. No program can draw
a river network that is visible in that shot. The lake shot's outlet river, 0.14 m wide by the same law, is 1 to 2 px,
and so is the low pass's.

At the default law, any scale gives the same result. A river draining a square catchment of side L km is 2·L m wide.
Frame that catchment across 1280 px and the river is about 2.6 px wide, whatever L is. So these shots keep the
issue's law and set its own field `width: {a: 72, b: 0.5}`. That draws the heads several pixels wide, and the trunk
under a tenth of the plate's width.

## Run it

```sh
npm ci
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1385-redraft-ac7 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1385-redraft-ac7/tsconfig.json
```

The test runs the hydro tool by Node, then builds `deep-gpu` with cargo (through ../1385's `useGpu`) and draws on
Metal. Off macOS it fails with a message starting `INCONCLUSIVE:`. Every process is the test's own. Nothing leaves the
machine and no model is called. It keeps ../1385's assumed surfaces (its README, Assumed surfaces): the hydro tool
and its outputs, view3d's `assets`, `hydroScene`, and the document's `channels` with `capture: "every"`. The folder
needs no lane of its own: it shares no resource beyond what ../1385's AC5 and AC7 use, and it holds one test.

There is no planted twin. A taste criterion is judged by a person, not by a check that a wrong program could fail,
and ../1385's twins.json lists none for AC7.

## Fixtures and cameras

Pixel widths come from projecting each river point's cross-section, w wide and square to its flow, through the
camera. They count foreshortening and use `fov` across the wider side. The probe routed each plate with erode's
`flood`, `receivers`, `stack` and `accumulate` over the plate's own samples, read through erode's plate reader.

**Network** (`network.png`, 1280 × 720, camera at (0, 400, −420) aimed at (0, 0, 10), `fov` 45°): a herringbone on a
`plate@1` of 400 × 200 m at 2 m (201 × 101 samples), `threshold` 0.001 km², `width {a: 72, b: 0.5}`, `freeboard` 2 m.
The height is 0.02 x + 0.1 × the distance in z to the nearest valley line, + 5. The valley lines are a trunk along
z = 0 falling 2% toward −x, and three tributaries at 45°: T1 on z = x − 40 for x > 40, T2 on z = −(x + 40) for
x > −40, and T3 on z = x + 120 for x > −120. Side slopes are 10%. Hillslope flow runs straight to a valley, so only
the four valleys carry rivers: four heads, three confluences and one outlet at the −x edge, with no depression. The
whole plate is in frame, with its corners at (14..1259, 186..567) px.

| River point | (x, z) m | area km² | width m | width px |
|---|---|---|---|---|
| Trunk head | (194, 0) | 0.00106 | 2.34 | 4.6 |
| T1 head | (126, 86) | 0.00106 | 2.34 | 5.2 |
| T2 head | (46, −86) | 0.00106 | 2.34 | 6.0 |
| T3 head | (−34, 86) | 0.00106 | 2.34 | 4.6 |
| Trunk above T1 | (42, 0) | 0.0184 | 9.77 | 18.0 |
| T1 at the trunk | (42, 2) | 0.0081 | 6.50 | 15.4 |
| Trunk below T1 | (40, 0) | 0.0266 | 11.75 | 21.6 |
| Trunk above T2 | (−38, 0) | 0.0328 | 13.04 | 24.0 |
| T2 at the trunk | (−38, −2) | 0.0084 | 6.58 | 15.7 |
| Trunk below T2 | (−40, 0) | 0.0412 | 14.62 | 30.8 |
| Trunk above T3 | (−118, 0) | 0.0505 | 16.18 | 30.4 |
| T3 at the trunk | (−118, 2) | 0.0084 | 6.58 | 13.6 |
| Trunk below T3 | (−120, 0) | 0.0590 | 17.50 | 32.9 |
| Outlet | (−200, 0) | 0.0745 | 19.65 | 38.5 |

Every river sample in frame is 4.6 to 38.5 px wide. ../1385's network shot draws them 0.3 to 2.4 px wide.

**Filled lakes** (`lake.png`, 1280 × 720, camera at (20, 145, −210) aimed at (20, 8, 0), `fov` 45°): ../1385's
`TWO_BASINS` plate (300 × 100 m at 2 m), `threshold` 0.002 km², `width {a: 72, b: 0.5}`, `freeboard` 2 m. The lakes
fill to 11.0 m and 8.6 m, 468 samples each, as ../1385 worked them. The frame holds both lakes and the river between
them: the upper lake's far rim (110, 0) is at (80, 338) px and the lower one's (−70, 0) at (1195, 357) px.

- The upper lake's outlet runs from its spill (50, 0) to the lower lake's rim (−10, 0). It drains about 0.0030 to
  0.0031 km², so it is 3.93 to 4.01 m wide: 13.3 to 13.6 px.
- The lower lake's outlet runs from its spill (−70, 0) to the edge (−150, 0). It is 4.09 m wide (0.0032 km²) if it
  carries one of the three rows that erode's routing splits the lake's outflow into. It is 8.3 m wide if it carries
  the lake's whole 0.0132 km² catchment. At its spill that is 15.7 px for 4.09 m, and wider for more.

**Low pass** (`low-pass.apng`, 640 × 360, 60 frames at 15 fps, `fov` 50°): the lakes document. Its `channels` move
the eye from (140, 22, 0) to (−80, 22, 0) and the aim from (80, 9, 0) to (−140, 9, 0) over 4 s, keyed on
`items/cam/params/position/0` and `items/cam/params/target/0`. The camera flies low along the basins' outlet river,
over the upper lake, then the river, then the lower lake and its outlet. The river runs up the frame's centre column,
3.96 to 4.17 m wide by the law: about 74 px at 36 m ahead and 45 px at 60 m ahead. A camera 18 m up looking across
the river, as ../1385's low pass does, would foreshorten even this 4 m river to 6 to 8 px.

## The taste call

The test writes the renderer's own frames to `docs/evidence/1385/redraft-ac7/`: `network.png`, `lake.png` and
`low-pass.apng`. It prints their SHA-256, so they never collide with ../1385's files. They reach the PR through
`node scripts/evidence-media.mjs push 1385 <file>…` (AGENTS.md, Proof). Record the one call in
`tests/acceptance/1385-redraft-ac7/TASTE.json`:

```json
{
  "issue": 1385,
  "criterion": "#1385.0826e246",
  "verdict": "looks_right",
  "who": "…",
  "when": "2026-12-15T00:00:00Z",
  "screenshots": { "network.png": "<sha256>", "lake.png": "<sha256>", "low-pass.apng": "<sha256>" },
  "note": "…",
  "maker": { "person": "…" }
}
```

`verdict` is `looks_right` or `looks_wrong`. `maker` is the field the taste lane (`scripts/taste.mjs`) reads: an object
with one key, either `{"person": "<name>"}` or `{"agent": {"model": "<model>", "session": "<id>" | null}}`, with an
optional `inputs` list in `agent`. A `maker` of any other shape, prose included, fails the run. If no call is recorded, the run is INCONCLUSIVE, never PASS. A call on
pictures other than the ones this run drew (any SHA-256 that differs) is also INCONCLUSIVE. A `looks_wrong` call
fails. No other criterion reads these pictures.
