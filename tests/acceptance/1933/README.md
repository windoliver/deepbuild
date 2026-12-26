# Blind acceptance tests for #1933: constrained poses baked into joint keys at export

Written blind by a job that saw only issue #1933, the design, the base commit `a98f272d5d` and the owner's surface
brief. No implementation of #1933 existed or was read, and no other worktree, branch, stash or PR was looked at. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). The Oracle lane for criterion 4 is `../1933-oracle/`.

## What was read

- Issue #1933: scope, the five criteria and the Proof line.
- `node scripts/design-section.mjs --issue 1933`: Export: glTF, Constraint: bones, Clip, Skinned playback.
- `AGENTS.md`, its Proof section above all; the Oracle page for #1933.
- For surfaces only, at the base: `../434/motion/` (the export scenario, the .glb reader, `roundtrip.keys`),
  `../434/export/helpers.ts` (the pinned Khronos validator), `../527/constraints/` (bone constraint spellings),
  `../527/placements/` (the spine, neck and head rig, `blend: add` with `only`, `limit {rot}`, `from_asset` clips,
  the bone_map job), `../526/evaluation/rig.ts` (the .glb writer), `../1938/helpers.ts` (deep-show's build and `run`),
  and `crates/deep-show/src/export/gltf.rs` (how the base reads `gltf.clips`).

Helpers come read only from those suites. `helpers.ts` here holds the character rig, the scene documents, the export
scenario, the closed forms, a key-by-key pose reader over the written file and the receipt and issue readers.

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed).

| AC | ID | File | Tests (twin last) |
|---|---|---|---|
| AC1 | `#1933.13eb52b1` | `ac1-reach-arm.test.ts` | The character's arm (`shoulder` at the origin, `elbow` 0.30 m and `wrist` 0.25 m further along +x), its clip `hold` holding it straight, `reach2` on `figure#shoulder`, `figure#elbow`, `figure#wrist` toward `cup` sliding 0.35 → 0.50 m along x over 2 s with pole `hint` at (0, 1, 0) m; export clip `act` `{clip: hold, targets: joints, span: [0, 2], sample: 120, loop: false}`. Read from the file: every channel of `act` holds 241 LINEAR keys at k ÷ 120 (f32), no scale channel, shoulder and elbow have rotation channels; at every key the elbow's bend (the angle between shoulder→elbow and elbow→wrist) is 180° − acos((a² + b² − d²) ÷ 2ab) within 0.01°, and the wrist is within 0.1 mm of (d, 0, 0). Twin `bakes_without_constraints`: `failed` `asset.roundtrip` with a `roundtrip.pose` issue on `act` at `key: 0` whose `node` is a joint of the chain |
| AC2 | `#1933.6c8d2172` | `ac2-look-limits.test.ts` | The same export: `figure#head` at (0, 1.6, 0) m with `look_at` on `subject` at (x, 1.6, 2) m, x from −2 to +2 m over 2 s, yaw limits ±30°: at every key the head's world forward (+z) yaws clamp(atan2(x, 2), −30°, 30°) within 0.01°. Twin `drops_look_limits`: a `roundtrip.pose` issue with `node: figure#head`, `key: 0` and `degrees` 15 within 0.01 |
| AC3 | `#1933.bc96fc2a` | `ac3-limited-nod.test.ts` | #527's `neckGlb` (hips, spine, neck, head; base holds the head at 6°, the nod keys 0°, 8°, 0°) as item `walker` with its bone_map, `nod` placed `blend: add, only: [head]` over `base`, `limit {rot}` ±10° about x on `walker#head`; export clip `nod`: the head's pitch in the neck's frame is 10° at key 120 within 0.01°, and #527's limited sum at every key. Twin `bakes_before_limit`: a `roundtrip.pose` issue naming `walker#head` |
| AC4 | `#1933.def29a04` | `ac4-receipt-loop.test.ts` | The character exported with `act` and `cycle` (the same, `loop: true`), and the same figure with `gltf: {}` in the same run: `baked.act` is `{samples: 241, constraints: ['constraints/reach', 'constraints/look']}`, `baked.cycle.samples` is 240; the pinned Khronos validator reads no error in the file; the file uses no extension the no-clip export doesn't; every channel targets `rotation` or `translation` with no extension; `act`'s channels hold 241 keys, `cycle`'s 240 at k ÷ 120, none at 2 s. Twin `drops_closing_key`: a `roundtrip.keys` issue with `clip: act` and `keys: 240` |
| AC5 | `#1933.ed6e62ed` | `ac5-pass-through.test.ts` | The same character with no constraint, exported with `act`: `baked` is `{}`; `act` holds exactly the delivered `hold` clip's channels, each on `figure#<bone>` with the delivered interpolation, key times and values equal bit for bit (the wrist's twist keys at 0, 0.25, 1.125 and 2 s), its sampler accessors of the delivered component types. Twin `resamples_every_clip`: a `roundtrip.keys` issue with `clip: act` |

`twins.json` lists each criterion's planted switch.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1933 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1933/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show --no-default-features --features full`, through
`../1938/helpers.ts`), so `lane.json` runs the suite alone. Nothing draws; AC4 reads the pinned validator from
`~/.cache/deepbuild-acceptance` or fetches it by its pinned hash through `../434/export/helpers.ts`. Each test writes
into its own temporary folders and deletes them. The suite strips `GIT_*` from its environment.

## At the base

`BASE-FAILURE.txt`: INCONCLUSIVE, not run. The test grant came after 57 of the throttle's 60 minutes, deep-show's
first build had just started when the hour for testing ran out, and the run was stopped by PID. Read from the base's
code, not observed: every clean test should fail because the base refuses `sample: 120` with `bad_gltf` (it reads
`sample` only as `[num, den]`) and writes no `baked`, and every twin because `deep-show run` refuses the five planted
names with `bad_input`.

## Surfaces this job invented beyond the brief (mine)

- One character rig for AC1, AC2, AC4 and AC5: joints `shoulder`, `elbow`, `wrist`, `neck`, `head` in one skin, the
  item `figure` at the origin; its asset clip `hold` keys the shoulder at rest and twists the wrist about its own x
  axis (0°, 20°, −15°, 10° at 0, 0.25, 1.125 and 2 s), so the arm stays straight along +x and AC5's pass-through has
  uneven key times to keep. The bend and the wrist's place are read from joint positions, so the twist doesn't touch
  them.
- Document spellings: `assets.rig` with `from_asset: {asset: 'rig', animation}` clips, a placement
  `{clip, slots: {item}, start: '0s'}`, `requires.modules` `scene3d` and `motion`, targets as `mark.box@1` items moved
  by `items/<id>/at/pos/0` channels, the pole as an item ID, and look_at's `limits` carrying `pitch: [−30, 30]` beside
  the issue's yaw (the subject stays level, so pitch never engages).
- The constraint paths in `baked` are `constraints/<id>` in the document's order: `reach`, then `look`.
- A `roundtrip.pose` issue's `key` is the key's index as a number and `degrees` a number; `roundtrip.keys` carries
  `keys` as a number. AC1's twin accepts any joint of the chain at key 0; AC2's needs the head at key 0.
- "No extension beyond the profile's", with no engine profile named: the baked file uses only extensions the same figure
  exported with no clip also uses, and no channel carries an extension.
- Readings at key k sample each channel at k ÷ 120 s, as an importer plays it.
