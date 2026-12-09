# #1805: behave@1 pictures and video

The pictures and the video live on `refs/evidence/1805`, listed in `media.json` (#4075); `pictures/` holds the two scripts that make them from real outputs:
- `deep-show run`'s `deep_show`, `corpus_run`, `export` and logic calls on the gallery example `logic_20_guard`;
- deep-logic bakes and deep-show logic calls of the blind suites' own drivers (`tests/acceptance/1805`, and `tests/acceptance/1805-redraft-a` for AC3 and AC8's behave.reach), linking the behave pack's libraries by name or a planted library.

Only `app-guard.png` and `guard.mp4` hold app pixels: deep-show's own renderer exporting the example on its bot's track. No app surface draws a tree's runs, a sense's reads or a claim table, so the criteria pictures are drawings of the outputs, not app screens; each puts the planted library beside the shipped one.

| File | Shows |
| --- | --- |
| `app-guard.png` | five stills deep-show exported from `logic_20_guard` on its bot's track (bot PASS, goal reached at step 267), at steps 30 (patrol), 85 (intruder in), 190 (noise heard, chase), 231 (intruder seen) and 267 (caught), each beside the logic item's arrays at that step; a timeline of leaf, seen and heard, and the guard's path |
| `guard.mp4` | the same export, one real frame a step from step 0 to 329 then held 1 s (1680 × 800: the exported frame with the arrays beside it, outside the app frame) |
| `ac1-guard.png` | the guard tree's chosen leaf per step after a noise: chase for 4.0 s (steps 60–239 at 60 Hz, 120–479 at 120 Hz), patrol after, PASS; planted `bt_guards_on_leaf_end` stays on chase past 4.0 s, FAIL with 150 misses at 60 Hz |
| `ac2-cooldown.png` | a 2.0 s cooldown leaf runs at steps 0, 120, 240 at 60 Hz and 0, 240, 480 at 120 Hz, PASS; planted `bt_counts_frames` runs every 1.0 s at 120 Hz, FAIL at node 0 |
| `ac3-hashes.png` | redraft A's herd: 64 agents on a 40-node tree, 3,600 steps, 13 full-state hashes at checkpoints every 300 steps; a restore from each of the 12 before step 3,600 gives the straight run's step hashes and later checkpoints, PASS; behave.tree ticks agents in ID order at every step; planted `bt_hash_order` is out of ID order from step 0, its step hashes differ from step 0, FAIL, 12 of 13 checkpoints differ. This machine (macOS arm64) only |
| `ac4-sight.png` | behave.sense walking in and out: first seen at step 242, lost at 601; pacing across 10 m changes seen once against 16 for planted `sense_lose_is_radius`; behind a wall 20 of 20 layouts equal a brute-force segment test, standing targets never seen |
| `ac5-memory.png` | memory age k − 600 from step 600 to 779 with the point held at (5, 1, 0), forgotten (−1) at 780; at most 32 requests a step and 256 of 256 pairs asked in every 8-step window |
| `ac6-pick.png` | behave.pick on #183's level equals the brute-force reference at 50 of 50 seeds, none with its reason at 14; planted `pick_skips_unseen` picks a point the player sees at 14 seeds |
| `ac7-claim.png` | behave.claim gives 3 slots to agents 0, 1, 2 in every read order, frees agent 5's slot at step 500, 0 differences and 0 double holders over 3,600 seeded steps; planted `claim_read_order` differs between read orders at 947 steps, first at step 305 |
| `ac8-checks.png` | behave.reach over 20 runs: redraft A's 9-node tree FAIL naming node 4 (a guard on flag 5, which nothing sets) and node 8 (its leaf); the 8-node tree without it PASS. sense.agree: a seen-only fire leaf (node 3) chosen at target 0 from step 10 behind a 3 m wall FAIL, 50 fails from agent 0, step 10; with no wall PASS |

AC3's Linux x86_64 and headless Chrome legs are not drawn: the picture shows this machine's hashes only. The first draft's AC3 tests and its AC8 behave.reach test are retired in `known-failures/acceptance-1805.json`, so those two pictures draw redraft A's pieces.

Rendering opens the pages through `tests/acceptance/49/browser.ts` and needs `ffmpeg` on the PATH. `render.mjs` writes each file into its output folder (`PAGES` picks some of them); `node scripts/evidence-media.mjs push 1805 <file>...` puts a redrawn one on the ref. To redraw them, copy `pictures/scenes.ts` to `target/evidence-1805/gen.test.ts` and run it (`SCENES` picks parts: `app`, `ac1` … `ac8`), then render:

```bash
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root target/evidence-1805 --testTimeout=3600000
node docs/evidence/1805/pictures/render.mjs target/evidence-1805/scenes.json "$PWD/target/evidence-1805/png"
```
