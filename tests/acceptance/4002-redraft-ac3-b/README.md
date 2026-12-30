# Second blind redraft of #4002's AC3 defaults test

Redrafts the first test of `tests/acceptance/4002/ac3-bounds-lobes.test.ts`, "AC3 #4002.2bf85196 left at its defaults the
tree is that of train_samples 16, max_nodes 32,768 and bsdf_fraction 0.5, within 32,768 nodes", which the implementer
disputes. Written blind from issue #4002, the design sections it links (Path-traced finals in `docs/technical-design.md`,
Export: path-traced finals in `docs/canvas-primitives.md`), the base commit and the first draft's suite. No implementation
branch, other redraft, worktree, PR or session's work was read.

## Judgment

The dispute holds. The first draft asserts that `bsdf_fraction: 0.25` renders another frame hash than 0.5, but #4002's
scope is the training pass and the tree it builds, its receipt fields are `guiding_tree_sha256` and `guiding_nodes`, and
none of its criteria or design lines has the guiding settings change the traced frame (guided sampling is not in its
scope). So that assertion tests something the issue does not ask for, and a correct builder could fail it.

This redraft keeps what the issue does name: `guiding: {}` builds frame 15's tree with the same `guiding_tree_sha256` and
`guiding_nodes` as the stated defaults `{train_samples: 16, max_nodes: 32768, bsdf_fraction: 0.5}`; `train_samples: 8`
builds another tree than 16, so a builder that ignored the field could not pass the comparison by building one fixed
tree; and the default tree holds between 1 and 32,768 nodes. `bsdf_fraction` is stated among the defaults only: no
surface the issue names shows its effect, so nothing asserts one. The first draft's frame-hash equality is left out too:
it holds whether or not guiding exists, so it proves nothing for this criterion.

## Surfaces

The first draft's assumed surfaces, unchanged (`tests/acceptance/4002/README.md`, "Assumed surfaces" 1 and 2): a guided
final is #178's `view3d` final call with `export.path.guiding` set, through `deep-gpu run --ray-verdicts` in a test-seam
build; `receipt.final.guiding_tree_sha256` and `receipt.final.guiding_nodes` hold one entry a frame from `from` on. The
fixture is the first draft's `room`, copied into `helpers.ts` here.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/4002-redraft-ac3-b \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4002-redraft-ac3-b/tsconfig.json
```

A build with no grant reads `INCONCLUSIVE:`; a machine other than macOS, or an adapter with no ray queries, reads
`BLOCKED:`. Not run here: this job ran no build, no test and no `tsc`. At the base the test should fail for the missing
surface (`path.guiding` and the receipt's `guiding_*` fields do not exist).
