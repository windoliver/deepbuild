# Blind redraft of #2888's AC3, its bias half

A blind redraft of one sentence of `tests/acceptance/2888/`'s AC3 (`#2888.1b59ec47`), written at `01ae3ae58`: the
base `9ed09eace` (origin/main) plus the first draft, nothing else. The job saw no fix, no branch, no pull request and
no other session's work; it saw the implementer's dispute only as the brief restated it. The sweep test itself and the
8-bit twin stay with the first draft. AGENTS.md (Proof): a dispute about a blind suite goes to a blind redraft of that
job; this is it.

## What was read

- **The issue**, #2888: its account ("their constant bias is `1e-5` … under one 16-bit step of 1.5e-5, so their bias
  has to move with the format"), the Scope line "A map's bias is stated in its own depth steps, so it is never under one
  step of the format the map is made with", AC3, and Proof ("#2033's sweep at 16 bits for each kind of map, with the
  planted 8-bit map and the planted bias failing").
- **The design** (`node scripts/design-section.mjs --issue 2888`): Light policy: local shadows (fixed maps at
  `local_map: 512` when a document names it; "3 MB per point light at 512 px with 16-bit depth"), cascades, the cost
  model. **AGENTS.md.**
- **The first draft**: `../2888/README.md`, `BASE-FAILURE.txt`, `twins/README.md`, `twins.json`,
  `twins/local-bias-under-a-step/lines.json`, `ac3-sweep.test.ts`.
- **#2033** and `../2033/`: `ac3-local-lit.test.ts`, `ac4-local-wall.test.ts`, `helpers.ts` (`localFixture`: the light
  45° up, 1, 4 and 16 m from the subject's surface, power giving its centre 3 lx, range left to the default,
  `local_map: 512`; the filmic look at exposure 0), its README and twins (`no-bias`, `two-metre-bias`).
- **The base, for surfaces only**: `scene3d.wgsl` (`local_lit`, `local_tap`, `cube_tap`, `local_distance`, `castano`,
  `shadow_fs`), `tiles.wgsl` (`tile_lit`, whose constant `1e-5` is the line the issue quotes), `shadow.rs` (`FORMAT`,
  `LOCAL_NEAR = 0.01`, `local_map`, `perspective`), `local.rs`, `lib.rs` (the compare sampler: `LessEqual`),
  `deep-canvas-scene3d`'s `light.rs` (a local light's auto range, `sqrt(power ÷ 4π ÷ 0.05)`, and `follow_exposure`)
  and `look.rs` (exposure as a linear scale, `1 ÷ (1.2 × 2^EV100)`).

## How the half reads

"A planted local bias under one depth step fails it, naming the light": a wrong program whose only fault is a local
map's depth bias (the constant `local_lit` subtracts from the tap's depth before the compare, `t.z - bias`; the issue's
"constant bias", beside the offset along the ray) set under one depth step of the format the map is made with, laid
over the change, must make #2033's unedited sweep fail, and the failure must name the light (#2033's local tests name
"the spot light at N m" or "the point light at N m"). "It" is #2033's sweep; the issue names no other surface for this
sentence.

The bias is not the offset. #2033's account and the base keep them apart: `local_lit` first moves the tapped point
toward the light by (1 + 1.5 · min(tan θ, 4)) texels along the ray (`p = world + select(-ray * (...), n * 1.5 - ray,
curved) * texel`, a texel being 2 · tan(half field) · distance ÷ 512), then compares at `t.z - bias`. A twin that also
took the offset away would break a second rule, and would be #2033's own `no-bias` twin.

## The dispute, checked

The implementer says the first draft's twin (`t.z - 0.5 / 65535.0` in the tent and Castaño lookups, the offset kept)
passes #2033's sweep over their change, whose local maps are `Depth16Unorm` holding distance from the light ÷ the far
plane, so a step is far ÷ 65,535 at every distance; and that no sweep test can tell a bias of half a step from a
correct one there. **I agree, and the reason is stronger than the dispute states.**

