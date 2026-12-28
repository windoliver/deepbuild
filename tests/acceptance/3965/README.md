# Acceptance tests for #3965: ordered animation layers (`anim.layer@1`), evaluated purely at t

Written first, from issue #3965 (its Scope, its Fields, its four acceptance criteria and its Proof line), the design
sections it names (docs/canvas-primitives.md: Clip, Placement, Placement: order-free mix, Placement: only, Channel and
key, Item and kind, Path and handle, ID and sub-address) and base commit `63fc6484723e` ("Merge pull request #5122 …",
origin/main), by a job that never saw an implementation; none existed, and no other branch, worktree or PR was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

Run: `npx vitest run --root tests/acceptance/3965 --no-file-parallelism` (each file builds `deep-motion` once in its
`beforeAll`, `cargo build --locked --bin deep-motion`). Type-check: `node node_modules/typescript/bin/tsc -p
tests/acceptance/3965/tsconfig.json`. The base run is in BASE-FAILURE.txt: all 6 tests fail on an assertion in this
suite's files.

## Criterion IDs

The ID rule of scripts/spine.mjs and scripts/proof-change.mjs: `#3965.` and the first 8 hex digits of the sha256 of the
criterion's text, trimmed, its whitespace runs as one space. Every test title starts with its ID.

| ID | Criterion |
| --- | --- |
| `#3965.218aa7e5` | 1: the 3-layer stack seeks as it plays, within 1e-5 of an f64 reference blend |
| `#3965.df75e4f9` | 2: removing the muted layer is byte-identical over 120 frames; solo on layer 2 evaluates it alone |
| `#3965.fa47abef` | 3: two adjacent strips on one layer meet cleanly at the exact boundary flick |
| `#3965.82e756cc` | 4: the planted twins (written by the implementer, not here; see below) |

## The surface under test

`deep-motion eval` (crates/deep-motion: one JSON line `{doc, times}` in, one answer line out), the surface the
Placement and Clip suites (#391, #491, #492) drive. Each answer must be `{ok: true, frames: [{t, items}]}`, one frame
per time in order. A test reads, per bone item, `items.<bone>.params.quat` (`[x, y, z, w]`) and `items.<bone>.at.pos`
(`[x, y, z]`); "bone transforms" are those two fields, and "byte-identical" compares their JSON text.

## Choices where the issue is open (an implementer must honour these)

1. **Where a layer lives.** `anim.layer@1` is an item kind (`family.name@major`, Item and kind), so each layer is an
   item in `items`: `{id, kind: 'anim.layer@1', name, order, params: {target, order, blend, influence?, mute?, solo?,
   mask?, placements}}`, its fields from the issue's Fields line in `params` (Item and kind: "params: object, per the
   kind's schema"). The item's own `order` and `params.order` hold the same key (`a0` walk, `a1` wave, `a2` muted).
2. **The rig and its bones.** No crate reaches a skinned bone through `deep-motion`; as in #492 (its README, Choices,
   the bone), a bone is a `rect@1` item whose `params.quat` is its rotation and `at.pos` its translation. The rig is a
   `group@1` item `rig` at the origin; the bones `hips, spine, arm_l, arm_r, leg_l, leg_r` have `parent: 'rig'`, bind
   quaternion identity and bind positions in `BIND` (helpers.ts). Every layer's `target` is `rig`.
3. **Placements in a layer.** `placements: [placement]` is a list of Placement objects inline:
   `{clip, slots: {slot → bone ID}, start}`, the clips in the document's `clips` section (Clip), their channels on
   `slot:<bone>/params/quat` (type `quat`, linear keys, shorter-arc slerp) and `slot:<bone>/at/pos/<k>` (type `f32`).
