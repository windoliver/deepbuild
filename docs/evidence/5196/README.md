# #5196 evidence

Release builds on a Mac17,10 (M5 Max), macOS 27.2, at rest by the run's own measure: 8.8 to 14.7 cores idle and
`gpu_others` at most 0.001 over each run. `readings.json` holds five calibration runs: each graph's charged 95th
percentile in ns a pixel (the largest of its five runs), its estimate at the base and its estimate on this branch.

| Reading | Protocol |
|---|---|
| `warm4a` | this branch's warm-up, straight after a release build |
| `warm4b` | this branch's warm-up, after 120 s idle |
| `warm5a`, `warm5b` | this branch's warm-up plus 1 s more per graph (not kept: it narrowed the scatter little and added 100 s a run) |
| `new1` | this branch's warm-up, op table and constants |

## Warm-up

At the base, graphs timed in the run's first 15 s read up to 1.6 times apart between two quiet runs (glow@1 0.081,
0.130 and 0.203 ns a pixel), and a graph's first timed run often held warm-up frames. Each graph now takes a sizing
run, then a warm-up run as long as a timed run; the run's first graph keeps going until the GPU has worked 20 s. Hot
and cold runs now read the first graphs within 0 to 8% of each other. Between quiet runs a graph still reads 7 to 15%
apart (10th to 90th percentile of the ratio, 0.86 to 1.30).

## Op table and constants

Fitted by operator family on the charged readings, minimising the worst row's distance from the bound across the
readings, with the 70 fx@1 rows held to their median readings as a tie-break:

| | Base | Now |
|---|---|---|
| Add, compare, select (units) | 1 | 1 |
| Divide, square root | 4 | 65 |
| Transcendental | 8 | 119 |
| Texture read | 1 + a fetch | 25 + a fetch |
| Noise octave (noise@1, cells@1; 3D noises scaled alike) | 180 | 1731 |
| fbm@1 octave | 180 | 1510, × 7.7 from the third octave |
| ns a unit | 0.0002 | 0.0000023 |
| ns a fetch | 0.003 | 0.0018 |
| A pass's write (8 bytes a pixel) | none | 0.0086 ns a pixel |
| A compute operator's run | none | 0.0103 ns an element |

The write and run floors are the design's storage-bytes term. The fbm factor follows the emitted pass: its octaves
are written out, and from the third on each costs several times more (`fixture.fbm2@1` 0.023, `fixture.fbm4@1`
0.15, `fixture.fbm8@1` 0.28 to 0.35).

## Shipped and fixture graphs

| Graph | Costed by | Estimate at the base | Estimate now | Readings | Now vs readings |
|---|---|---|---|---|---|
| glow@1 | estimate | 0.3344 | 0.1222 | 0.1011–0.1095 | +12% to +21% |
| grid.ground@1 | estimate | 0.0946 | 0.0197 | 0.0286–0.0309 | −36% to −31% |
| shadow.resolve@1 | estimate | 0.0816 | 0.0292 | 0.0348–0.0375 | −22% to −16% |
| outline.select@1 | estimate | 0.0564 | 0.0277 | 0.0206–0.0216 | +28% to +34% |
| particles.sparks@1 | estimate | 0.1254 | 0.0174 | 0.0126–0.0130 | +33% to +38% |
| wave_field@1 | measurement | 0.0384 | 0.0130 | 0.0127–0.0149 | −13% to +2% |
| arc@1 | measurement | 0.0598 | 0.0145 | 0.0146–0.0162 | −10% to 0% |
| plume.haze@1 | measurement | 0.0880 | 0.0192 | 0.0282–0.0301 | −36% to −32% |
| points.video@1 | estimate | 0.0222 | 0.0134 | 0.0124–0.0128 | +4% to +8% |
| pixel_hash@1 | estimate | 0.0046 | 0.0122 | 0.0155–0.0190 | −36% to −21% |
| fixture.math@1 | estimate | 0.0404 | 0.0154 | 0.0219–0.0241 | −36% to −30% |
| fixture.taps@1 | estimate | 0.0804 | 0.0413 | 0.0367–0.0393 | +5% to +13% |
| fixture.hash@1 | estimate | 0.0038 | 0.0087 | 0.0106–0.0113 | −23% to −18% |
| fixture.noise@1 | estimate | 0.0368 | 0.0126 | 0.0126–0.0142 | −11% to 0% |
| fixture.noise_period@1 | estimate | 0.0368 | 0.0126 | 0.0149–0.0156 | −19% to −15% |
| fixture.fbm2@1 | estimate | 0.0728 | 0.0156 | 0.0227–0.0244 | −36% to −31% |
| fixture.fbm4@1 | estimate | 0.1448 | 0.1156 | 0.1419–0.1581 | −27% to −19% |
| fixture.fbm8@1 | estimate | 0.2888 | 0.2226 | 0.2797–0.3477 | −36% to −20% |
| fixture.fbm_elements@1 | estimate | 0.2174 | 0.1708 | 0.2061–0.2370 | −28% to −17% |
| blur.x@1 | measurement | 0.3044 | 0.0868 | 0.1117–0.1283 | −32% to −22% |
| blur.y@1 | measurement | 0.3044 | 0.0868 | 0.1114–0.1377 | −37% to −22% |

