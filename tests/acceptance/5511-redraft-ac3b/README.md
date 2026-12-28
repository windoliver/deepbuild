# Blind acceptance tests for #5511, criterion 3: a fresh clean export after an injected validation error

Criterion 3, `#5511.9eb43c1f`: "A fresh clean export on the same device after each injected validation error matches
that route's clean control. The failed draw neither poisons the next export nor supplies a cached picture."

Written blind from issue #5511 (body as read on Dec 13, 2026), `node scripts/design-section.mjs --issue 5511` (Export,
Export: HDR video, Render-back), AGENTS.md and the base commit `2f4303fcdd`. No implementation was seen. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft. Read at the base
for how surfaces are driven: `tests/acceptance/501` (imported: `useShow`, `useTemp`, `scenario`, `present`, `start`,
`repliesOf`, `blake3`, `decodePng`, `bgra`, `none`, `blocked`), `5219`, `231`, `518`, `1635-redraft-ac9`, `3967` and
`157`, and `crates/deep-show/src/{over3d.rs,export/frames.rs,export/exr.rs,export/wide.rs,export/test_tools.rs}`.

## The test

`recovery.test.ts`, one test per route, each title starting `AC3 #5511.9eb43c1f`:

| Route | Export call | Draw the fault hits | Compared at |
| --- | --- | --- | --- |
| direct video | `video: {codec: "png_seq"}`, `tool` and `brief.tools` `test-frames@1.0.0`, `purpose: "draft"`, `out` a folder | `texture` | `handed`, `receipt.frame_hashes`, each `00000k.png` decoded to BGRA8 and hashed with BLAKE3 |
| EXR | `video: {codec: "exr"}`, `out` a folder | `layers` | `handed`, each `00000k.exr`'s bytes hashed with BLAKE3 |
| HDR video | `video: {codec: "hevc", color: "bt2020_pq", bit_depth: 10}`, `out` an `.mp4` | `layers` | `handed`, `receipt.frame_hashes`, the delivery decoded by `media_decode` as `rgba32f` |

Each test makes two `deep-show run` processes of the one build `full,test-export-guards,test-encode-tools`:

1. **The clean control**, a process of its own: `deep show` of the clean film, then its export. It must be `exported`
   with `handed` rows for frames 0, 1 and 2 in order, three different pictures; on the direct route its receipt reads
   `handoff: "surface"` and its `work` 3 draws and 0 frames read back. An HDR control's delivery is decoded too.
2. **The fault, then a fresh export**, a second process with an empty cache: `deep show` of the film with
   `test.validation_error@1 {frame: 1}` (and `"test.guards": "^1"` in `requires.modules`), its export; then `deep
   show` of the clean film as the next revision of the same document, with `removes: ["fault"]` (#393), and the same
   export call to the same `out`. The faulted export must answer `code: "validation"` and `frame: 1`, not
   `exported`, and stderr must hold the device's `deep-gpu: the device raised a validation error: ...` quoting
   `test.validation_error@1 frame 1 <draw>` for the route's draw. The fresh export must be `exported`, and match the
   control as below.

## Readings

- **The same device**: the fresh export runs in the same `deep-show run` process as the faulted export, right after
  it, on that process's one GPU device; nothing is restarted between them. The test can't see a device re-made inside
  the process and claims nothing about it.
- **That route's clean control**: the same clean film exported by the same call in a process of its own, never touched
  by the fault. The clean revision the fresh export draws is that film, byte for byte.
- **Matches**: the fresh export's `handed` equals the control's, row for row (frame and BLAKE3); on the direct and HDR
  routes its `receipt.frame_hashes` equal the control's; and the files it wrote hold those pictures: the `out` folder
  holds exactly `000000`–`000002` (`.png` or `.exr`), each PNG decoding to the BGRA8 pixels of the control's handed
  hash and each EXR file's bytes hashing to it. Encoded video bytes are never compared (Export): each frame of the
  fresh HDR delivery, decoded as `rgba32f`, must lie nearer, by mean absolute difference over R, G and B, to the
  control delivery's same frame than to its other two frames and to flat magenta `(1, 0, 1)`.
- **Poisons**: the next export fails, is refused, raises a device error, takes another route (direct: surface hand-off,
  3 draws, none read back) or hands or writes other pictures than the control's. Every device error on the second
  process's stderr must quote the injected label, so the fresh export raised none.
- **A cached picture**: any picture of the failed draw (frame 1's opaque magenta) or of the failed export reaching the
  fresh export's encoder, writer, receipt or files. Since the fresh revision differs from the faulted one only by the
  fault item, and the fresh export writes to the failed export's `out`, a cache keyed by the frame's content or by
  `out` would hand it over; equality with the control, whose frame 1 is clean, catches it.

## No planted twin

The suite's one planted program, `export_ignores_raised_errors`, removes the failed draw this criterion starts from:
the faulted export is exported, so this test fails it at its first check, naming the outcome (a reading from source,
not run). That is criterion 2's twin, so none is added here. The wrong programs criterion 3 names, a device poisoned by
the error and a cached failed picture, have no planted program among the suite's fixed surfaces; the test reads them
as above, and at the base it fails because the fault kind and `handed` don't exist.

## BLOCKED

Off macOS the direct and HDR tests read `BLOCKED:` before running. A control export that answers `outcome: "blocked"`,
`gpu_unavailable`, `unsupported_platform`, `no_encode_tool`, or `export.color_unsupported` naming `tool`, reads
`BLOCKED:` (a missing adapter or a missing required encoder).

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --no-default-features --features full,test-export-guards,test-encode-tools
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5511-redraft-ac3b --testTimeout=600000 --no-file-parallelism recovery.test.ts
```

The file builds the same feature set in `beforeAll` (#501's `useShow`), into `$CARGO_TARGET_DIR` or `target/`, so a
build made first leaves it nothing to do. `lane.json` runs the folder alone: it shares the GPU and the hardware encoder.
