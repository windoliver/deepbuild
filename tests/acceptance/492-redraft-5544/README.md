# Blind redraft of four #492 files with behavior names (#5544)

A blind redraft job (docs/technical-design.md: Dogfooding) rewrote four first-draft files of `tests/acceptance/492/`
for issue #5544, which asks that test output, fixture identifiers and local names describe the behavior, not a
third-party product. Every test keeps the first draft's inputs, documents, expected numbers, tolerances, planted
cases and surface (`deep-motion eval`, through `../492/helpers.ts`, imported read-only). The base is main at
`d4164943b0`.

## Criteria

From issue #492's "Acceptance criteria", IDs as `scripts/proof-change.mjs` `criterionId` computes them:

- AC4 `#492.f704c8e6`: On a fixture, OKLab color keys, shortest-angle rotation, two keys on one flick, a time remap and a
  stagger evaluate to their reference values at random times, and seeking equals playing
- AC5 `#492.77bbe5c2`: A clip evaluated through any placement, offset, rate, loop, reverse, hold_at, or extend hold before
  or after equals the clip alone at the mapped time, with distinct contributions so a blend fixture can fail; every valid
  frame rate round-trips frame to flicks to frame exactly; and evaluating a document never changes its hash
- AC6 `#492.853d06ee`: With the look's quantize at 12 Hz and a placement quantized to 8 fps, a channel at t = 0.2 s samples
  its clip at 0.125 s, since the look steps the document's time to 1/6 s before the placement steps it to 1/8 s; and a
  remap that doubles time on a placement repeating a 1 s clip three times reads the clip at 0.2 s when the placement's
  local time is 0.6 s, since the remap maps 0.6 s to 1.2 s before the repeat wraps it
