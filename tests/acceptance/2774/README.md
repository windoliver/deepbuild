# Acceptance tests for #2774: a shadow catcher in a path-traced final

Written blind, before any implementation, from issue #2774 (its seven acceptance criteria and its scope), the design
sections `Material: shadow catcher`, `Export: path-traced finals`, `Export` and `Path-traced finals`, ADR 0112 on
path-traced finals and the base commit `d1986341d0`. No other branch, worktree or pull request was read. The implementer
never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## Criteria

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 1 | `#2774.74005527` | `ac1-one-light.test.ts` | alpha 1 ± 0.02 inside the shadow and at most 0.01 outside it on 16 × 16 blocks, the catcher's color black, the ball's alpha 1, an empty pixel's 0 | `final_catcher_draws_lit_ground` |
| 2 | `#2774.58cb8b4a` | `ac2-uniform-environment.test.ts` | `shadow_and_ao` against an f64 reference at 16 distances; `shadow` 0 on every pixel | `final_shadow_catch_counts_environment` |
| 3 | `#2774.f97d8513` | `ac3-white-page.test.ts` | the exported PNG over a white page against a real white ground | `final_catch_alpha_on_display_values` |
| 4 | `#2774.a673a83b` | `ac4-ball-untouched.test.ts` | the ball's pixels with the catcher and without it, byte for byte | `final_catcher_blocks_paths` |
| 5 | `#2774.bda44655` | `ac5-real-time.test.ts` | final against real time at strengths of 1 and 0.5 | `final_ignores_catch_strength` |
| 6 | `#2774.9118e2ab` | `ac6-denoised.test.ts` | the denoised alpha against 1,024 samples; frame 15 alone against the sequence's | `denoiser_reads_previous_frame` |
| 7 | `#2774.ba8cc04f` | `ac7-taste.test.ts` | writes four pictures and checks the call recorded on exactly those bytes | none: a taste call |

`twins.json` maps each criterion's ID to its planted program. The IDs are the first eight hex digits of the SHA-256 of the
criterion's text, as `scripts/proof-change.mjs` computes them.

## The planted programs

