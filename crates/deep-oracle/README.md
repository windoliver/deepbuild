# deep-oracle

## What it is for

The perceptual oracle (#460): the test code the oracle lanes and the GPU goldens judge a frame through. FLIP comes from the nv-flip crate, which builds FLIP's own C++ at a pinned commit, at FLIP's own viewing conditions. Around it sit:

- ΔE2000 with the exposure removed;
- the structure score (GMSD);
- the crushed-black share;
- silhouette IoU from the `object_id` passes;
- the blank guard, which is #377's guard from deep-gpu;
- the guards' five planted frame edits;
- the truth lane's regions (#1396): the masks its traced reference gives, ΔE2000 and SSIM pooled on each, and their pictures.

`deep-oracle check` runs FLIP's own test on this oracle before a lane trusts it. `flip`, `delta-e2000` and `compare` are the oracle lane's surfaces (`scripts/oracle-lane.mjs`), and `truth` is the truth lane's (`scripts/truth-lane.mjs`). The suites in tests/acceptance/460, 460-oracle and 460-trail drive it.

## Where new code goes

- `src/flip.rs`: the one FLIP function and its pooling; the goldens (`deep-gpu-layer`) and the lanes both call it, so a second FLIP never lives anywhere else.
- `src/lab.rs`: sRGB, CIELAB and the ΔE formulas.
- `src/metrics.rs`: a frame's numbers. `src/twins.rs`: the planted frame edits, one per guard.
- `src/truth.rs`: the truth lane's masks, pools and pictures.
- `src/lib.rs`: `check` and `compare`. `src/main.rs`: the command line.

## What it may import

deep-gpu (the blank guard), deep-pixels (as `image`), nv-flip, serde_json and sha2. deep-gpu-layer imports it for the goldens; nothing in the app does.

## Deviations

- FLIP's reference pair is fetched on first use through `scripts/fetch-lock.json` into `~/.deepbuild/fetched/flip/<commit>/images/`, never committed; `check` is BLOCKED, naming the fetch, until it is there.