- AC13 `#492.4cc26973`: Placement A keys x and a bool `visible` and ends with extend after hold; placement B, a later
  replace, keys only y; during B, x and `visible` equal A's held end values bit for bit; a planted evaluator that resets
  unkeyed channels to the base fails, naming the path, and the fixture joins the migration corpus

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`; the Dogfooding section and the "Wrong programs"
bullet of `docs/technical-design.md`; the bodies of issues #5544 and #492 (no comments); the first-draft files
`clip-mapping.test.ts`, `nesting.test.ts`, `replace-keeps.test.ts`, `reference-values.test.ts`, with that suite's
`README.md`, `helpers.ts`, `fixtures/` and `BASE-FAILURE.txt`; and the shipped source the twins edit (`crates/deep-motion/src/main.rs`,
`crates/deep-canvas-motion/src/{eval,blend,present,program}.rs`, `crates/deep-canvas-motion/src/doc/channel_of.rs`),
plus `scripts/lanes-lists.mjs`, `scripts/proof-runs.mjs` (`twinOverlay`) and `scripts/twins-lint.mjs`. Nothing else was
read: no PR, branch, issue comment or other redraft folder.

## Titles

Each redraft test carries the same inputs and expected values as the first-draft test beside it.

| First-draft title (`../492/`) | Redraft title (here) | Shared inputs and expected values |
|---|---|---|
| `AC5 …` through a plain placement, offset, in, rate, after, both loops, reverse, hold_at and extend hold before and after it equals the clip alone at the mapped time, bit for bit | unchanged | 12 placements of the 4 s clip `shape`, 30 seeded times each (seed 49250 + n), bit for bit against the same keys as a document channel at the mapped time |
| `AC5 …` Unreal's sub-sequence at 3, playing at ×2 in a 0 to 30 loop: frame 13 reads 20 and frame 21 reads 6 | `AC5 #492.77bbe5c2` a 0 to 30 loop placed at frame 3 playing at ×2: frame 13 reads 20 and frame 21 reads 6 | 30 fps, start `3f`, rate `2/1`, wrap 4, span 2 s; 20 and 6 within 1e-9. Document ID `unreal-x2` is now `loop-from-frame-3-at-double-rate` |
| `AC5 …` a blend fixture of distinct contributions reads each one, so a dropped or doubled placement fails | unchanged | replace 100·t, add 0.5 × 10·t, reversed add 0.25 × (4 − t); 40 seeded times (seed 49259), 1e-9 |
| `AC5 …` every valid frame rate round-trips frame to flicks to frame exactly | unchanged | 20 whole rates and their ×1000/1001 forms; frames 0, 1, 2, 59, 1000, 1000000 and one flick before each |
| `AC5 …` evaluating a document never changes its hash | unchanged | the hash after 0, 40 and 40 reversed frames is the same; an edited title changes it |
| `AC6 …` with the look at 12 Hz and a placement at 8 fps, a channel at 0.2 s samples its clip at 0.125 s, the look stepping first | unchanged | 0.04, 0.13, 0.2, 0.26, 0.45, 1.01, 1.7 s; 0.125 at 0.2 s and 0 at 0.13 s. Helper `nested` is now `stepByLookThenPlacement` |
| `AC6 …` a remap that doubles time on a placement repeating a 1 s clip three times reads the clip at 0.2 s at local time 0.6 s, the remap before the wrap | unchanged | local 0.3, 0.6, 0.9, 1.2 s read 0.6, 0.2, 0.8, 0.4 s within 1e-9 |
| `AC6 …` Unreal's sub-sequence at 3, at ×2 by a remap in a 0 to 30 loop, maps frame 21 to 6, scaling before the wrap | `AC6 #492.853d06ee` a 0 to 30 loop placed at frame 3, doubled by a remap, maps frame 21 to 6, scaling before the wrap | 30 fps, start `3f`, wrap 3, remap doubling over 3 s; frame 13 reads 20 and frame 21 reads 6. Document ID `unreal-remap` is now `loop-from-frame-3-doubled-by-remap` |
| `AC13 …` during B, x and visible equal A's held end values bit for bit, while B writes y | unchanged | `../492/fixtures/parity/animation/replace-keeps-unkeyed.film`; x 7.25 and `visible` false at 1.5 s and 30 seeded times in [2 s, 3 s) (seed 49213); y = 3(t − 2); y 50 at 1.5 s |
| `AC13 …` a planted evaluator that resets unkeyed channels to the base fails, naming the path | unchanged | plant `unkeyed_resets_to_base` reads x 100 and fails naming `items/dot/at/pos/0` and `items/dot/visible` |
| `AC13 …` Blender's stacked strips: the strip that holds the frame gives the value, the later one on the boundary, and past a strip with no extrapolation the base shows | `AC13 #492.4cc26973` stacked strips: the strip that holds the frame gives the value, the later one on the boundary, and past a strip with no extrapolation the base shows | hold keys 1, 2, 3, 4 at 0 to 3 s; strip at 1 s: 0.9 → 0, 1.0 → 1, 1.1 → 1, 3.9 → 3, 4.1 → 0; strips at 1 s and 4 s: 3.9 → 3, 4.0 → 1, 4.1 → 1. Document ID `nla-strips` is now `stacked-strips`, clip `action` is `steps`, key list `ACTION` is `STEPS_ONE_TO_FOUR`, run labels `test_extrapolation_nothing` and `test_second_above_first` are `a lone strip from 1 s with no extend` and `a second strip starting at 4 s where the first ends` |
| `AC4 …` OKLab color keys, shortest-angle rotation, two keys on one flick, a time remap and a stagger read their reference values at 300 random times | unchanged | 300 seeded times (seed 49241) in 3 s; the four shortest-angle cases (0.24, 0.75, 0.5) → −0.005, (0.26, 0.75, 0.5) → 0.505, (0.72, 1.44, 0.96) → 0.4512, (−4, 4, 0.5) → −4 turns, 1e-9; jump 4 one flick before 1 s within 1e-6, 9 on it. Constant `GODOT` is now `SHORTEST_ANGLE_CASES`; its failure message reads "the shortest angle from … turns", not `lerp_angle(…)` |
| `AC4 …` seeking equals playing, bit for bit, at the same random times | unchanged | the first 80 of those times, each seek against the play |

## Attribution

The ported cases come from the first draft's Oracle lane (`doneright/oracles/issues/492.md` on branch `doneright` of
`DeepBuildAI/deepbuild`). Each is ported by value: no upstream source is copied here, and the first draft vendors no files
for these cases (it holds no vendor folder).

