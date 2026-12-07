# Acceptance tests for #438: levels by error, LOD proxies and collection proxies on the canvas

Written first and blind, from issue #438 (its scope, Fields, five acceptance criteria and proof line), the design
sections it links, its oracle page and base commit `d80cb4477`, by a job that never saw an implementation, any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #438 and its oracle page: one criterion (AC4) has an upstream test, an upstream simplifier's own error cases,
  marked "port" for the probe's bound; nothing here ports it, because AC4's check is our probe measuring rather than
  trusting a report, which the oracle page marks as ours. No test data the base can read as it is.
- `node scripts/design-section.mjs --issue 438`: Device gate, capture and export (Game assets); Level of detail: levels
  by error; Level of detail: proxies; Level of detail: collection proxies.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/simplify.rs` (the `simplify` call: `asset`/`node` or
  `doc`/`item`, `levels: auto | [{ratio, max_triangles}]`, `auto: {growth, min_gain, max_error}`, a reply of
  `sha256`, `levels[].triangles`, `lod_errors` (the simplifier's own estimate) and `measured_m`; the output glTF's
  `extras.lod: {extent, levels: [{indices, error}]}`); `crates/deep-gpu-layer/src/lod.rs` (each frame's `lod` rows:
  `item`, `bands`, `blend: {level, of}`, `level`, `errors_px`, `triangles`); `crates/deep-canvas-scene3d/src/lod.rs`
  (band shows `full`, `proxy`, `box`, …; a proxy band's `params: {ratio, error}`); `crates/deep-scene3d-render/src/proxy.rs`;
  `crates/deep-gpu-layer/src/main.rs` (the `--planted` table); `crates/deep-canvas-scene3d/src/gltf.rs` and `geom.rs`
  (`mesh.asset@1` reads POSITION, NORMAL, TEXCOORD_0; no COLOR_0 at the base); the document's
  `collections: {name: {members}}` (`crates/deep-canvas/src/changes.rs`); the suites `tests/acceptance/425/` (helpers,
  levels, taste and `TASTE.json`), `427`, `1636`, `1914` and `4858` (layout, `lane.json`, `twins.json`). Helpers are
  copied from 425 and 4858 and cut to what these tests use; nothing is imported across folders.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/438 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/438/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to
a folder named by the run's process, which the other files reuse. Every test runs a job or draws on macOS's Metal
device; off macOS it fails with a message starting `INCONCLUSIVE:`, never a pass. Each test writes into its own
temporary folder and deletes it, except `ac5-taste.test.ts`, which writes `docs/evidence/438/` and keeps it. The lane
is in `lane.json`.

## The fixtures

- **The rock** (`helpers.ts`, `rock(4, 0.08)`; AC1, AC4, AC5): a bumpy icosphere of 5,120 triangles over 2,562
  vertices, radius about 1 m, written as a JSON glTF with its buffer inline, as in #425's suite.
- **`fixtures/parity/io/simplify-error-levels.scene`** (AC1): the fixture the issue names, kept in this folder. It
  names the rock's generator, `auto` at the design's defaults (growth 1.5, min_gain 0.25, max_error 1), at least three
  levels, the planted falling level (the test tool `test_level_error_falls` with `levels: [{ratio: 0.5}, {ratio:
  0.25}]`, falling at level 2) and its twin.
- **The wall** (`wallItems`, `wallSweepDoc`, `wallAtDoc`; AC2, AC5): three 1 m boxes `w1`, `w2`, `w3` at x = −1.2, 0,
  1.2 (3.4 m wide), the collection `wall: {members: [w1, w2, w3], lod: {below_px: 64, proxy: 'wall-merge', margin:
  0.1}}`, the camera on +Z looking at the origin, 40° field of view, 320 × 240. The sweep dollies it from 6 m to 30 m
  in 0.25 m steps (frames 0–96) and back (97–192) by a `hold` channel keyed between frames, so frame n and 192 − n show
  one view. The wall spans about 249 px at 6 m and 50 px at 30 m (fov across the wider side, 320 px). The edit lifts `w2` by 0.5 m.
- **The plates** (`PLATES`, `platesDoc`; AC3, AC5): four 0.9 m plates, each a 4 × 4 grid (32 triangles) facing +Z with
  POSITION, NORMAL, TEXCOORD_0 and COLOR_0, as `mesh.asset@1` items in the collection `plates`. `a` and `b` have equal
  positions and indices and the same colors but other UVs (`b`'s are `(1 − u, v/2)`); `c` and `d` differ only by
  COLOR_0. They stand side by side at x = −1.5, −0.5, 0.5, 1.5, the camera at 4 m.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each test's name starts `AC<n> #438.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#438.0422de39` | `ac1-levels-by-error.test.ts` | `levels: auto` on the fixture: at least 3 levels; level 0 the input's 5,120 triangles at error 0; each later level at most half the triangles before it; each error strictly greater than the one before, at least 1.5 times it from level 2, and at most max_error 1. The planted falling level through `test_level_error_falls` is refused: the reply carries a `code` and `level: 2` |
