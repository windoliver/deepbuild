# Acceptance tests for #2706: a contact shadow with ao off draws no blur, and the design says what one does to the look's ao

Written first, from issue #2706 (scope, five acceptance criteria, proof line), the four design sections it links
(`node scripts/design-section.mjs --issue 2706`: Light policy: soft shadows; Look `look@1`: ao; The cost model; Light and
the light policy) and the base commit **`2ea1a09a30f08b799b3f5d6e1959795b8d1aac0b`**, by a job that never saw an
implementation. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue body; `AGENTS.md`; `docs/technical-design.md#dogfooding`; the four design sections above.
- At the base: `crates/deep-scene3d-render/src/ao.rs` (`prepare`, `shade`, `frame`, `Frame::record`) and `ao.wgsl`
  (`blur_fs`); `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy`); `crates/deep-gpu-layer/src/view3d.rs` and
  `view3d_reply.rs` (`pixel_hash`, `passes_ms`); the `--planted` table in `crates/deep-gpu-layer/src/main.rs`;
  `packs/examples/castle.json` and `castle.look.json`; `scripts/lanes-lists.mjs`, `scripts/lanes.mjs` (the design links
  and names lane); `tests/acceptance/2516/` (timing, lease, unedited guard) and `tests/acceptance/446/` (driver, frames,
  hashes, fixtures).

## What the base already does, and what stands for "the merge base"