Each is `deep-gpu run --planted <name>`, with every other part right. The last exists at the base (#178); the
implementation adds the other five.

- `final_catcher_draws_lit_ground`: a camera path that lands on a catcher also writes the light the lit ground sends to the
  camera into the frame's color. Its alpha stays right.
- `final_shadow_catch_counts_environment`: with `catch: shadow` the two readings count the sky and the environment too, as
  `shadow_and_ao` does.
- `final_catch_alpha_on_display_values`: the alpha is `catch_strength` × (1 − the second ÷ the first) with both readings,
  scaled so the first is 1, put through the sRGB transfer curve before the division.
- `final_catcher_blocks_paths`: a path that leaves another item stops at the catcher and brings back no light, where it
  should pass through.
- `final_ignores_catch_strength`: the final takes `catch_strength` as 1. The real-time frame keeps the field.
- `denoiser_reads_previous_frame`: the denoiser also reads the frame before.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2774 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2774/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`. A build with no grant reads `INCONCLUSIVE:`. Off
macOS, or on a Mac whose adapter grants no `ray_query`, every test reads `BLOCKED:`. Nothing missing or unrun passes.
`lane.json` runs the folder alone, since it shares the GPU.

## Assumed surfaces

1. **A final keeps its alpha when the call's `export` holds `video: {codec: "png_seq", alpha: "straight"}`**, the design's
   Export fields beside the `frames`, `path` and `match` a final already takes. Its `final` target is then an RGBA PNG with
   straight alpha, not laid over the look's ground. Every final here asks for it; only AC3, AC6 and AC7 read the PNG.
2. **A final's `linear` target holds the catcher's alpha in its fourth channel**, with the three color channels exactly 0. An
   item's pixel holds 1 there and a pixel that sees nothing holds 0.
3. **`catch: shadow_and_ao` is accepted in the document**, so the real-time frame each final draws beside itself doesn't
   refuse it. No test reads what the real-time frame shows for it.
4. **An environment that lights without showing** is a sky the camera's `leaves_out` names, as Camera `camera@1` says. An
   empty pixel under it has alpha 0.
5. **"Naming the part"** is read as the test's own failure naming the item: `catcher` for AC1, AC2, AC3 and AC5, `ball` for
   AC4, `frame 15` for AC6.
6. **Light the ball throws onto the ground doesn't count in the alpha.** The scope leaves reflections and color thrown onto
   the catcher out, and says `shadow` counts the lights alone. AC1's ball is orange, and its lit side would take 1% to 5%
   off the alpha of some blocks inside the shadow, by the red those blocks hold at the base. AC2's ball is black, so its
   reference holds either way.
7. **The alpha doesn't depend on the catcher's own color.** Its base color is 0.5 throughout.
8. **`match` is set wide open** in every call (`iou: 0`, `exposure: 64`), since no criterion here is about final.match.

## Fixtures

One scene, in `scene.ts`: a ball of radius 0.5 m standing on a catcher 2.6 × 2.9 m whose top is y = 0, 288 × 224 pixels, the
camera 5 m away and 45° up (12° up in AC4, to see under the ball). The key sun stands 45° up. Where a test needs it, each
pixel's place (shadow, light, soft edge, ball, nothing) is worked out from the camera, the ball and the sun, 3 cm clear of every
edge, and never read from the picture or from its object IDs. The look has no tone map and an exposure of scale 1.

- **AC1:** the key sun alone, no sky. The 16 × 16 blocks are those of the frame's grid that lie wholly in one place.
- **AC3:** two suns, the key and one straight above, each giving half the light. Under one distant light the shadow is
  wholly black, and an alpha of 1 is the same on display values; half the light tells the two apart (0.5 against 0.26).
  With both suns the real ground of albedo 1 is exactly as light as the page.
- **AC6:** the key sun and the environment, each giving half the light, with `shadow_and_ao`, so the alpha inside the shadow
  has noise to clean. The ball rolls to its place, which it reaches at frame 15.

## Readings

- **AC2's reference** is the share of a cosine-weighted hemisphere the ball hides, by midpoint quadrature in f64 (512 × 512
  directions, each tested against the sphere). It agrees with the closed form (r ÷ √(d² + r²))³ within 0.05%. Each of the 16
  points is read as the mean over the visible pixels at its distance from the contact, since the light is the same all
  round, and against the reference at those pixels' own distances. The 2% is of the reference's value.
- **AC3's page** is composited in linear light. The 2% is of the real ground's block mean, over the blocks wholly inside the
  key's shadow and those wholly in the light of both.
- **AC4** compares all four channels of `linear`, bit for bit, on pixels 3 cm inside the ball's outline. The underside is its
  lowest 12 pixel rows.
- **AC5's real-time alpha** is lifted from two frames, over a white and over a black ground: 1 − (white − black).
- **AC6's alpha** is read pixel by pixel: 99% of those inside the shadow stay within 0.02. On block means an alpha that was
  never denoised would pass.
- **AC7's pictures** are `docs/evidence/2774/{white,ruled}-page-{traced,real-time}.png`, composited in linear light from the
  final's exported PNG and from the real-time frame's lifted color and alpha. `TASTE.json` is absent until the call is made;
  it holds `issue`, `criterion`, `verdict` (`looks_right` or `looks_wrong`), `who`, `when`, `note` and `screenshots` (each
  file's name and SHA-256).

## At the base

**The suite's own run is INCONCLUSIVE: it was not run.** No build or test grant was asked for inside this job's 30 minutes.

What ran instead, without a grant, is a check of the documents and of the judging code on a ready-built `test-seam`
`deep-gpu` of a commit already on main just before the base, with no work on #2774 in it. `BASE-FAILURE.txt` holds what it
printed. On it every test fails for the reason its criterion gives, and the five new names are refused.

- **The judges, on a stand-in.** The same program's final of a real white ground under the same light, with 1 − its light as
  the alpha, passed AC1, AC2, AC3, AC5 and AC6, and the planted changes made to that stand-in failed each. AC2's readings so
  match the tracer's own light within 2%. AC4 and AC7 have no such stand-in.
- **AC6's limit.** On that stand-in, 64 samples were off by 0.025 at the 99th percentile before the denoiser and by 0.007
  after it.
- **The real-time catcher fades.** At the base its alpha falls from 1 to about 0.24 toward the far side of the ball's shadow,
  where an ordinary ground in the same frame is wholly dark. About 800 of the catcher's 34,099 pixels read over 0.1 off
  inside the shadow. AC5 still has room for it within its 5%, and AC7's pictures show it.