| AC1's twin | same | Under `--planted simplify_keeps_falling_level` the refusal check fails naming `level 2` |
| AC2 `#438.69e3e6aa` | `ac2-collection-proxy.test.ts` | Over the wall sweep's out leg the wall's row goes `full` → `full+proxy` (with a blend) → `proxy`, never back, each seen; a frame that draws only the proxy has the wall at most 1.5 × below_px wide by a pinhole estimate, one that draws only members at least below_px ÷ 1.5; a blend only with both bands; never stale. Frames n and 192 − n, and a fresh process's seek to each blended frame (and 0 and 96), report the same rows and pixel hash: blended by size, not time. Then at 30 m: the proxy draws, not stale; after `w2` moves, with the old proxy, the wall reads `stale: true` and draws its members (`full`); after the merge job reruns (a new output), the proxy draws again, not stale |
| AC2's twin | same | Under `--planted collection_proxy_ignores_member_edit` the stale check fails naming `after member w2 moves` |
| AC3 `#438.02977eb0` | `ac3-merge-attributes.test.ts` | The merge job on the plates: for each member, its range in the proxy holds its 32 triangles, and at every corner POSITION (in the collection's space), NORMAL, TEXCOORD_0 and COLOR_0 decode to the member's own within 1e-4. The proxy drawn below its band (row `proxy`) and the members drawn without a collection lod, same view, differ by at most 2 levels at every pixel and channel of the `final` target |
| AC3's twin | same | Under `--planted merge_shares_by_positions` the check fails naming `member b: TEXCOORD_0` |
| AC4 `#438.0e774ada` | `ac4-measured-errors.test.ts` | Through the test tool `test_halves_reported_error` with `levels: auto`: the reply keeps the tool's reports in `reported_errors`, each under 0.75 of the measure; each level's `lod_errors` is within 0.85–1.35 times this suite's own two-sided distance (every full-detail vertex and four points per triangle to the level's surface, and four points per level triangle to full detail) over the largest side of the bounds. A view with the camera where the coarsest level K measures 1.3 px draws level K − 1 (and its triangles). With `auto.max_error` set to 0.75 of level 2's measure, the job refuses: `code`, `level: 2`, `measured` within 0.85–1.35 of the measure, `reported` under max_error |
| AC4's twin | same | Under `--planted probe_copies_reported_errors` the check fails naming `rock draws level` (the item, drawing the coarse level too near) |
| AC5 `#438.465a11ad` | `ac5-taste.test.ts` | Writes `docs/evidence/438/`: `lod-proxy-sizes.png` (the rock with a proxy band below 120 px at 3, 6, 12 and 24 m), `collection-proxy-sizes.png` (the wall at 8, 16, 22 and 30 m: members, members, the margin, proxy), `merge-proxy.png` (the plates as members and as their merge proxy) and `proxy-blend.apng` (the wall sweep's out leg at 32 fps), each from the renderer's own `final` targets, and prints their SHA-256. Then reads `TASTE.json`: none, or one on other pictures, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly these passes. No other test reads a picture to judge it |

## Assumed surfaces

Where the issue leaves a shape open, these are the smallest the issue and design imply. The implementation provides
them as written, or a dispute goes to a blind redraft.

1. **The test simplify tools.** The `simplify` call takes `tool: '<name>'`, choosing a test tool in the default
   build: `test_halves_reported_error` makes the levels the shipped simplifier makes but reports each level's error as
   half what the probe measures; `test_level_error_falls`, with `levels: [{ratio: 0.5}, {ratio: 0.25}]`, makes a level
   2 that keeps fewer triangles than level 1 yet measures a smaller distance to full detail (how it makes it is the
   implementation's). The reply keeps the tool's own reports apart as `reported_errors: [f32]`, one per level, 0 for
   level 0.
2. **lod_errors.** The reply's `lod_errors` and the output glTF's `primitives[0].extras.lod.levels[].error` are the
   probe's measure: each level's two-sided sampled distance to full detail, as a fraction of the largest side of the
   mesh's axis-aligned bounds (the base's `extent`). Level 0 is the input at 0. `extras.lod.levels[].indices` are
   index-only levels over the one vertex buffer, as at the base.
3. **Refusals.** A refused level refuses the whole `simplify` call: a reply with a `code` (any string), `level: k`,
   and, for a level past max_error, `measured` and `reported` (both fractions of the bounds). A listed level whose
   measured error falls below the one before is refused this way (`level` names it), never dropped.
4. **The merge job.** `{call: 'merge', doc: <path of a scene document>, collection: <name>, id: <job ID>}`, in the
   same `deep-gpu run` as `simplify`, answers `{sha256}` and writes `<out>/<sha256>.gltf`: one mesh, its
   `primitives[0]` holding every member's triangles in the collection's space (here, world space) with POSITION,
   NORMAL, TEXCOORD_0 and COLOR_0 (any glTF component type; normalized integers decoded), and
   `primitives[0].extras.members: [{item, first, count}]`, each member's range in the index accessor. The output
   records the members' content keys, so an edit to one makes a different output.
5. **The collection's lod.** `collections: {<name>: {members: [...], lod: {below_px, proxy: <job ID>, margin}}}`;
   `view3d`'s `assets` map takes the job ID to the path of that job's output glTF (`assets: {'wall-merge': path}`),
   beside the base's sha256-keyed assets.
6. **The report.** With `lod: true`, each `view3d` frame's `lod` array holds one row per collection with a lod:
   `{collection: <name>, bands: ['full'] | ['full', 'proxy'] | ['proxy'], blend: {level, of} | null, stale: bool}`,
   `full` meaning its members draw. A stale proxy (its members' content keys differ from those it was made from)
   reads `stale: true` and `bands: ['full']` until the job reruns. Item rows stay as at the base.
7. **Vertex colors.** `mesh.asset@1` reads COLOR_0 and the renderer draws it (glTF's base color times COLOR_0).

## Planted twins

`twins.json` maps each criterion's tag to its twin, each reachable only through `deep-gpu run --planted <name>`:

- `simplify_keeps_falling_level` (AC1): the job emits a level whose measured error falls below the one before
  instead of refusing it.
- `collection_proxy_ignores_member_edit` (AC2): the collection's proxy is keyed by its job ID, not its members'
  content keys, so after an edit the old proxy keeps drawing and never reads stale.
- `merge_shares_by_positions` (AC3): the merge job shares a member's vertex data with an earlier member whose
  positions and indices are equal, so `b` takes `a`'s UVs (and `d` takes `c`'s colors).
- `probe_copies_reported_errors` (AC4): `lod_errors` and `extras.lod` errors copy the tool's reported errors.

AC5 has no twin: it reads a person's call.

## Run at the base

`BASE-FAILURE.txt`: 11 of 12 tests fail at the base, each for the expected reason (no test tool or refusal, no
`merge` call, no `--planted` names, lod_errors the simplifier's own estimate at 0.53–0.75 of the measure, a max_error
that reads that estimate). AC1's auto-levels test passes at the base: #425 put `levels: auto` on main, as the issue
says. This suite's measure agrees with the base probe's own `measured_m` within about 4% at levels 1–4. The twins could
not be run: their plants don't exist yet; the implementer runs them and records `TWINS-RUN.txt`.

## Readings where the issue leaves a choice

- **"Each level halves the triangles"** is read as at most half the level before (a level whose error hasn't grown is
  halved again, as the design and base do). The stopping rule (under 25% saved, or past the cap) is not asserted
  beyond every level being within max_error.
- **"The measure chunk trees use"** is the probe's; this suite measures independently with its own sampling, so the
  agreement band is 0.85–1.35, wide enough for sampling, and far from the half that the test tool reports.
- **"At the band's edge"** (AC3) is read as the same view drawn with the proxy below its band and with the members;
  the band is set far above the plates' size so the proxy alone draws, and the test asserts that row.
- **Projected size** (AC2) is not pinned by the design; the check only bounds it within 1.5 times below_px by a pinhole
  estimate of the wall's width.

- **Projection, fixed on a fact of the base.** `pxPerMetreAt` first read `fov` across the frame's height. The base reads
  it across the wider side (`docs/canvas-primitives.md`, Camera: "`fov: deg = 40` (across the wider side)";
  `crates/deep-canvas-scene3d/src/scene.rs`, `posed`: `(wider / 2.0) / tan(rad(pose.fov) / 2.0)`), so at 320 × 240 it gave
  3/4 of the base's px per m. That placed AC4's camera where the coarsest level projects 1.73 px, not 1.30, and level
  K − 1 projects 1.13 px, so a right program would draw K − 2 and fail. It now reads `fov` across the wider side. This
  touches AC4's camera distance and AC2's pinhole bounds; AC5's wall shots moved to 8, 16, 22 and 30 m, so the 30 m shot
  still falls below the margin. No expected value changed. The readings that need no implementation read as before
  (`BASE-RUN.txt`).

## Not asserted, because no criterion says so

The stop rule's 25%, skinned or morphed items, impostors, `approximate` and `simplify` as collection proxy jobs, a
needs-you item under a proxy, checks at proxy detail, the export's LOD chains, and frame times.