| Case here | Upstream | Commit | Test | License note |
|---|---|---|---|---|
| AC5 and AC6 loops placed at frame 3 | Unreal Engine, `MovieSceneTransformTests.cpp` | `396c9f0599` | "Sub-sequence at 3, playing at x2", 0 to 30 loop, frames 13 → 20 and 21 → 6 | values only |
| AC5 frame-rate round trip | Flicks, `flicks_test.cpp` | `6d6362fb77` | the whole-flick rule, Δ × p = 705,600,000 × q | values only |
| AC4 shortest-angle cases | Godot, `tests/core/math/test_math_funcs.cpp` | `ed1daf0bf0` | four `lerp_angle` cases; two half-turn ties and one extrapolation left out | values only |
| AC4 OKLab mix | linebender color, `color/src/dynamic.rs` | `38280797d1` | interpolation: OKLab mixes per component | formula only |
| AC13 stacked strips | Blender, `tests/python/bl_animation_nla_strip.py` | `0a18557098` | `test_extrapolation_nothing` and `test_second_above_first`, without the lone strip's inclusive end flick 4.0 → 4 | values only; no GPL code ported |

## Required literals

None in the test files. The names in the Attribution table are source credits kept as the first draft records them; no
test, document, ID, variable or message here carries them.

## Twins

Each twin is a `lines.json` edit of shipped source at the base; `node scripts/twins-lint.mjs` and a one-match check of
every `find` were run.

| Twin | The one-line change | Fails here | Should fail in the first draft too |
|---|---|---|---|
| `ping-pong-runs-forward` | `eval.rs` `at_offset`: `let back = false;`, so a ping_pong pass never plays backward | AC5 clip through placements: the ping_pong case reads the forward clip | the same test |
| `placement-rate-ignored` | `eval.rs` `at_offset`: `let parent = t.trim + d;`, dropping the rate | AC5 clip through placements (rate 2, rate 1/3) and the loop at frame 3 at ×2 (frame 13 reads 10) | both same tests |
| `add-ignores-influence` | `blend.rs` `over`: an add adds `c − r` at weight 1 | AC5 blend fixture: the adds at 0.5 and 0.25 count whole | the same test |
| `frame-index-rounds` | `present.rs` `frame_index`: rounds to the nearest frame instead of flooring | AC5 round trip: one flick before frame k reads k | the same test |
| `hash-reads-the-times` | `main.rs`: the hashed value's title becomes the count of times | AC5 hash: 40 frames hash differently from none | the same test |
| `look-step-dropped` | `present.rs` `timeline`: the look's quantize leaves the time as it is | AC6 look then placement: at 0.13 s the clip is sampled at 0.125 s, not 0 | the same test |
| `remap-after-the-wrap` | `eval.rs` `at_offset`: the remap applies to the wrapped local time, held to the clip span | AC6 remap then repeat (local 0.6 s reads 1, not 0.2) and the loop at frame 3 doubled by a remap (frame 21 reads 30) | both same tests |
| `unkeyed-reset-swapped` | `program.rs`: the unkeyed reset runs when the plant is not named, and not when it is | AC13 held values (x reads 100 under B) and the planted reset (the plant reads 7.25, not 100) | both same tests |
| `strip-start-exclusive` | `eval.rs` `local_after`: `if p <= start {`, so a strip is off on its first flick | AC13 stacked strips: 1.0 s and 4.0 s read the base 0 | the same test |
| `shortest-angle-goes-the-long-way` | `channel_of.rs`: `space: shortest` reads as absolute | AC4 reference values: the wheel from 350° to 10° turns the long way | the same test |
| `play-shows-the-previous-frame` | `main.rs`: each played frame after the first evaluates the previous time | AC4 seek equals play | the same test |

## How to run

```sh
taskset -c 0-3 npm ci --no-audit --no-fund --ignore-scripts
node node_modules/typescript/bin/tsc -p tests/acceptance/492-redraft-5544/tsconfig.json
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/492-redraft-5544 --no-file-parallelism
```

`cargo` must be on PATH; each file builds `deep-motion` once, as the first draft does. The suite runs alone (`lane.json`).

## Not run

The tests and the twins were not run by this job: no cargo, Vitest or twin run. Run here: `tsc` (clean),
`scripts/twins-lint.mjs`, `scripts/comment-ratchet.mjs`, `scripts/glossary-lint.mjs`, `scripts/wait-ratchet.mjs`, and
the one-match check of each twin's `find` lines. AC13's corpus clause stays out of reach, as in the first draft.
