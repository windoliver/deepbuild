# Blind redraft of #486's AC4 and AC5 under the glTF tangent sign (#2142)

Written blind at the base `6f374693a` (main), from issue #486, the design and that base. This folder names AC4
`#486.5d0001c4` and AC5 `#486.c1e9a9b8` and nothing else. The job read no file of `tests/acceptance/486/` (its
`redraft-ac2/` included), no other worktree, branch, pull request or stash, and no evidence of the issue. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## The decision these tests are written for (an input)

The owner's decision of 2026-11-30 (#2142), as this job was given it:

> Every mesh's tangent frame takes the sign a glTF file's TANGENT has. The shader builds the bitangent as
> b = cross(n, t) × w, and under the decision b points toward −v (against dP/dv, where v is uv0's v), as a glTF file's
> tangents give it; a tangent-space normal's +y therefore leans toward −v. On the base, the unit box (`mark.box@1`),
> the cylinder's bottom cap and tangents generated for a mesh without its own have the opposite sign (b along +v),
> while the sphere, the cylinder's side and top cap and file tangents already follow the decision. So an unmirrored
> box face is +1, a box mirrored in one axis is −1.

The base does not follow it yet, so the tests whose outcome rests on the box's sign fail on the base for that reason
alone (`BASE-FAILURE.txt`).

## Sources

- **The issue**, #486: its scope, AC4 and AC5, its proof line.
- **The design**: `docs/technical-design.md#gpu-operator` (the section the issue links;
  `node scripts/design-section.mjs --issue 486` prints nothing, since #486 is closed), and in
  `docs/canvas-primitives.md` the GPU operator's output list and semantics (`coat_normal` bends the coat's lobe alone,
  never the base's; a lobe output only where the material has the lobe) and "Shipped operators and composed graphs:
  pack graphs and step functions" (`core.bump@1 {in: {height: f32 (m), strength: f32}, out: {normal: vec3}}`, a call
  `use(<name>, args)` inlined at check).
- **AGENTS.md**, `docs/parallel-proof.md` ("A suite's own lane file").
- **The base, for surfaces only**: `crates/deep-gpu-layer/src/main.rs` and `session3.rs` (the `--planted` names
  `bump_ignores_handedness` and `coat_normal_bends_base`, each a bit of the light group's planted word),
  `crates/deep-gpu-layer/src/calls.rs` and `view3d/parse.rs` (the `view3d` call and its `linear` and `ids` targets),
  `crates/deep-canvas-scene3d/src/gpu.rs` (`core.bump@1`'s ports, the outputs `normal` and `coat_normal`),
  `crates/deep-canvas-effects/src/graph.rs` and `check.rs` (`use@1`, `repeat@1` with `stop_if`, the `uv0@1`,
  `tangent@1` and `split@1` steps), `crates/deep-canvas-scene3d/src/light.rs` (the material's fields),
  `crates/deep-scene3d-render/src/mesh.rs` (the unit box's faces and uv layout), `scene3d.wgsl` and `op.wgsl` (the
  frame `tangent_to_world` builds, the mirror's sign on w, the base and coat lobes' formulas), and
  `crates/deep-canvas-scene3d/src/scene.rs` (`at.scale`). For the house format: `tests/acceptance/485/`,
  `tests/acceptance/428/` (helpers, README), `tests/acceptance/1297-redraft-2047/README.md`, and the GPU lease file as
  `tests/acceptance/3517/helpers.ts` takes it.

## Criteria to tests

IDs are the first 8 hex characters of SHA-256 of each criterion's text, trimmed and whitespace collapsed. Each test's
name starts with `AC<n> #486.<id>` (`helpers.ts`).

| ID | Criterion (short) | Test, and what it asserts |
|---|---|---|
| AC4 `#486.5d0001c4` | core.bump@1 relief on a 1 m plate and a handedness −1 twin; the planted bump that ignores handedness fails naming the part; the looped call refused | `relief.test.ts` (4): the plate reads handedness +1 and the twin −1; both shade with a normal 11.31° toward −v within 0.5° at 100 interior pixels each; under `bump_ignores_handedness` the twin's normal leans toward +v, 22.6° (± 0.5°) from the analytic one, the check fails naming `twin` and not `plate`; a `core.bump@1` call inside a `repeat@1` with a `stop_if` is refused with `operator_kind_rule` naming the call, while the same repeat with no `stop_if` is not refused by that rule |
| AC5 `#486.c1e9a9b8` | coat 1 and a `coat_normal` 11.31° toward −v under a sun 45° from the normal: the coat's peak moves by the tilt, the base lobe's stays, each within 0.5° of a CPU reference; the planted output bending the base normal fails naming the operator | `coat-normal.test.ts` (2): each lobe's specular peak, as a half-vector, within 0.5° of the CPU reference's (the coat's at the tilted normal, the base's at the plate's); under `coat_normal_bends_base` the check fails naming the operator `coat_tilt` and the base lobe, whose peak has moved with the coat's |

## How each criterion is read

**The parts.** Both criteria shade `mark.box@1` plates, whose top face (+Y) has u along +Z and v running toward −X
(the base's unit box, `mesh.rs`), so −v is +X in the world. Under the decision an unmirrored box face has handedness
+1 and its bitangent points toward −v (+X); a box mirrored in one axis (`at.scale [1, 1, −1]`, so uv0.u runs toward −Z,
"the other way") has handedness −1.

**AC4.**

- *The operators* are written as a document holds an agent's graph, `origin: composed`, and go through the whole
  operator check.
- *The plate and the twin*: two boxes 1 × 0.02 × 1 m, the plate at z = −0.62 and the twin at z = +0.62 mirrored in Z,
  each top face's uv0 spanning its 1 m. One material, a white matte (metallic 0, specular_level 0, so its F0 and F90
  are 0 and it shades as Lambert alone), under the operator `relief`: height `h = 0.2 × uv0.v` (m),
  `use@1 {name: core.bump@1, height: h, strength: 1}`, its `normal` written to the `normal` output.
- *The twin's handedness −1*: the criterion says it, so it is checked, not assumed: an operator writes the emission
  (w + 1) ÷ 2 from `tangent@1`'s w, with no light; on 100 interior pixels the plate reads +1 and the twin −1, each
  within 0.02.
- *Shades with a normal*: the normal the shading used, read from the shading itself. The scene is drawn three times,
  one unshadowed sun each, 55° high at azimuths 0°, 120° and 240°, under a black sky with no ambient. A Lambert
  surface's linear radiance is k × n · l, so the three readings at a pixel give n by solving the 3 × 3 system of the
  suns' directions (photometric stereo); its length drops out. The analytic normal is (0.2, 1, 0) normalized, 11.31° =
  atan 0.2 from +Y toward −v, the same on both parts, since a height that rises along v tilts the surface's normal
  against v whatever frame encodes it.
- *100 sampled interior pixels*: on each part, the pixels whose ray (the base's pinhole: fov across the wider side,
  pixel centres at x + 0.5) meets the top face at least 0.1 m from its edges and whose 5 × 5 block the object-ID target
  gives to the part; 100 of them evenly spaced in row order. Each recovered normal must lie within 0.5° of the
  analytic one.
- *The planted bump that ignores the handedness*: `deep-gpu run --planted bump_ignores_handedness`, which hands the
  operator every tangent with w = +1. On a part whose handedness is +1 nothing changes; on the −1 twin the bump's
  tangent-space y is written in the wrong frame, so its normal leans 11.31° toward +v, 22.6° from the analytic one.
  The same check fails, its failures naming `twin` and none naming `plate`, and the twin's median recovered normal
  is 2 × 11.31° (± 0.5°) from the analytic one with every sampled normal leaning toward +v.
- *Refused, naming the call*: the operator `looped` holds a `repeat@1` with `count: 2` and a `stop_if` whose body calls
  `core.bump@1` as step `bump_call`. Drawing the scene with it is refused: the reply has a `code`, and holds
  `operator_kind_rule` and names the call, by its function `core.bump@1` or its step `bump_call`. The same operator
  with no `stop_if` is not refused with `operator_kind_rule`, so the refusal is the loop's stop and not the call itself
  (whether that operator then draws is not this criterion's).

**AC5.**

- *The plate*: a 3 × 0.02 × 3 m box at the origin, material `lacquer`: coat 1, coat roughness 0.2, metallic 1,
  roughness 0.3, base color pure red, under the operator `coat_tilt`, which writes `coat_normal` = (0, 0.2, 1)
  normalized in tangent space: 11.31° toward −v under the decision (+y leans toward −v). No diffuse (metallic 1) and a
  black sky, so the linear target holds the two specular lobes alone. The coat is uncoloured, so its light is equal in
  every channel: the green channel is the coat (plus the base's Fresnel tail, under 0.3% of its peak), and red less
  green is the base lobe under the coat.
- *Under a sun 45° from the normal*: one unshadowed sun, `rot [−45, 90, 0]`, its light from +X 45° from +Y. The camera
  (800 px square, fov 50°, at (−1.2, 1.4, 0) toward (−0.2, 0, 0)) sees the plate over the view directions that reflect
  the sun both at the plate's normal and at the tilted coat normal.
- *A lobe's peak*: over the plate's top-face pixels (CPU ray inside the face by 5 cm, the ID target agreeing in the
  3 × 3 block), each pixel's half-vector between the sun and the eye, weighted by the lobe's radiance there, averaged
  over the pixels at or above half the lobe's maximum: the facet direction the highlight faces. A peak that "moves by
  the tilt" faces the tilted normal; one that "stays put" faces the plate's.
- *The CPU reference*: the same estimator over the same pixels, with radiances computed in `reference.ts` from the
  geometry and the lobes' formulas: the coat a GGX of α = 0.2² at the coat normal tilted 11.31° toward −v, with
  Kelemen's visibility, Fresnel 0.04 to 1 and its n · l; the base a GGX of α = 0.3² at the plate's normal with the
  height-correlated Smith visibility, under (1 − the coat's Fresnel). The DFG table's energy compensation, a slow
  function of n · v, is left out. Each drawn peak must lie within 0.5° of the reference's.
- *The planted output*: `deep-gpu run --planted coat_normal_bends_base` bends the base lobe's normal with the coat's.
  The check fails, its failure naming the operator `coat_tilt` and the base lobe, and the drawn base peak sits within
  2° of the coat's tilt.

**Wrong programs each test fails on.** The base's box sign (the first AC4 test; the planted AC4 test, where the plate
is the −1 part and the twin the +1; and AC5, whose coat normal then leans toward +v, 22.6° from the reference); a bump
that ignores handedness (the second AC4 test, through the twin); a bump with no effect or the wrong slope (the
second); a loop that isn't refused, or a refusal of every loop (the fourth); a coat normal read in another frame or
not applied (AC5's first); a coat normal that bends the base lobe too (AC5's first).

## Run them

Each file builds `deep-gpu` once, through `scripts/lease` (a build grant of the machine's throttle), copies it out
of `target/` and draws on the Metal device under the machine's GPU lease (`~/.cache/deepbuild-gpu/lease`, waited for
up to 10 minutes, BLOCKED after). Off macOS each test is INCONCLUSIVE. The folder runs alone (`lane.json`).

```
npm ci
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/486-redraft-2142 --no-file-parallelism --testTimeout=600000
```

`reference.ts` imports no vitest.
