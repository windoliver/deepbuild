# Acceptance tests for #477: ray-traced light beside light responses, colored shadows, shadow filters, volumes and moving casters

Written blind, before any implementation, from issue #477 (its Scope, eight acceptance criteria and Proof line), the
design sections it links (`node scripts/design-section.mjs --issue 477`: Ray-traced light, Operator output: light
response, Light policy: colored shadows), the issues it names and the base commit `590cd351f8` ("Merge pull request
#6340 …"). No other branch or worktree was read. The implementer never edits these files; a dispute goes to this job's
blind redraft (AGENTS.md, Proof). `TASTE.json` is the one file anyone adds here, and only to record the taste call.

## What was read

- Issue #477, live, and the criteria it repeats: #446 AC7 and AC8, #448 AC1, AC3 and AC4, #478 AC2, #481 AC3, #404's
  envelope, and #475, #476, #485 and #1903.
- After the tests were written, and outside the job's list of allowed reading, the oracle page
  (`doneright/oracles/issues/477.md` on `DeepBuildAI/deepbuild`, branch `doneright`). It restates the criteria and
  names one upstream scene set for AC2, which needs the upstream renderer to run. No test was changed after it and
  nothing was ported.
- By import, the documents and CPU references of `tests/acceptance/446/`, `448/`, `478/`, `481/`, `485/`, `1903/` and
  the runner of `476/` (`runWithRays`, `--ray-verdicts`). Copied small, because their helpers don't export them: #446
  AC7's lamp in its shade, #448 AC1's slab under a rect light, #448 AC4's checker pane, #478 AC2's ray classes.
- At the base, for names only: `crates/deep-scene3d-render/src/rays.rs` (`Kept`, the planted names, how a swaying mesh
  rebuilds), `crates/deep-gpu-layer/src/envelope.rs` (which passes a frame time counts), `crates/deep-canvas-scene3d/src/`
  `sets.rs`, `stack.rs`, `bake.rs` and `module.rs`, and `packs/examples/castle.json`.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/477 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/477/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`. `lane.json` says the lane runs this folder alone; the two `*.timed.test.ts` files
hold every reading taken against a clock and nothing else. Every drawing test needs macOS's Metal device and reads
`INCONCLUSIVE` elsewhere; a run whose adapter grants no ray queries reads `BLOCKED`. Nothing here passes unrun.

## At the base

`BASE-FAILURE.txt` holds what ran and what didn't, and what each test fails on.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped. Each test's title starts `AC<n> #477.<id>`. `twins.json` maps each criterion to its planted programs.

| AC | ID | File | Tests and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#477.81ef88eb` | `ac1-envelope.test.ts`, `ac1-totals.timed.test.ts` | One every-pass scene. Without a clock: the envelope's frame time counts the traced shadows, reflections, probes and the top level's rebuild beside the fog grid, the volume, the skin and the geometry, and each of six moving frames lists the rebuild. Twin `ray_rebuild_untimed` fails naming `scene3d.rays_build`. Timed: the envelope's own `frame_time` and `gpu_memory` verdicts over 60 s runs. The recorded readings: `docs/evidence/477/envelope.json` holds the reference Mac's run and an M1's and an M3's beside it, and reads `BLOCKED` while either is missing |
| 2 | `#477.5a8adadd` | `ac2-cel-sphere.test.ts` | #485's cel sphere over a mirror floor, its post standing where its shadow crosses the lit side: every pixel seen directly takes its band, the post's shadow the lowest; the sphere's reflection equals the default functions' within one 10-bit code value on 99.9% of the pixels that reflect it; the receipt lists the sphere and nothing else. Twin `ray_response_shadow_one` fails naming the first pixel of the post's shadow |
| 3 | `#477.9135372a` | `ac3-colored-shadows.test.ts` | #448 AC3's two panes under 10,000 lx, in both item orders: (8,000, 4,000, 6,000) lx under one, (4,800, 3,200, 2,400) lx under both, within 1%. Twins `candidate_commits_colored` (dark floor) and `candidate_keeps_first_colored` (one tint under both) fail naming the point |
| 4 | `#477.3ff30c33` | `ac4-caustic-pane.test.ts` | #448 AC4's checker pane: the receipt keeps the sun's map for `pane`, and 36 squares' centres read 10,000 or 2,500 lx within 1% with rays on and with rays off. Twin `rays_past_shadow_filter` reads 10,000 lx under every square and fails naming the pane |
| 5 | `#477.63eb752b` | `ac5-still.test.ts`, `ac5-budgets.timed.test.ts` | Without a clock: the castle under a moving camera traces, a room whose block and lamp move rebuilds and traces its 16³ grid, and both held still trace nothing from frame 2 on. Twin `traces_while_still` fails naming both. Timed: the castle at 1080p with rays less the same castle with `rays: "off"` under 4 ms, the grid under 2 ms, the rebuild under 0.3 ms per 1,000 instances |
| 6 | `#477.5d78c9bd` | `ac6-volumes-and-skin.test.ts` | #478 AC2's hall and #481 AC3's fins with rays on. Twin `rays_skip_shadow_map` fails #478 AC2 naming the light `spot` |
| 7 | `#477.9399d412` | `ac7-casters.test.ts` | #446 AC7 and AC8 and #448 AC1 with rays on, and each sample point within 1% of its full light of the frame with `rays: "off"`; a blade of grass swaying 0.3 m whose shadow's tip is within one map texel of the map's at four times. Twin `shadow_rays_without_mask` fails #448 AC1 naming the window |
| 8 | `#477.2e6a79cf` | `ac8-taste.test.ts` | Writes `docs/evidence/477/cel-mirror.png`, `colored-panes.png` and `caustic-pane.png` from the renderer's own output; reads `TASTE.json`. Without a recorded call naming exactly these files' SHA-256 it reads INCONCLUSIVE; `looks_wrong` fails |

## Assumed surfaces

What the issue and the design leave unnamed, chosen as the nearest extension of the base:

1. `deep-gpu run --ray-verdicts <file>`, the call field `rays: "off"`, `receipt.light` (`rays` or `without_history`),
   `receipt.maps_kept` and the passes `scene3d.rays`, `scene3d.ray_light` and `scene3d.probe_trace` are the base's.
   `--ray-verdicts` turns rays on for the `envelope` call as it does for `view3d`.
2. The pass `scene3d.rays_build`: the work that builds or refits acceleration structures in a frame, the top level's
   rebuild included, timed like any other pass. It is a key of a frame's `passes_ms`, a row of the envelope's
   `frame_time.passes` and part of `gpu_ms`. A frame in which nothing moved lists no such pass.
3. `receipt.light_response`: `{"default_lobe": [<item ID>, …]}`, the items whose light response a traced hit draws with
   the default lobe. For the cel scene it is `["ball"]`.
4. `receipt.maps_kept` holds a row whose `light` is `sun` and `item` is `pane` for the caustic pane; its reason isn't
   judged.
5. `docs/evidence/477/envelope.json`: `{"issue": 477, "machines": [{"chip": "Apple M5 Max", "role": "reference",
   "status": "measured", "frame_p95_ms": <ms>, "gpu_memory_bytes": <bytes>, "verdict": <status>}, …]}`. Rows for other
   chips (`"Apple M1"`, `"Apple M3"`, any later one) have no `role: "reference"` and no `verdict`; one not at hand has
   `"status": "BLOCKED"`.
6. `--planted <name>`, each a program wrong in one way:
   - `ray_rebuild_untimed`: builds the structures outside any timed pass, so the envelope and `passes_ms` leave them out.
   - `ray_response_shadow_one`: hands a light response `shadow` = 1 wherever a ray decided the light's shadow.
   - `candidate_commits_colored`: the shadow ray's candidate test commits a colored hit as opaque.
   - `candidate_keeps_first_colored`: it multiplies in the first colored hit and drops the rest.
   - `rays_past_shadow_filter`: a light with a caster that writes `shadow_filter` gives up its map, keeps no row for it
     and traces rays that pass that caster.
   - `traces_while_still`: rebuilds and traces every frame, moved or not, the probes too.
   - `rays_skip_shadow_map`: draws no shadow map for a light its rays shadow, so volumes read none.
   - `shadow_rays_without_mask`: shadow rays hit every instance, clear glass included.

## Readings

- AC1's scene holds, all at once: subsurface skin, the hair lobe on a card, a cel response, a tinted pane, all four ray
  effects with a 12 × 4 × 12 probe grid, a sun with three cascades and two shadowed point lights, a fog grid and a fog
  volume, frame history, a label, a box that moves and a camera that orbits. #404's list also has a physics world and
  narration over music, and its totals input, 99th percentile, seek, peak memory and export: #1903's own suite judges
  those, and the design gives the last four to the owner's limits, so they aren't judged again here.
- AC2's bands are judged where N·L is 0.02 or more from an edge and 0.12 m or more from the post shadow's outline.
- AC4 and AC7 compare the frame with rays on and the frame with `rays: "off"` under one `light_policy`, since a policy
  changes how the maps filter.
- AC7's "within 1% at their sample points" is 1% of the point's full light, so a shadowed point can't fail on two values
  near 0. A rect light's penumbra isn't compared with the map's, whose filter only estimates it; its own criterion is.
- AC7's tip is the farthest point of the shadow at half the floor's light, read on the frames drawn with rays and
  without; it must also leave a still blade's tip by 0.1 m at one of the times, so a rest pose fails.
- AC5's and AC1's readings are judged into PASS, FAIL or INCONCLUSIVE by `scripts/benchmark.mjs` `judgeLimit` and by the
  envelope itself; the tests assert on that status, and anything but PASS or FAIL reads INCONCLUSIVE.
