# Acceptance tests for #1780: pinned UVs and proven tangents

These tests were written first and blind, by a job that saw only the issue, its design sections and the base commit (`85e6785c4`). No implementation of #1780 exists there. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1780: scope, its seven criteria and its Proof line.
- `node scripts/design-section.mjs --issue 1780`: Asset job and Check input: loop kinds, with the as-built notes for #1911, #4595, #4615, #1914, #454, #3035, #3570 and #5329.
- The owner's surface brief for #1780:
  - the `unwrap` params `pins: [{vertex, uv}]` (at most 256) and `lock: [face]`, vertices and faces counted across the input .glb's primitives in order;
  - a tool's `honours: ['pins', 'lock']` at `deep.registerJobTool`: `planar-unwrap@1.0.0` states both, `xatlas@1.0.0` none;
  - the refusals and what each reason names;
  - the output check `unwrap.constraints`, its readings `pin_error` and `lock_error` in the reply's `receipt`, and what its reason names;
  - the check `geometry.tangents` on the `tangents` kind (`mikktspace@1.0.0`, `deepbuild/engine`), naming corners as `mesh <m> primitive <p> face <f> corner <c>`, and its count of faces of no UV area against the receipt's `degenerate`;
  - the plants under `DEEP_1780_PLANT`: `ignores-pins` and `slides-lock` in planar-unwrap's process; `w-plus`, `averages-seam`, `face-tangent`, `lists-none` and `first-face` in mikktspace's.
- At the base, for surfaces only:
  - the suites `1911` and `1914` (the world, `deep_job` runs, the spawn log, stored outputs, "kept nothing", plants that wrap a tool folder, the .glb reader and writer, the chest);
  - `packages/hub/src/jobs.ts` (refused, failed and done replies, readings in the receipt);
  - `packages/extension-host/src/job-kinds.ts`;
  - `packages/jobs/unwrap` and `packages/jobs/engine` (how their tools read and write meshes).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1780.809ebc1e` | `ac1-pinned-plate.test.ts` | the 2 × 1 m plate of 8 × 4 quads, corners 0, 8, 44 and 36 pinned at (0.1, 0.1), (0.9, 0.1), (0.9, 0.5) and (0.1, 0.5), unwrapped at 1,024 px: done; the reply's `pin_error` under 1e-6; every output vertex split from a pinned vertex within 1e-6 of its pin; one chart, no flipped face, nothing outside the unit square, density within 10%. Plant `ignores-pins`: run on its own, its layout passes those measures and leaves a pin off; through the hub it fails `unwrap.constraints` naming that first vertex, its pin and the distance measured here, with `pin_error` the largest distance, keeping nothing |
| AC2 | `#1780.201e9fb7` | `ac2-locked-chart.test.ts` | four 0.2 m quads with uv1, the second on [0.1, 0.3] × [0.1, 0.3] and named by `lock: [2]`, the other three with uv1 overlapping it: done; `lock_error` under 1e-6; each locked corner within 1e-6 of the input's uv1; the locked chart is faces 2 and 3 and every other chart lies at least 4 px from it at 1,024 px. Plant `slides-lock` fails `unwrap.constraints` naming `the chart of face 2` and a move of 4/1,024 (0.0039), with `lock_error` that move, keeping nothing |
| AC3 | `#1780.6b596cd4` | `ac3-refusals.test.ts` | each refused, with 0 `process.starting` events since the call, the input file's SHA-256 unchanged and nothing kept: two overlapping locked charts (`lock: [1, 0, 3]`) naming `the chart of face 1` and `the chart of face 3`; a pin at (1.2, 0.5) on vertex 8 naming `vertex 8`; `lock` on the plate, which has no uv1, naming `lock` and `uv1` |
| AC4 | `#1780.577bfe37` | `ac4-unstated-pins.test.ts` | the plate with pins on `xatlas@1.0.0`: refused naming `xatlas@1.0.0` and `pins`, 0 processes, nothing kept |
| AC5 | `#1780.7cbe95ec` | `ac5-mirrored-quads.test.ts` | two quads, the second mirrored in uv0: tangent (1, 0, 0) with w = +1 on the first and (−1, 0, 0) with w = −1 on the second within 1e-6 rad; no output vertex at either shared-edge position is used by both quads; every corner unit, orthogonal and signed as its face's UV area. Plant `w-plus` fails `geometry.tangents` naming only corners of the mirrored quad; `averages-seam` fails it on the length, naming only corners on the shared edge; each keeps nothing |
| AC6 | `#1780.f8a32bac` | `ac6-lathe-cylinder.test.ts` | the 32-segment lathe cylinder: every corner's tangent within 1e-6 rad of the circle's direction at its vertex, the way u grows, and t · n under 1e-6. Plant `face-tangent` fails `geometry.tangents` naming a corner and t · n of sin 5.625° (0.098), keeping nothing |
| AC7 | `#1780.b6869dcd` | `ac7-no-uv-area.test.ts` | the 200-face mesh: 3 faces of no UV area by the suite's own measure (44, 74, 130); done with the receipt's `degenerate` exactly those; with its faces reversed and each corner list turned by one, done with those 3 listed in the new order, and each corner's tangent within 1e-6 rad of the first run's and its w equal. Plant `lists-none` fails `geometry.tangents` naming the 3 faces, keeping nothing; plant `first-face` gives the two orders tangents that differ at a named corner (or fails `geometry.tangents` naming one) |
| Proof | — | `proof-chest.test.ts` | the chest of 1914's suite unwrapped as 1914 does it, then tangents on uv1: done, which `geometry.tangents` among its output checks allows, and every corner unit, orthogonal and signed as its face's uv1 area by the suite's own measure |

