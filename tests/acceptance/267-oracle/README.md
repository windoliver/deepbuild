# Acceptance tests for #267, Oracle lane: the upstream normal-matrix test, held against the stretched sphere we draw

Written first, blind, from four sources:

- issue #267 ("Particles that land on walls, undersides and floors under a bridge, and mesh drops stretched along their
  velocity");
- its Oracle page, `doneright/oracles/issues/267.md` on branch `doneright` of `DeepBuildAI/deepbuild`;
- the lines that page pins of the one upstream file, read from the vendor copy on that branch;
- the #267 suite's surface (`tests/acceptance/267/README.md`, written by the same job) and base commit `d63e9cdf0`.

The job never saw an implementation of #267; none existed, and no other worktree, branch or pull request was read.
#136's rule applies: a linked test counts only when run against our output. So the case here draws our stretched
sphere with `deep-gpu` and asserts on the transform our program reports and the radiance it draws. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The page links one upstream test, to criterion 6 of 8. The other seven have none (the page's "No upstream test" table)
and stay with `tests/acceptance/267/`, as do criterion 6's own radiance comparison and planted twin, which the page
calls ours.

## Sources

| Criterion | Upstream, pinned | File | Use | Here |
|---|---|---|---|---|
| 6 | three.js, `65c4864bb3bd4309257d41c6e54f4403dc57f255` | `test/unit/src/math/Matrix3.tests.js`, lines 323 to 341: the test `getNormalMatrix` | port | `normal-matrix.test.ts` (1 test), `case.json` |

**What is copied.** The 25 stored numbers of that test and nothing else: the 4 × 4 matrix it sets (2, 3, 5, 7; 11, 13,
17, 19; 23, 29, 31, 37; 41, 43, 47, 57, row by row) and the 3 × 3 normal matrix it expects, in `case.json` with the
commit, file and lines they come from. No upstream code is copied or run. The rule the upstream test checks, that a
matrix's normal matrix is the inverse transpose of its upper 3 × 3, is written out in the test file as `normalMatrix`.
The vendor copy holds no license file; the upstream project states the MIT license, as this job knows it. Numbers
alone are copied, so no notice is carried in the receiving file.

## Run

```sh
npm ci                      # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/267-oracle --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/267-oracle/tsconfig.json
rm -rf tests/acceptance/267-oracle/node_modules
```

The file imports the #267 suite's helpers (`../267/helpers.ts`), so both lanes build and ask the same binary the same
way: `cargo build --locked --bin deep-gpu` once, copied out, a 60-minute timeout. The folder runs alone by its own
`lane.json`: it builds the binary and draws on the Metal device. Off macOS, or where a reply says
`unsupported_platform`, the test fails with a message starting `INCONCLUSIVE:`, never passing. `BASE-FAILURE.txt` holds
its one run at the base.

## The surface under test

The #267 suite's (its README: The surface under test), with nothing added:

- `streakDoc`: a sphere mesh of radius 1 m moving at 10 m/s along x with `stretch: {shutter: 1}`, under a sun from
  (1, 1, 0) ÷ √2, a white diffuse material and no ambient light, and the same document with the material unlit;
- `view3d`'s `particles.streak.mesh[0].linear` at frame 15 of 30 fps: the 3 × 3 our program applies to the sphere's
  own vertices;
- `view3d`'s linear target of that frame: the radiance at a pixel, and the unlit picture's outline.

## Criterion to test

The test carries criterion 6's ID, `#267.d7ff2799`, the one the page links this source to.

| ID | Test | Upstream | Ours |
|---|---|---|---|
| `#267.d7ff2799` | `normal-matrix.test.ts` | `getNormalMatrix`: the normal matrix of a 4 × 4 matrix equals the inverse transpose of its upper 3 × 3, against stored values | See the list below |

What the test does, in order:

1. **The rule against the stored values.** `normalMatrix` of the stored 4 × 4 matrix equals the stored 3 × 3 within
   1e-12 on every entry. This needs no binary and holds at the base; it pins the rule as written here to upstream's
   numbers.
2. **Our transform.** The lit frame's `mesh` holds one row; its `linear` makes the unit sphere 2 × |row 0| long along
   x, which is the length the unlit outline draws and 12 m, each within two pixels (0.04 m).
3. **The rule against our radiance.** At the sixteen points the #267 suite samples (its README: where a point on the
   drawn ellipsoid comes from), the pixel centre's offset (dx, dy) from the shape's centre is carried back through the
   inverse of our `linear` to the sphere point p it came from, the one facing the camera; the normal is `normalMatrix`
   of our `linear`, set in a 4 × 4 with no translation, applied to p and normalized. Each point's radiance over n · l
   for that normal is within 1% of the median of the sixteen.

So the rule is held to upstream's stored numbers and then to what our program draws from the transform it reports.

## Wrong programs

| Wrong program | What catches it |
|---|---|
| normals transformed by the stretch itself, normalize(6 × x0, y0, z0) (the #267 suite's planted `stretch_normals_by_scale`) | step 3: the sixteen ratios spread far past 1%, each failure naming the material `white` |
| normals left as the sphere's own | step 3 |
| a reported `linear` that is not what is drawn (a stretch reported and not drawn, or drawn and not reported) | step 2 |
| no stretch, as the base | step 2's `mesh` row is absent (the base); with rows, 2 m is not 12 m |

The binary's planted twin is run by `tests/acceptance/267/ac6-streak.test.ts`, not here.

## Readings where the port leaves a choice

- **Which matrix is "ours".** Upstream's test feeds a matrix to a function. Our program has no call that takes a
  matrix, and the criterion needs none, so the matrix is the one our program reports for the mesh particle it draws,
  and the function's result is held to the radiance that draw gives.
- **Row by row.** The stored numbers are in the order the upstream test's `set` calls list them, which is row by row;
  read so, the inverse transpose of the upper 3 × 3 gives the expected matrix to 1e-15.
- **The tolerance on the stored values**, 1e-12, is this job's; the pinned lines don't show the upstream comparison's.
- **Scale.** A normal matrix times any positive number gives the same normal once normalized, so a program whose
  normals take the inverse of the scale along the velocity alone agrees with the inverse transpose.

## Not tested

The rest of the upstream file. A matrix with a rotation off the axes or a negative determinant (the #267 suite's
criterion 5 turns a mesh off the axes, and reads no normals).

## What the implementer adds outside this folder

Nothing.