On fx@1's 70 graphs, which the fit doesn't hold to the bound, estimates within 25% of the median reading go from 26
to 51, and the median error from 39% to 14%.

## fx@1's declared costs

Each is its median reading of the five, rounded up to three figures, and raised to its estimate ÷ 1.25 where the
check's floor is higher (6 of 70). At the base none of the 70 was within 25% of its reading; now all 70 are.

## Why the criteria still fail

No op table of the design's form (a sum of op weight × trips, fetches and bytes written) holds all 21 graphs within
25% of their readings. Fitting the same families to the readings, the best table misses the bound at its worst
graph by:

| Fitted on | AC1 alone | AC1 and AC2 |
|---|---|---|
| `warm4a` alone | 2.3% | 5.2% |
| `warm4b` alone | not fitted | 2.9% |
| `new1` alone | 0.5% | 7.8% |
| the lowest and highest of the four warmed readings | 7.8% | 10–11% |

Weights free per op, with no family, reach a 5% margin on two readings, but give weights hundreds of times their
family's (read@1 × 752, trunc@1 × 225) and estimate the unseen fx@1 graphs worse (28 of 70 within 25%, against 40 for
the family fit on the same readings). A roofline form, each pass's cost the larger of its fixed cost and its work,
clears both criteria by 1.8% on two readings but places only 25 of 70 fx@1 graphs within 25%.

Two things the sum cannot carry: outline.select@1 and particles.sparks@1 read under their ALU and fetch counts
(their arithmetic hides behind memory), while fixture.math@1, grid.ground@1 and pixel_hash@1 read over theirs; and
AC2 needs noise to be at least half of each noise graph's estimate, while arc@1 and the one-octave noise fixtures
cost mostly the pass's fixed write. The 7 to 15% scatter between quiet runs takes most of what the bound leaves.

## Runs at d31e4221b3

- `tests/acceptance/5196` once, under the throttle and the GPU lease (`blind-run.txt`): both twins pass, and both
  criteria fail. AC1: `FAIL`, `held`, and 8 of the 21 shipped and fixture graphs are outside the bound
  (grid.ground@1 −31%, outline.select@1 +34%, particles.sparks@1 +34%, plume.haze@1 −36%, fixture.math@1 −31%,
  fixture.fbm2@1 −35%, blur.x@1 and blur.y@1 −27%). At the base it was 18 of 21. AC2: the halved run fails and holds
  composed graphs, but arc@1, fixture.noise@1 and fx.roughen_edges@1 stay inside the bound.
- `tests/acceptance/466/ac1-mosaic`, `205/ac08-reweighed`, `161/ac3-pack-check` and `161/ac4-cost` pass.
  `483/jump-flood` fails its two tests here and at the base 80408a1fe0 alike: the check refuses the flood's input `k`
  for an i32 overflow (`operator.value`) before it reads any cost.
- `cargo test -p deep-canvas -p deep-canvas-effects` (417 and 61 pass) and the calibrate tests in `deep-gpu`; clippy
  on the three crates with `-D warnings`; `cargo fmt --check`.
- The art pack's six graphs check under the new table: each estimate is under its declaration (0.2 to 0.61 of it).
