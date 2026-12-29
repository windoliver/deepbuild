# Acceptance tests for #4002: a deterministic per-frame guiding tree for path-traced finals

Written blind, before any implementation, from issue #4002, the design sections it links (Path-traced finals in
`docs/technical-design.md`, Export: path-traced finals in `docs/canvas-primitives.md`), the shipped suites `1391/` and
`178/` for the harness, and the base commit `d9bef6de06`. No other branch, worktree or PR was read. The implementer never
edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## Criteria

IDs are the first 8 hex digits of SHA-256 of each criterion's text, as in #178's and #1391's suites.

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 1 | `#4002.da8e04e4` | `ac1-frame-alone.test.ts` | frame 15 rendered alone and frame 15 of frames 0 to 29 give one `guiding_tree_sha256`, while frames 14 and 15 of the sequence give two | none named |
| 2 | `#4002.dde6ba9d` | `ac2-threads.test.ts` | frame 15 trained on 1 thread and on 8 gives one `guiding_tree_sha256` and one `guiding_nodes` | none named |
| 3 | `#4002.2bf85196` | `ac3-bounds-lobes.test.ts` | `guiding: {}` builds the tree and frame of `{train_samples: 16, max_nodes: 32768, bsdf_fraction: 0.5}` within 32,768 nodes (and `train_samples: 8`, `bsdf_fraction: 0.25` change them); `max_nodes: 64` holds a tree that otherwise grows past 64; every lobe pdf of frame 15's tree integrates to 1.0 within 1e-4 | none named |
| 4 | `#4002.333e035e` | `ac4-planted.test.ts` | criterion 2's comparison fails under `train_in_completion_order`, criterion 1's under `tree_kept_from_previous_frame`, each naming `guiding_tree_sha256` | `train_in_completion_order`, `tree_kept_from_previous_frame` |

`twins.json` maps criterion 4, the one that names planted programs, to them. Criterion 4 is met when the honest
comparisons of criteria 1 and 2 (`frame15AloneAgainstSequence`, `oneAgainstEightThreads` in `helpers.ts`, the same
functions `ac1` and `ac2` call) fail under the named twins.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/4002 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4002/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`. A build with no grant reads `INCONCLUSIVE:`, a
machine other than macOS reads `BLOCKED:`, and an adapter with no ray queries reads `BLOCKED:`. `lane.json` runs the folder
alone, since it shares the GPU.

Not run here: this job ran no build and no test, and no `node_modules` was in its worktree, so `tsc` was not run either.
`BASE-FAILURE.txt`, the reading at the base, is owed: it is taken later in a coordinated run. At the base every test should
fail for the missing surface (`--training-threads` is unknown to `deep-gpu run`, and `path.guiding` and the receipt's
`guiding_*` fields do not exist).

## Fixture

`room`: a closed 2 m box, white with a red and a green wall and two white blocks, lit only by a 0.1 m point lamp under the
ceiling, under a black sky, so most light on the walls is indirect. 160 × 96, 30 fps, `path {samples: 64, bounces: 4}`;
the camera pans 0.8 m along x over frames 0 to 30, so neighbouring frames see different pixels and build different trees.
`match` is widened to `{iou: 0.9, exposure: 20}`, as #1391's suite does where real time has no light the final has: the
box's bounce light is the final's alone, and final.match is #178's criterion, not this one's.

## Assumed surfaces

The issue and design name `export.path.guiding: {train_samples: u16 = 16, max_nodes: u32 = 32768, bsdf_fraction: f32 =
0.5}` and the receipt's `guiding_tree_sha256` and `guiding_nodes`. The rest is this job's choice, each the nearest
extension of the base's `deep-gpu run` `view3d` final and of #178's probe calls.

1. **A guided final** is #178's `view3d` final call (`class: "export"`, `export: {frames: "path_traced", path: {samples,
   bounces, guiding}, match}`) with `path.guiding` set; `guiding: {}` takes every default.
2. **`receipt.final.guiding_tree_sha256`** is a list with one SHA-256 a frame, frames `from` onward, in the order of
   `frame_hashes`: the digest of that frame's tree bytes. **`receipt.final.guiding_nodes`** is a list laid out the same
   way, the node count of that frame's tree (every node, inner and leaf). "Tree memory within `max_nodes`" is read as
   `guiding_nodes ≤ max_nodes`.
3. **The training thread count** is set by `deep-gpu run --training-threads <n>` in test-seam builds, beside the base's
   `--ray-verdicts`. Without it the run picks its own count.
4. **The lobe probe.** `{call: "final_guiding", frame: <n>, directions: <path>}` beside the guided final call's own
   fields (`doc`, `look`, `size`, `fps`, `from`, `frames`, `export`) builds frame `n`'s guiding tree as that final does
   and answers `{tree: <sha256>, nodes, lobes, pdf: <sha256>}`. `tree` is the same digest as the receipt's
   `guiding_tree_sha256` for that frame, `nodes` the same count as `guiding_nodes`, `lobes` the number of directional
   lobes (one a leaf), and `<pdf>.f32` in the call's `out` folder holds little-endian f32 values lobe by lobe, then
   direction by direction in the order of the `directions` file: each lobe's directional pdf per steradian over the whole
   sphere, in world space, at that direction. `directions` is a file of little-endian f32 `x, y, z` unit vectors.
5. **The quadrature.** The test sends the centres of an equal-area grid of 512 rows in z (cos θ, from −1 to 1) by 1,024
   columns in φ, and sums pdf × 4π ÷ 524,288. A lobe stored as a quadtree over the (z, φ) square to depth 9 is
   integrated exactly by it; a smooth lobe (a von Mises–Fisher mixture of κ up to a few hundred) to well under 1e-4. The
   lobe test runs at `max_nodes: 64`, so the file stays at most 64 × 524,288 f32 values (128 MiB). A pdf value that is
   NaN, infinite or negative fails the test.
6. **Planted programs** are reached only through `deep-gpu run --planted <name>`, as at the base.

| Name | What it does wrong | Criterion it fails |
| --- | --- | --- |
| `train_in_completion_order` | accumulates training samples in the order the workers finish, not in `(pixel, sample, bounce)` order | 2 |
| `tree_kept_from_previous_frame` | starts frame n's tree from frame n − 1's within one run, so frame 15 in a sequence carries frame 14's | 1 |
