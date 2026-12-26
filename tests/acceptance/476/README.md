# Acceptance tests for #476: ray-traced reflections, global illumination through the probes, and noise

Written blind, before any implementation, from issue #476 (its Scope, six acceptance criteria and Proof line), the
design sections it links (`node scripts/design-section.mjs --issue 476`: Ray-traced light, Light and the light policy),
its oracle page and the base commit `688ae8c4f2` ("Merge pull request #6167 …"). No other branch or worktree was read.
The implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof). `TASTE.json` is
the one file anyone adds here, and only to record the taste call.

## What was read

- Issue #476, live, and its dependencies #475, #447, #173 and #428. Its oracle page
  (`doneright/oracles/issues/476.md` on `DeepBuildAI/deepbuild`, branch `doneright`): no upstream test checks any
  criterion, so nothing is ported. The CPU references are reviewed test code in `reference.ts`, in f64: the published
  GGX lobe with its specular color and multiple-scattering compensation, the thin-film Fresnel of #428's iridescence,
  and a one-bounce irradiance integral over Lambert boxes with shadow rays.
- For surfaces and patterns only: `tests/acceptance/475/` (`--ray-verdicts`, the adapter's `granted`, `rays: "off"`,
  `receipt.light`, the taste record), `447/` (the hall, irradiance probes, `probe_points`), `448/` (patches, pictures),
  `173/` (channels, `viewer`, `seeks`, the per-frame `history` report), `419/` (the look) and `428/` (the lobes).