The issue was read at `b1fc9abb2`, where a contact shadow with `ao: none` drew `scene3d.ao_prepass`, `scene3d.ao` and
`scene3d.ao_blur`. At this base (#448's `560130074f`) `Passes::frame` skips the blur when the ao's strength is 0 and
`shade` binds the occlusion's own target, so AC1's pass list may already read two passes here. So:

- **AC1's merge base** is the program as the issue read it, planted as `ao_contact_blur` in this checkout's binary. A
  build of `b1fc9abb2` is not used: it is 11,208 commits behind, and whether its frames hash as this base's is unverified.
- **AC2's and AC3's merge base** is `deep-gpu` built from the base commit's own tree (`git archive`, a temporary folder,
  `CARGO_TARGET_DIR=target/acceptance-2706-base`, git's `GIT_*` variables stripped). AC2 also holds the change's frames
  equal to `ao_contact_blur`'s, which draws and reads the blur: that is the scope's "the blur's output there equals its
  input".

## Run them

```sh
npm ci
npx tsc -p tests/acceptance/2706/tsconfig.json
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706 design.test.ts cost.test.ts
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706 passes.test.ts
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706 hashes.test.ts
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706 unedited-446.test.ts
node scripts/throttle.mjs timed --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706 timing.test.ts
```

- `lane.json` runs the folder alone; `timing.test.ts` is timed; `hashes.test.ts` and `unedited-446.test.ts` are slow.
- `design.test.ts` and `cost.test.ts` draw nothing and build nothing; `unedited-446.test.ts`'s first test only reads git.
- Each drawing file builds `deep-gpu` once (#446's `useGpu`: `cargo build --locked --bin deep-gpu`, `CARGO_INCREMENTAL=0`,
  `CARGO_PROFILE_DEV_DEBUG=0`) and copies it out. `hashes.test.ts` also builds the merge base's: slow the first time.
- Off macOS a drawing test fails with a message starting `INCONCLUSIVE:`; it never passes. `timing.test.ts` reads
  INCONCLUSIVE off a reference Mac, on battery, in Low Power Mode, above nominal thermal state, under load above the core
  count (`scripts/benchmark.mjs` `judgeLimit`), or while another process holds the GPU lease
  (`$HOME/.cache/deepbuild-gpu/lease`, #2516's `takeGpuLease`), and then reports no number.
- Only `timing.test.ts` writes into the tree: `docs/evidence/2706/timings-<sha256 prefix>.json`, on a judged run.

## The yard and the castle

**The yard** (`helpers.ts` `yardDoc`), 640 × 400: a 20 m grey floor (top at y = 0), a 1 m crate, a 1.6 m post, a low
step and a 0.3 m cube on it, all `material@1` matte 0.6; a sky whose ambient is 0.45 above and 0.3 below, so the look's
ao has light to scale; a 3 lx sun at `rot` (−38°, 30°, 0) with `shadow: true`; `light_policy.contact` `{length: 0.3,
samples: 16}`; a camera orbiting the crate (elevation 22°, 6 m), its azimuth a channel from 0° at 0 s to 90° at 1 s.
Drawn at 10 fps, frame n stands at 9n°. The look is #446's tone map none at scale 1 with `ao: none` or `ao` at
`{radius 0.5, strength 1, samples 8, resolution half, multi_bounce, specular}` (the look's defaults).

**The castle** (AC4): `packs/examples/castle.json` with `light_policy.contact` `{length: 0.3, samples: 16}` added, which
shadows its key sun; `castle.look.json` with `ao: none` or the defaults above (8 samples, half asked); 1920 × 1080,
the composites pack. A run is one process drawing both settings, 40 frames at 30 fps each, the order turned each run;
the first 10 frames of each setting are dropped; one warm-up run, then five. p50 is the median and p95 the nearest rank
over the 150 kept frames of the five runs, per setting and pass; each run's median is recorded beside them.

## Criteria to tests

| AC | ID | Test (file) | What fails it |
|---|---|---|---|
| AC1 | `#2706.a58c07d3` | `passes.test.ts`: the yard with `ao: none` and a contact shadow, three frames with `timings`, each frame's `passes_ms` holds `scene3d.ao_prepass` and `scene3d.ao` and not `scene3d.ao_blur` | A frame that records the blur, or misses either pass. Twin: `--planted ao_contact_blur` must fail naming `scene3d.ao_blur` |
| AC2 | `#2706.e41dc0b3` | `hashes.test.ts`: the yard's ten turning frames with `ao: none` and a contact shadow hash the same on the merge base and on the change, then the same with the blur drawn (`ao_contact_blur`) and on the change | Any frame whose `pixel_hash` differs, named by frame. Twin: `--planted ao_stale_blur` against the merge base must fail naming `frame 1` |
| AC2 | `#2706.e41dc0b3` | `unedited-446.test.ts`: `tests/acceptance/446` is as at the base, nothing added; run in a child vitest, every test passes | Any edit or new file there; any test not passed (all of them INCONCLUSIVE or BLOCKED reads INCONCLUSIVE) |
| AC3 | `#2706.6dbb0fe4` | `hashes.test.ts`: one frame of the yard with ao on at `resolution: half` and a contact shadow hashes the same on the merge base and on the change | A different hash. Twin: `--planted ao_contact_skips_blur` must fail naming `frame 0` |
| AC4 | `#2706.ccfc84de` | `timing.test.ts` (timed): the castle with a contact shadow, `scene3d.ao_prepass` and `scene3d.ao` with ao off, and the three passes with ao on at 8 samples, p50 and p95 over five runs after warm-up from wgpu-profiler's timestamps, under the GPU lease; written to `docs/evidence/2706/` | A kept frame missing a named pass, or a profiler that isn't wgpu-profiler |
| AC4 | `#2706.ccfc84de` | `cost.test.ts`: with a live process holding a lease file, the timed run's lease step (`helpers.ts` `underTheLease`, the one `timing.test.ts` uses) draws nothing, reads INCONCLUSIVE and holds no number | A run that draws, or reports a number |
| AC4 | `#2706.ccfc84de` | `cost.test.ts`: Light policy: soft shadows' `**Cost:**` line no longer says `0.2 to 0.4 ms`, names contact, prepass, blur, p50 and p95, and carries every p50 and p95 of one recorded evidence file to two decimals | The base's Cost line. No evidence file reads `BLOCKED:` |
| AC5 | `#2706.e3e8ecc8` | `design.test.ts`: a line of Light policy: soft shadows names contact, the prepass, full size and the ao; a line of Look `look@1`: ao names contact and `resolution` | The base's two sections |
| AC5 | `#2706.e3e8ecc8` | `design.test.ts`: `node scripts/design-links.mjs` (the design links and names lane) exits 0 | Any link or name finding |

## Planted programs

The implementer adds these to `Planted` in `crates/deep-gpu-layer/src/main.rs`, reachable only through
`deep-gpu run --planted <name>`. None exists at the base, so each test that runs one fails there.

| Name | The wrong program | Must |
|---|---|---|
| `ao_contact_blur` | With `ao: none` and a contact shadow, the frame draws the blur after the march, at strength 0 and full size, timed as `scene3d.ao_blur`, and the solids read the blur's target: the frame as the issue read it at `b1fc9abb2`. Anything else as shipped | Fail AC1 naming `scene3d.ao_blur`; hash as the change on AC2's ten frames |
| `ao_stale_blur` | With `ao: none` and a contact shadow, the blur is drawn on a call's first frame only, and every frame's solids read the blur's target, so from the second frame on they read a blur that is no longer drawn | Fail AC2's comparison with the merge base, naming `frame 1` |
| `ao_contact_skips_blur` | Whenever a contact shadow is on, ao on included, the blur is not drawn and the solids read the occlusion's own target | Fail AC3's comparison with the merge base, naming `frame 0` |

## At the base

`BASE-FAILURE.txt` holds the base run's outcome per test. The timing test was not run at the base: it would hold the
GPU lease for its runs and write evidence. No drawing test ran at the base either: the base's `deep-gpu` build got no
build grant in its 30 minutes, so they are INCONCLUSIVE there, not run. Ran: `design.test.ts`, `cost.test.ts` and the
no-edit test of `unedited-446.test.ts`. Expected for the rest: AC1's shipped test and AC2's and AC3's merge-base
comparisons pass (the base is its own merge base, and it already draws no blur with ao off); every plant test fails on
the refused name; AC4's Cost line and AC5's text fail on the base's design; the lease twin passes (it holds test code).
At this base the design links and names lane fails on five names other issues added (#5011, #4447, #4376), none of
this issue's: that is main's, and the test reads it as it is.

## Readings where the issue leaves a choice

- "That scene" (AC2) is AC1's scene, the yard, with its camera turning 9° a frame. "A frame" (AC1) is each of three.
- "Ao on at 8 samples" (AC4) keeps the look's default `resolution: half`, which a contact shadow moves to full size.
- "The contact line" (AC5) is any line of Light policy: soft shadows that mentions a contact shadow; "the look's ao
  line" any line of Look `look@1`: ao. "The contact line's Cost" (AC4) is that section's `**Cost:**` line.
- Not tested, as the issue scopes them out: a march at full size beside an ao at half; the march's own steps.
