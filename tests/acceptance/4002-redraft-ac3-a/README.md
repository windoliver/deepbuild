# Blind redraft a of #4002 AC3: the guiding tree's defaults and bound

Written blind, by a job that saw only issue #4002, the design sections it links (Path-traced finals in
`docs/technical-design.md`, Export: path-traced finals in `docs/canvas-primitives.md`), the base commit `d9bef6de06`
and the first draft's suite in `tests/acceptance/4002/`. No implementation branch, worktree, PR or session was read.

It redrafts one first-draft test, in `tests/acceptance/4002/ac3-bounds-lobes.test.ts`:

> AC3 #4002.2bf85196 left at its defaults the tree is that of train_samples 16, max_nodes 32,768 and bsdf_fraction 0.5,
> within 32,768 nodes

It covers part of criterion `#4002.2bf85196`: "Tree memory stays strictly within `max_nodes`, and every directional
lobe PDF integrates to 1.0 within `1e-4`." The first draft's other two AC3 tests (the `max_nodes: 64` bound and the lobe
integrals) are not disputed and are not redrafted here.

## Judgment of the dispute

The dispute is upheld. The first draft asserts that `bsdf_fraction: 0.25` renders a different frame hash from 0.5, and
that `guiding: {}` and the stated defaults render one frame. Issue #4002's scope is a training pass that records samples
and constructs a per-frame guiding tree, with its digest and node count in the receipt; its criteria speak only of
`guiding_tree_sha256`, `guiding_nodes`, `max_nodes` and lobe pdfs. Neither the issue nor the design says the tree steers
the frame's paths in #4002 or what `bsdf_fraction` does to a frame, so a frame-hash assertion tests behaviour #4002 does
not require.

What #4002 does require of the defaults is that `guiding: {}` means `{train_samples: 16, max_nodes: 32,768,
bsdf_fraction: 0.5}` for the tree, and that the default tree stays within 32,768 nodes. This redraft checks those on the
receipt's two named fields alone:

- frame 15 with `guiding: {}` and with the three defaults stated give one `guiding_tree_sha256` and one `guiding_nodes`;
- `train_samples: 8` builds another `guiding_tree_sha256` than 16, so the equality above cannot pass on a builder that
  ignores `train_samples` (the field that, by the scope, sets the training samples the tree is built from);
- the default tree holds at least one node and at most 32,768.

`bsdf_fraction` appears only as a stated default: nothing in the issue says whether it changes the tree, so no
assertion is made on what another value does.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/4002-redraft-ac3-a \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4002-redraft-ac3-a/tsconfig.json
```

The file builds `deep-gpu` with the test seam through `scripts/lease`. A build with no grant reads `INCONCLUSIVE:`, a
machine other than macOS reads `BLOCKED:`, and an adapter with no ray queries reads `BLOCKED:`. `lane.json` runs the
folder alone, since it shares the GPU.

Not run here: this job ran no build and no test, and `tsc` was not run. At the base the test should fail for the
missing surface (`path.guiding` and the receipt's `guiding_*` fields do not exist).

## Fixture

The first draft's `room`, unchanged: a closed 2 m box lit by one point lamp under a black sky, 160 × 96, 30 fps,
`path {samples: 64, bounces: 4}`, its camera panning along x; frame 15 alone is rendered.

## Surfaces

Only the first draft's assumed surfaces, of which this test uses:

1. **A guided final**: #178's `view3d` final call (`class: "export"`, `export: {frames: "path_traced", path: {samples,
   bounces, guiding}, match}`) with `path.guiding` set; `guiding: {}` takes every default. Run through `deep-gpu run
   --ray-verdicts`, as at the base.
2. **`receipt.final.guiding_tree_sha256`** and **`receipt.final.guiding_nodes`**: lists with one entry a frame, frames
   `from` onward; "tree memory within `max_nodes`" is read as `guiding_nodes ≤ max_nodes`.

It uses neither `--training-threads`, the lobe probe nor the planted programs.
