# Blind acceptance tests for #1933, redraft of criteria 3, 4 and 5

Written blind by a job that saw only issue #1933, the design sections it links, the base commit `a98f272d5d` and the
owner's surface brief. No implementation of #1933 was read, and none exists at the base. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1933: scope, the five criteria (this folder covers 3, 4 and 5) and the Proof line.
- `node scripts/design-section.mjs --issue 1933`: Export: glTF (the `clips` field with `targets: joints`, the receipt's
  `baked`, the bake's order: placements, masks, bone channels, bone constraints), Constraint: bones (`look_at` with
  `limits`, `reach2` with `chain` and `pole`, `limit {rot}`), Clip, and Skinned playback.
- `AGENTS.md`, its Proof section above all, and the owner's brief for this redraft.
- For surfaces only, at the base: `tests/acceptance/434/motion/` (the export scenario, the .glb reader, the twins' shape),
  `tests/acceptance/434/export/helpers.ts` (the receipt, the pinned Khronos validator), `tests/acceptance/527/placements/`
  (the spine, neck and head chain, its humanoid bone_map, `only` and `blend: add`, `limit {rot}`),
  `tests/acceptance/527/constraints/` (`reach2` and `look_at` spellings, a moving target as a channel on
  `items/<id>/at/pos`), `tests/acceptance/5416/reference.ts` (`rigGlb`, a skinned .glb writer), and
  `crates/deep-show/src/export/gltf.rs` (what the base reads from `gltf.clips`).

Helpers come read only from `../1938/helpers.ts` (deep-show build, `run`, evidence store), `../434/motion/helpers.ts`
(.glb reader, accessors, TRS), `../434/export/helpers.ts` (the pinned validator), `../435/import/helpers.ts`,
`../527/placements/` (`neckGlb`, `headPitchDeg`, `humanoidMap`) and `../5416/reference.ts` (`rigGlb`). `helpers.ts` here
holds the scene document with `clips`, `placements` and bone constraints, the export call, and channel readers.

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed).

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC3 | `#1933.bc96fc2a` | `ac3-nod-limit.test.ts` | #527's `neckGlb` (hips, spine, neck, head; base clip holds the head at 6° about x; nod keys 0°, 8°, 0° at 0, 1, 2 s) as `walker` with its humanoid bone_map; placements `base` and `nod` (`blend: add`, `only: [head]`); `head_limit`, `limit {rot}` ±10° about x on `walker#head`. Export clip `nod` `{clip: nod, targets: joints, span: [0, 2], sample: 120, loop: false}`: the rotation channel on node `walker#head` holds 241 keys at k/120 s, reads 10° at key 120 within 0.01°, and at every key the limited sum clamp(base + nod, ±10°) within 0.01°. Twin `bakes_before_limit`: `failed`, `asset.roundtrip`, a `roundtrip.pose` issue with `node: walker#head`, `joint: head` |
| AC4 | `#1933.def29a04` | `ac4-receipt-keys.test.ts` | `figure`, a `rigGlb` arm (upper 0.30 m, lower 0.25 m, wrist, from a shoulder at the origin, held straight along +x) and a head; `reach` (`reach2` on the chain toward `cup`, keyed (0.35, 0, 0) → (0.50, 0, 0) m over 2 s, pole item at (0, 1, 0) m) and `watch` (`look_at` on the head at `cup`, yaw ±30°). Export clips `arm_once` (loop false) and `arm_loop` (loop true) at `sample: 120`: `receipt.baked` equals `{arm_once: {samples: 241, constraints: [constraints/reach, constraints/watch]}, arm_loop: {samples: 240, …}}`; receipt.validator is the pinned tool with 0 errors and the pinned validator run on the written file reads 0 errors; the file and the receipt list no extension; `arm_once` has rotation channels on `figure#upper` and `figure#lower` and every channel holds 241 keys at k/120 s as f32; every `arm_loop` channel 240. Twin `drops_closing_key`: `failed`, `asset.roundtrip`, a `roundtrip.keys` issue with `clip: arm_once`, `keys: 240`, `expected: 241` |
| AC5 | `#1933.ed6e62ed` | `ac5-pass-through.test.ts` | The same `figure` with `constraints` removed, its clip `hold` delivered with irregular key times (upper 0, 0.7, 2 s; lower 0, 1.3, 2 s; head 0, 0.9, 2 s turning 0°, 12°, −7° about y). Export clip `arm_once` as in AC4: `receipt.baked` is `{}`; animation `arm_once` holds exactly the delivered channels, each on `figure#<bone>`, with the delivered interpolation, key times and values equal bit for bit. Twin `resamples_every_clip`: `failed`, `asset.roundtrip`, a `roundtrip.keys` issue with `clip: arm_once` |

`twins.json` lists each criterion's planted programs.

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1933-redraft --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1933-redraft/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show --no-default-features --features full`, through
`../1938/helpers.ts`), so `lane.json` runs the suite alone. Nothing draws, so no test needs the GPU. AC4 runs the Khronos
validator pinned in `../434/export/helpers.ts` from its cache folder, which that helper fills from the npm registry with
an integrity check when it's empty. Each test writes into its own temporary evidence store and deletes it. The suite
strips `GIT_*` from its environment.

## At the base

`BASE-FAILURE.txt` holds what the base run printed. The base's export reads `gltf.clips.<name>` as
`{span, sample: [num, den], loop}` only, so a clip with `sample: 120` is refused, and `deep-show run` doesn't know the
planted names.

## Surfaces this job invented beyond the brief (mine)

- The document's clips are `from_asset` clips (`{from_asset: {asset: rig, animation}}`) placed by `placements` whose
  `slots: {item: <item>}` bind the skinned item, as #527's suites write them; the document asset is keyed `rig`, with
  `bone_map` for the neck chain.
- The arm's second bone constraint: `watch`, a `look_at` on `figure#head` at the same moving `cup` with yaw ±30°, so the
  arm's character carries "both" constraint paths, `constraints/reach` and `constraints/watch`, in that document order;
  the arm and the head are one skinned item `figure`, the head a second root joint at (0, 0.5, 0) m.
- The `reach2` owner is the chain's upper bone (`figure#upper`), as #527's `reach` is owned by `figure#upper_arm`; the
  target and the pole are `mark.box@1` items, the target moved by a linear `vec3` channel on `items/cup/at/pos`.
- Two export clips may bake the same document clip (`arm_once`, `arm_loop`), each with its own `baked` entry.
- "No extension beyond the profile's": the export names no engine profile, so the file's `extensionsUsed` and the
  receipt's `extensions` must be empty.
- Pass-through, "byte for byte", is read as each written channel's decoded f32 key times and values equal to the
  delivered ones by `Object.is`, the delivered interpolation kept, and no channel added or dropped.
- The head's pitch is read as atan2(m₆, m₅) of the rotation key's matrix, its angle about x in its parent's frame.
