# Acceptance tests for #6301: a model that names a joint twice on a vertex draws, but its glTF export fails

Written blind, before any implementation, from issue #6301, `AGENTS.md`, `docs/canvas-primitives.md`'s "Asset: meshes"
and "Asset: skinned playback", and the base commit `0f03ae920f`. No other branch, worktree or PR was read. The
implementer never edits these files; a dispute goes to a blind redraft (AGENTS.md, Proof).

For surfaces only, the base's own source was read: `crates/deep-canvas-scene3d/src/gltf/{probe,skinned}.rs` (the refusal
and the influence count), `crates/deep-show/src/export/gltf.rs` and `gltf/validate.rs` (the export's reply and its
planted names), `crates/deep-gpu-layer/src/view3d_args.rs` (the call's fields) and
`crates/deep-scene3d-render/src/skins.wgsl`.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6301 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6301/tsconfig.json
```

Each file builds what it drives through `scripts/lease`: `cargo build --locked -p deep-show --bin deep-show` for AC1, and
`cargo build --locked -p deep-gpu-layer --bin deep-gpu` for AC2 and AC3. AC2 also exports `git merge-base HEAD origin/main`
with `git archive` into `target/acceptance-526-gpu-main/` and builds its `deep-gpu` there. AC1's `deep-show` reads the
pinned validator from `node_modules/gltf-validator`. AC2 draws on macOS's Metal device and reads `INCONCLUSIVE`
elsewhere, as does a build that gets no grant.

**No test of this suite has run, at the base or anywhere**: no build or test grant came in the job's 30 minutes.
`BASE-FAILURE.txt` holds what was asked for, what did run, and what the base's source says each test would meet. "Fails at
the merge base" below is read from that source, not observed.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, as `scripts/proof-change.mjs` computes them.

| AC | ID | File | Tests, and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#6301.957a48e8` | `ac1-export.test.ts` | The post is presented by `deep show` and exported: the reply is `exported` with no error issue, `gltf-validator@2.0.0-dev.3.10`, run by the test on the written file, finds no error, and the file's one primitive still has `JOINTS_0` and `WEIGHTS_0`. Fails at the merge base. Twin `import_keeps_repeated_joint`: the same export is `failed`, with an `asset.validate` issue `ACCESSOR_JOINTS_INDEX_DUPLICATE` |
| 2 | `#6301.991226fe` | `ac2-frames.test.ts` | Each of 10 frames of the post playing its clip, 160 × 120, has the same `final`, `linear` and `ids` hashes from this checkout's `deep-gpu` as from the merge base's. Its control: the post that keeps only the first naming of the repeated joint, its weights normalized again, must draw another `final` in every frame, so an importer that drops the second naming fails |
| 3 | `#6301.7497f1aa` | `ac3-influences.test.ts` | The probe admits two posts whose vertices fill five slots with four joints, the repeat in `JOINTS_1` in one and in `JOINTS_0` in the other, and reports `max_influences: 4` for each. Fails at the merge base, which refuses them `skin_influences` |

At the base AC2 compares the base with itself, so only its control can fail there. It guards the change; it doesn't show
that something was wrong before.

## The model

`fixtures.ts` builds the post in code: a column 1.8 m tall, 19 rings of 12 vertices on a chain of 4 joints, with a 1 s
clip `bend` that turns every joint about two axes between 5 keys, so 10 frames a second fall mostly between keys. Every
vertex names one joint in two slots, by ring: the first and second slots (0.3 and 0.2, beside 0.5), the first and third
(0.1 and 0.3, beside 0.6), or the second and fourth (0.3 and 0.2, beside 0.25 and 0.25).

The pinned validator, run on the fixtures themselves, finds on each vertex of the post `ACCESSOR_JOINTS_INDEX_DUPLICATE`
and `ACCESSOR_WEIGHTS_NON_NORMALIZED`, the issue's two codes, and no error on the post without its second namings.

The weights are chosen so that adding them changes the rounding. A copy in Node of the base's skinning sum, in 32-bit
floats, puts 2,172 of the 6,840 skinned coordinates of the 10 frames up to 1.2e-7 m elsewhere when the two weights are
added first. Whether that reaches a frame's bytes was not measured.

## Assumed surfaces

1. `deep-show run` with `deep show` and `export` (`video.codec: "gltf"`), as `../434/export` and `../434-oracle` call it:
   `outcome`, `issues[].{severity, check, code, path}` and `receipt.files`.
2. The scenario's `planted` field for the twin. It is an importer's fault read through `deep-show`'s export, so the
   document may still be `presented`.
3. `deep-gpu run` with `view3d`: `capture: "every"`, `targets`, and `frames[].{frame, final, linear, ids}`, each target
   named by its SHA-256.
4. `deep-gpu run` with `probe`: `probes[].code` when refused, and `probes[].probe.mesh.max_influences`. "Counts as four" is
   read as that field.
5. "The same bytes" is read as all three targets, as #2758's suite reads its criterion 9: `linear` is the frame's light before
   the tone map, which an 8-bit `final` can round away.

## Planted programs

| Name | Where | What it does |
|---|---|---|
| `import_keeps_repeated_joint` | `deep-show run`'s `planted` | The importer keeps both slots of a joint named twice, each with its own weight, as the base does, and the export writes them |

Helpers come read only from `../1988/glb.ts`, `../526/gpu`, `../526/import`, `../434-oracle`, `../434/export`, `../1938`,
`../423` and `../419`.