4. **The mask.** `mask: [path]` holds the full paths the wave writes on the bones it keeps:
   `items/spine/params/quat`, `items/spine/at/pos/1`, `items/arm_l/params/quat`, `items/arm_r/params/quat` (Path and
   handle). The wave clip also keys `leg_l` and `leg_r` (rotation, and `leg_l`'s x), which the mask must keep off.
5. **What an add layer adds.** Placement's add rule with the layer's influence as w: v + w (v_clip − v_ref) and
   q · slerp(identity, q_ref⁻¹ · q_clip, w), v_ref the clip's first key. The wave's first keys equal the bind pose
   (identity rotations, `spine` y = 130), so `add_from: first` and `bind` agree. w = 0.75.
6. **Solo.** "Evaluates layer 2 alone" is read as: the same bones, byte for byte, as a document whose only layer is
   layer 2, which is layer 2's add over the bind pose.
7. **Strips.** "Two adjacent strips on one layer" are two placements in one `replace` layer's list on `arm_r`, the
   first from 0 s for its clip's 1 s span, the second starting at `1s`. Active on [start, start + span) (Placement), so
   at the boundary flick 705,600,000 only the second writes.

## The tests

| File | Test | ID | What it proves |
| --- | --- | --- | --- |
| seek-play.test.ts | direct seek to t = 1.75 s and play from 0 give the same bone transforms, within 1e-5 of the reference | `#3965.218aa7e5` | Walk (replace) + wave (add, masked to spine/arms, influence 0.75) + muted replace layer. One line plays 43 frames at 24 fps, 0 to 1.75 s; another seeks to 1.75 s alone. Every bone's transform at 1.75 s is byte-identical in both, and the seek and every played frame match the f64 reference blend (helpers.ts `reference`) within 1e-5. |
| seek-play.test.ts | the wave's mask keeps its leg keys off the leg bones, which carry the walk alone | `#3965.218aa7e5` | At 1.75 s the legs match the walk alone within 1e-5, while the reference shows the unmasked wave would move them by more than 0.01; arm_r does move. An evaluator that skips mask filtering fails here (criterion 4's second plant). |
| mute-solo.test.ts | removing the muted third layer gives byte-identical bone transforms across 120 sampled frames | `#3965.df75e4f9` | 120 frames at 30 fps (0 to 3.967 s) of the stack with and without the muted layer: every bone's JSON equal at every frame, and the stack matches the reference (so a program that moves nothing can't pass). The muted layer turns every bone 90° about y and drops the hips, so blending it at any epsilon weight changes bytes (criterion 4's first plant). |
| mute-solo.test.ts | solo: true on layer 2 evaluates layer 2 alone | `#3965.df75e4f9` | The stack with `solo: true` on the wave against a document holding the wave layer only, over the same 120 frames: byte-identical, and within 1e-5 of the wave over the bind pose. |
| strips.test.ts | at the exact boundary flick only the second strip writes: no double blend, no gap | `#3965.fa47abef` | At 1 s − 1 flick, 1 s and 1 s + 1 flick: at the boundary arm_r's x is exactly 100 (the second strip's first key; a gap leaves 20, the first strip 60) and its rotation 90° about z within 1e-5; either side matches the one active strip. |
| strips.test.ts | every frame of the two strips reads exactly one strip, the boundary frame included | `#3965.fa47abef` | 48 frames at 24 fps over [0, 2 s), frame 24 on the boundary: each matches the one strip active there within 1e-5. |

The reference math was cross-checked once, outside this suite, against the base's own add placements (#492) on an
equivalent document with the wave's masked channels only: largest difference 1.4e-14. Expected values come from the
issue's text and that math, never from an implementation.

## Criterion 4 and the oracle

Criterion 4 is proven by planted twins the implementer writes (an evaluator that blends a muted layer at epsilon
weight; one that skips bone-mask filtering); the tests above are the ones those twins must fail: the first plant at
mute-solo.test.ts's byte comparison, the second at seek-play.test.ts's leg check and reference comparison.

The issue's Oracle names upstream tests for 3 of 4 criteria in `doneright/oracles` (DeepBuildAI/deepbuild,
`doneright/oracles/issues/3965.md`). This repo has no runner for them (#136), so that lane reads BLOCKED with one unblock
ask; nothing is ported here.

## The Proof line

The issue says that on the merge base `anim.layer@1` is refused as `unknown_kind`. That is the core check's notice for
an unregistered kind; `deep-motion eval` at the base accepts the documents and passes each layer item through
untouched, so no layer writes a bone and every test fails at its comparison with the reference (BASE-FAILURE.txt).