- At the base, for names only: `crates/deep-canvas-scene3d/src/sets.rs` (the light policy's fields),
  `crates/deep-gpu-layer/src/view3d_args.rs`, `probes.rs` and `main.rs`, `crates/deep-canvas-loop/src/noise.rs`
  (render.noise), `crates/deep-scene3d-render/src/rays.rs` (the pass `scene3d.rays`).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/476 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/476/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`. `ac4-filter-compiled-out.test.ts` and `ac6-indirect-history.test.ts` also build one
with a pass compiled out, each into its own target folder (Assumed surfaces 7). `lane.json` says the lane runs this
folder alone. Every drawing test needs macOS's Metal device and reads `INCONCLUSIVE` elsewhere; a run whose adapter
grants no ray queries reads `BLOCKED`, naming what it granted. Nothing here passes unrun.

## At the base

`BASE-FAILURE.txt`: the type check passes; the suite's run at the base got no test grant in its 60-minute wait, so it
is INCONCLUSIVE, not run. Read from the base's source, AC1, AC3 and AC5 would fail on `receipt.light` (the base asks
rays only for shadows or ambient occlusion), AC2 on the missing `traced` field, AC4 and AC6 on the missing features of
their second build, and every twin on `--planted` answering `bad_input`.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped. Each test's title starts `AC<n> #476.<id>`. `twins.json` maps each criterion to its planted programs.

| AC | ID | File | Tests and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#476.483ebe48` | `ac1-floor-reflection.test.ts` | A black dielectric floor seen straight down by an orthographic camera 1 m up, an emissive panel (radiance 25) 1.4–1.6 m up behind it, dark sky, no probe, render-back at 64 samples: at roughness 0.05 the linear target at 10 points (3 × 3 px) within 3% of the CPU lobe reference in each channel; at roughness 0.8 the final target with rays equals the one with `rays: "off"` within 1 code value at every pixel. Twin `reflections_past_max_roughness` fails naming roughness 0.8 |
| 2 | `#476.f8728bd0` | `ac2-house-gi.test.ts` | The house (hall and study, an 800 lm lamp) in the live view at 4 fps: a patch carries the lamp into the study before frame 2; frame 2 reports its irradiance probes traced and the study floor's indirect irradiance at 10 points (0.7 m or more from every wall, the spacing 0.5 m) within 10% of the CPU one-bounce reference with the lamp in the study; still frames 1 and 3 trace none. Twin `probe_trace_key_omits_lights` keeps the hall lamp's bounce light and fails naming frame 2 |
| 3 | `#476.2bd1e745` | `ac3-tinted-floor.test.ts` | A black dielectric floor (ior 1.5, roughness 0.05, `specular_color` [1, 0, 0]) seen 20° from its normal, an emissive panel above the frame, an iridescent sphere (weight 1, ior 1.3, 400 nm, roughness 0.6) above the frame lit by a 500 lx sun: the lamp's reflection at 10 points within 3% in red with green and blue under 1% of the red, and the sphere seen in the floor at 10 points within 3% in red of the CPU thin film. Twins: `hit_shader_drops_film` fails naming the iridescent sphere; `reflection_fresnel_untinted` fails naming the floor |
| 4 | `#476.84b9e3f9` | `ac4-filter-compiled-out.test.ts` | The castle's hall with all four effects on: render-back frames 0 and 1 at 64 samples and an export frame each equal by pixel hash the build without the edge-aware filter, list no `scene3d.rays_filter`, and render.noise reads the same variances; a live view turning by hand lists the pass. Twin `render_back_runs_edge_filter` fails naming `scene3d.rays_filter` |
| 5 | `#476.7f015b78` | `ac5-taste.test.ts` | Writes `docs/evidence/476/floor-lamp.png`, `tinted-floor.png`, `study-before.png`, `study-after.png` and `lamp-move.apng` (export, 21 frames at 10 fps) from the renderer's own output; reads `TASTE.json`. Without a recorded call naming exactly these files' SHA-256 it reads INCONCLUSIVE; `looks_wrong` fails |
| 6 | `#476.2a7b3960` | `ac6-indirect-history.test.ts` | The house with indirect history on, the lamp carried hall to study from 0.5 to 1.5 s while the camera dollies, at 10 fps: frame 16 (1.6 s) of the moving live view runs `scene3d.gi_history` and reads the study floor at 10 points within 10% of the render-back of frame 16; a seek from frame 16 to frame 10 renders its window of 8 and has the played hash; the render-back of frame 10 equals by pixel hash the build without indirect history and lists no `scene3d.gi_history`. Twin `render_back_reads_indirect_history` fails naming `scene3d.gi_history` |

## Assumed surfaces

The issue and design name the behavior but not every field a check reads. Each surface below is the most natural
extension of what the base already has, and the tests read nothing else that the base lacks.

1. **The light policy turns each part on**: `light_policy: {rays: "auto", effects: [...]}` as the base parses it.
   Reflections are on when `effects` holds `reflections` (`reflections.max_roughness` left at its 0.6 default), global
   illumination when it holds `gi` (`gi.bounces: 1` here), and indirect history when `gi.history` is `true`, over the
   look's `history` window (#173). A document whose effects hold `reflections` or `gi` without `shadows` or `ao` draws
   with rays all the same.
2. **Rays and today's light as #475's suite drives them**: `deep-gpu run --ray-verdicts <file>` planting the hardware
   class (`{"hardware": "yes", "emulated": "no"}`), the `adapter` call's `granted` holding `ray_query`, `rays: "off"` on
   a `view3d` call for the frame drawn without rays, and `receipt: true` giving `receipt.light: "rays" |
   "without_history"`.
3. **`probes: true` irradiance rows gain `traced: boolean`**: `true` on a frame that traced that probe whole on the GPU
   because its key changed, `false` on every other frame.
4. **`probe_points` with `gi` on**: each point's `irradiance` ([r, g, b], lx) is the indirect irradiance the frame's
   shading gave the surface at that pixel, averaged over the frame's samples and, where indirect history ran, after its
   resolve; `position` is that surface's world point.
5. **Pass names in `passes_ms`** (`timings: true`): the edge-aware filter is `scene3d.rays_filter` and indirect
   history's gather and resolve `scene3d.gi_history`; a frame lists a pass only when the pass ran for it.
6. **`render_noise: true` on `view3d`**: the reply gains `render_noise: [{t, item, flat_px, variance, max, still}]`,
   render.noise's rows (`crates/deep-canvas-loop/src/noise.rs`) over the captured frames in consecutive pairs.
7. **A build with a pass compiled out**: `cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
   test-seam,without-edge-filter` and `--features test-seam,without-indirect-history`, each into its own target folder
   (`target/acceptance-476-without-edge-filter/`, `target/acceptance-476-without-indirect-history/`).
8. **The planted table** (`deep-gpu run --planted <name>`): `reflections_past_max_roughness` (AC1),
   `probe_trace_key_omits_lights` (AC2), `hit_shader_drops_film` and `reflection_fresnel_untinted` (AC3),
   `render_back_runs_edge_filter` (AC4), `render_back_reads_indirect_history` (AC6).

## Readings

- **The house** is built of boxes, since the composite `house@1` has no rooms: a hall (x 0–4 m) and a study (x 4–8 m),
  4 m deep and 2.6 m high, a partition at x = 4 m with a 1 × 2.1 m doorway, plaster ρ 0.7, a floor ρ 0.5, an 800 lm
  point lamp 1.6 m up with shadows, one irradiance probe over both rooms at 0.5 m spacing, one bounce.
- **The castle's hall**: the castle example has no hall, so it is #447's hall (10.4 × 4.2 × 12.4 m of stone, a south
  window, an 80,000 lx sun 35° up), with a polished floor, a table and a pillar, all four effects on.
- **A lamp standing behind the camera** is an emissive panel above an orthographic camera looking straight down, which
  the dark sky can't show and no probe covers. **A lamp out of view** (AC3) is an emissive panel above the frame.
- **The CPU references** take each lobe as published: F0 = ((ior − 1) ÷ (ior + 1))² × `specular_color` × 2 ×
  `specular_level` (0.5), f90 = 1, Schlick's Fresnel, GGX with height-correlated Smith visibility, times the
  compensation 1 + F0 (1 ÷ E − 1). The sphere's thin film replaces its Fresnel (Belcour and Barla's model, as #428 takes
  it). The reflected sphere is shaded by the sun alone through its lobes; the dark sky and the emitter add nothing to it.
- **The frame it moves** is the frame a patch applied before it carries the lamp; **a still house** is the frames before
  and after with nothing changed. **Baked probes alone keep the old value** is what the AC2 twin plants.
- **One grid step after the lamp stops**: the lamp stops at 1.5 s, the grid steps 0.1 s at 10 fps, so frame 16; **the
  history-free frame at rest** is the render-back of that frame; **a seek into the move** jumps from frame 16 to 10.
- Points are read as the mean of a 3 × 3 px patch; each reference is taken at the patch's centre pixel's surface point.
