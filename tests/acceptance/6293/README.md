# Acceptance tests for #6293: final.match and thick media

Written blind, before any implementation, from issue #6293, the design sections it links (Volumes and Path-traced finals,
with Volume `volume@1` and Export: path-traced finals in `docs/canvas-primitives.md`), ADR 0131, the reading in
`docs/evidence/1394/thick-cloud.json` and the base commit `0f880034dd`. No other branch or worktree was read. The
implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## Criteria

| AC | ID | Tests | Wrong program |
| --- | --- | --- | --- |
| 1 | `#6293.a9a2e175` | the thick cloud's final at 128 bounces and 256 samples is answered at the default limits, reads the mast's silhouette, and still holds all its scattered light | the base, which refuses it at 2.90 EV; `path_cut_short` |
| 2 | `#6293.13849431` | the thick cloud, and one forty times thinner, are refused by final.match when the final is 1 EV too bright, each issue naming frame 3 | `final_light_1ev_bright` |
| 3 | `#6293.d7ff9e63` | an open yard passes and a closed room is refused, each at the gap its own two pictures hold; the yard 1 EV too bright is refused at 1 EV past its true reading | `final_light_1ev_bright` |

All are in `final-match.test.ts`. `twins.json` maps each criterion's ID to its planted program. No planted name is new.

## The contract

The issue leaves the rule open: compare at the same scatter count, or give live a multiple-scattering term. The tests take
either and name no new field. They read what the base already answers:

- A final that passes answers `receipt.final.match: [{frame, item, iou, ev}]`. A final that fails answers `{code: "failed",
  issues: [{check: "final.match", frame, item, iou, ev}]}`. Fields beside these are ignored.
- For a scene with a medium, the only thing asked of `ev` is that a refusal names a number past 0.33. #1394's
  `ac7-thick-cloud.test.ts` holds `receipt.final.match[].ev` there to the pictures' own gap, so a passing cloud may read 2.9.
- For a scene with no medium, `ev` is the mean over pixels of log2(luminance + 0.001) of the final's `linear` target less
  the same of the live frame's.
- A final's picture is the whole final under either rule. The match may trace fewer scatters to compare, but may not deliver
  them.

## What each fixture catches

- **The thick cloud** is `thickCloudDoc` of `tests/acceptance/1394/fixtures.ts`, copied value for value with its look and
  seed. Its final's mean log2 luminance must be over 0.85. Our own f64 walk through the same slab reads 1.09 at 128 bounces
  and -0.09 at the three scatters `path_cut_short` leaves; #1394 recorded 1.85 on the GPU. So a program that passes by cutting
  the final's paths short, or by drawing no cloud, falls under it. The planted run is at wide limits, so its picture is always
  written.
- **The thin cloud** keeps the albedo and phase at a fortieth of the density: extinction 0.0015 per m, optical depth 0.45.
  Our walk reads its true gap as 1.0 EV, so 1 EV too bright it reads about 2. A program that only widens the exposure limit
  to 2.9 EV, until the thick cloud fits, lets it through.
- **Frame 3** is asked for in AC2, so an issue that always says frame 0 fails.
- **The closed room** has no medium. Sun enters by one hole in its ceiling and lands on 6% of the frame; bounces light the
  rest. A program that compares every scene at one scatter reads about 0 EV there and passes it. The base refuses it. Over
  80% of the live frame must stay black, so a live frame that gains bounce light with no medium fails too.
- **The open yard** has no medium and almost no bounce. It passes at the default limits, and 1 EV too bright it reads 1 EV
  more, on the same items and silhouettes, so a limit widened for every scene fails.

The base has no plant for a match that skips or widens its exposure check where there is a medium. AC2's tests are where such
a program fails.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6293 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6293/tsconfig.json
```

The file builds `deep-gpu` with the test seam through `scripts/lease`; a build with no grant reads `INCONCLUSIVE:`. Off
macOS, and on a Mac whose adapter grants no `ray_query`, every test reads `BLOCKED:`. Nothing missing or unrun passes.
`lane.json` runs the folder alone, since it shares the GPU. `BASE-FAILURE.txt` holds the run at the base.