1. **Over a map holding distance ÷ far, the offset is several steps at every light the sweep names.** The far plane is
   the light's range; #2033 names none, so it is the auto range, `sqrt(power ÷ (4π · 0.05))`, scaled by
   `follow_exposure` at the look's exposure 0 (linear 1 ÷ 1.2): 57.1 × the light's distance from the subject's centre,
   79 m to 971 m across the sweep (not the 20 m the dispute supposes). One 16-bit step is 1.2 mm to 14.8 mm; a texel
   (tan of the half field is 1 for the spot's 45° cone and for a cube face) is 3.9 mm to 66 mm where the sweep judges.
   A step is 0.22 to 0.45 of a texel (`BASE-FAILURE.txt`, the table), so the offset of at least one texel is 2.2 to 4.5
   steps. A receiver's own stored depth is off by at most one step whatever the rounding, so with the offset alone,
   and a bias of zero, no lit face can self-shadow; and a smaller bias moves no compare toward a leak, so #2033's wall
   can't see it either. Every bias from zero up to one step reads the same in every frame of the sweep.
2. **Even over the base's perspective depth at 16 bits, half a step may not stripe a lit face.** There a step is 0.4
   to 6.6 texels, so the offset no longer covers it. But a stored depth rounded to nearest is off by at most half a
   step, so a compare at `t.z - 0.5 step` from a point already moved toward the light is never behind it; and if the
   device also rounds the compare's reference to the format, the compare is monotone and even a bias of zero leaves a
   texel's own face lit. The first draft's twin then bites only if the device truncates depth. Which the Metal device
   does was not measured (What was run, below): this point is arithmetic, and the redraft's choice doesn't rest on it.
3. **No frame can tell a bias just under one step from one step**: with round-to-nearest storage any bias of half a
   step or more leaves no quantization acne, whatever the offset. The Scope's rule ("never under one step") is a
   margin, not a boundary a frame shows. A test reading the bias's value from the shader's source would test the
   implementation, not behavior (AGENTS.md, Proof), and the bias is reported on no surface (a frame's `locals` name a
   map's light and kind, not its bias).

## What was run

The numbers in point 1 are arithmetic from the base's code, in `BASE-FAILURE.txt`. Two stand-ins on the Metal device
were planned and **not run**: the throttle held the build request 26 minutes with no grant (other sessions held every
build slot), and it was stopped by its PID with the base restored. Neither is the change, which is unseen:

| Stand-in | Lines over the base | What it would show |
|---|---|---|
| S1 | `shadow.rs`: `FORMAT` = `Depth16Unorm` (every map 16-bit, perspective as at the base) | whether the base's own bias, 0.075 of a 16-bit step at 16 m, stripes #2033's 16 m lights: the issue's premise |
| S2 | S1 plus the first draft's `local-bias-under-a-step` lines | whether half a step stripes anything over a 16-bit perspective map: point 2 |

Neither bears on point 1, which is about a map holding distance ÷ far, the change's kind as the implementer reports it.

## What this redraft chooses

- **No test file and no twin.** Over a change whose local maps hold distance ÷ far at 16 bits, no wrong program that
  breaks only "the local bias under one depth step" can fail #2033's unedited sweep (above, 1), and the issue names no
  other surface for the sentence. A new fixture made to show it (a light far nearer its subject than its range ÷ 256,
  so a step outweighs the offset) would add an expectation the issue doesn't state, and would still pass every bias of
  half a step or more (above, 3). A test that reads the shader's constant would test implementation.
- **The half reads INCONCLUSIVE over such a change**, never PASS: its planted program can't be shown failing by the
  oracle the issue names. The PR says `Part of #2888` for AC3's last sentence, unless the owner rewords it or approves
  dropping it (AGENTS.md: criteria are never dropped without the owner). Two rewordings that a test could hold, for
  the owner to pick from, not chosen here: (a) "a planted local lookup that keeps the offset along the ray but drops
  the bias passes #2033's sweep only where one depth step is under the offset", which is what point 1 says and adds no
  check; (b) a fixture of the issue's own choosing with a named long `range`, where a planted bias of zero steps
  stripes a lit face and a bias of one step doesn't.
- **The first draft's `local-bias-under-a-step` twin should be retired** for this criterion: over a distance ÷ far
  change it reads the same as a correct program in every frame of the sweep (it survives, which proves nothing), and
  over a perspective 16-bit change it may bite only if the device truncates depth (point 2, not measured). Retiring it is the lane lists' and the owner's step; this redraft edits neither
  `scripts/lanes-lists.mjs` nor the first draft.
- **Tiles** (`tile_lit`, the constant `1e-5` the issue quotes) are drawn only under `local: auto` for documents that
  name no `local_map`. #2033's sweep names `local_map: 512`, so it never draws a tile, and no planted tile bias could
  fail it either. If the change makes the atlas 16-bit, its bias rule is equally unheld by the sweep.

## How this differs from the first draft

The first draft planted half a 16-bit step in `local_lit`'s compares and expected it to fail over the change's 16-bit
maps; its README notes it passes at the base. It assumed perspective local maps, where a step at 16 m is about 6.4
texels, and it didn't weigh the rounding: half a step under round-to-nearest storage is never a stripe. This redraft
reads the same sentence, finds that no twin breaking only that rule can fail the named sweep over a distance ÷ far
change (and that the first draft's may not fail it over a perspective one either), and leaves the half open for the
owner rather than holding it with a twin that proves nothing.

## Run

Nothing in this folder runs. To run a stand-in: lay its lines (the table above) over the base, then

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --wait 60 -- cargo build --locked --bin deep-gpu
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/2033/ac3-local-lit.test.ts \
  tests/acceptance/2033/ac4-local-wall.test.ts --testTimeout=1200000 --no-file-parallelism --reporter=verbose
```

and restore the base.