| File | Holds |
|---|---|
| `helpers.ts` | the world (hub, `deep mcp`, cli socket), installs, plants, a planted tool run on its own, job runs with the spawn count and the input's hash before and after, stored outputs, "kept nothing", the proof |
| `glb.ts` | the .glb reader and writer (copied from 1914's suite) |
| `meshes.ts` | the fixtures, as generators: the plate and its pins, the locked and overlapping quads, the mirrored quads, the lathe cylinder, the 200-face mesh and its reversed, turned copy, the chest |
| `measure.ts` | what the suite measures itself from the outputs, in f64: corners and their frames, angles, UV areas, charts through shared output vertices, gaps in px, flips and density |
| `plant/` | the wrapper that runs a tool with `DEEP_1780_PLANT` (`env.mjs.fixture`) and the planted plug-in (`index.ts.fixture`) |

The planted job of AC3 (runs the tool on the overlapping pair) and the planted runner of AC4 (drops the field and runs the tool) are the implementer's twins, as the brief says; so are `twins.json`, `twins/` and `BASE-FAILURE.txt`.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1780 --no-file-parallelism --testTimeout=900000
node node_modules/typescript/bin/tsc -p tests/acceptance/1780/tsconfig.json
```

- **One at a time** (`lane.json`): each file starts one real hub, kept for its tests, that runs sandboxed plug-ins and job tools through the supervisor.
- **Safety:** every hub folder is under `/tmp/dh1780-*` and removed after its file; the hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every process this suite starts is stopped by its PID; nothing leaves 127.0.0.1 and no model is called. Fixtures are generated in code.
- **The proof** is written to `$TMPDIR/deep-1780-proof/`, one JSON file per test: outputs by hash, receipts, the measured distances, moves, gaps and corners, and each plant's reply.

## Choices where the issue or brief left room

- **AC1's plant "passes those checks":** the hub stops at the first failing output check, so the plant's layout is measured here from the planted tool run on its own with the same params and input (one chart, no flip, inside the tile, density within 10%). The hub run must fail on `unwrap.constraints` itself. The distance in the reason is matched to the one measured here within 0.5%.
- **AC1's density:** the pins put 2 m on 0.8 UV, so `texel_density` is 0.4 × 1,024 = 409.6 px/m.
- **AC2's unlocked charts** carry input uv1 that overlaps the locked chart's place, so a tool that keeps the input's uv1 for them fails. Their size (0.2 m) and `texel_density` (1,024 px/m) match the locked chart's density, which the density check holds it to. A gap of exactly 4 px passes, with 1e-4 px slack for 32-bit uv1.
- **AC2's plant** must fail `unwrap.constraints` itself, as the brief says, so the implementer orders it or packs so the slide meets no padding fault first.
- **AC3's "0 processes"** counts every `process.starting` event since the call. Only the three refusals the criterion names are tested; two pins on one vertex, a locked corner outside the tile and locked charts closer than `padding` are in the scope but in no criterion.
- **Corner order:** output face f is input face f with its corners in the same order, so a corner a reason names is placed by the input's face f, corner c (AC5's `averages-seam`).
- **AC5's split:** read by position, as no `_SOURCE` comes out of the tangents job: the output vertices at (1, 0, 0) and (1, 1, 0) that the first quad's faces use and those the second's use are disjoint.
- **AC6's cylinder** is an open tube (no caps), 1 m tall, positions (0.5 sin θ, y, 0.5 cos θ), uv0 (i/32, y) with the seam's vertices doubled at u = 0 and u = 1. The expected direction is taken at each vertex's stored 32-bit position.
- **AC7's mesh** is a 10 × 10 grid of a curved height field with uv0 (i/16, j/16), three vertices' uv0 moved to a quad's centre so one face of each has collinear uv0, exactly zero in f32 and f64. "Turned by one" is (a, b, c) → (b, c, a). The second run's `degenerate` is held to the same faces in its order (199 − f).
- **AC7's `first-face`:** "differs and fails, naming the corner" is read as the suite's corner-by-corner comparison of the two orders finding a corner that differs; a `geometry.tangents` failure naming a corner is accepted too, since the tool's other corners may also trip it.
- **The chest's proof** carries no criterion ID: the Proof line asks for it, no criterion states it.

## Not used as written

- The issue's oracle (upstream tests pinned by commit for 3 of 7 criteria) lives in another repository this job wasn't given; no oracle test is run here.
- "Runs on: Spark" is the runner's choice; nothing here pins a machine.
