# Blind acceptance tests for #5511, criterion 3: a fresh export after a validation error

Criterion 3, `#5511.9eb43c1f`: "A fresh clean export on the same device after each injected validation error matches
that route's clean control. The failed draw neither poisons the next export nor supplies a cached picture."

Written blind at base commit `2f4303fcdd` from issue #5511 (body; it has no comments), the design sections it links
(`node scripts/design-section.mjs --issue 5511`: Export, Export: HDR video, Render-back), AGENTS.md, ADR 0001, and the
suites `tests/acceptance/501`, `5219`, `231`, `518`, `1635-redraft-ac9`, `3967` and `157` with the base sources they
drive (`crates/deep-show/src/over3d.rs`, `scene3d.rs`, `export/`). No implementation was seen; none existed. The
implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Surfaces

The ones the suite's brief fixes, used as given; this folder adds none.

- **Build**: `cargo build --locked --bin deep-show --no-default-features --features full,test-export-guards,test-encode-tools`,
  through #501's `useShow`. Every call goes through `deep-show run` with #501's `scenario` and `present` (`deep show`
  of a whole document from your shell).
- **The fault**: the `test.guards` item `test.validation_error@1 {frame: 1}`, in a document that lists
  `"test.guards": "^1"` in `requires.modules`. Drawing frame 1 makes one invalid call on the export's GPU device,
  creating a resource labelled `test.validation_error@1 frame 1 <draw>`, `texture` for the bare texture draw and
  `layers` for the 3D layer draw; the device prints `deep-gpu: the device raised a validation error: …` quoting it on
  stderr.
- **The failed export**: not `exported`, with `"code": "validation"` and `"frame": 1` in its reply.
- **`handed`**: every export reply on the three routes lists one `{frame, blake3}` row per frame handed to the encoder or
  writer, in hand-off order.
- **The routes**:

| Route | Export call | Its draw | What reaches the output |
|---|---|---|---|
| direct video | `video: {codec: "png_seq"}`, `tool` and `brief.tools` pinning `test-frames@1.0.0`, `purpose: "draft"`; the receipt reads `handoff: "surface"`, the reply's `work` 3 draws and 0 frames read back | `texture` | `000000.png` … `000002.png` in the `out` folder |
| EXR | `video: {codec: "exr"}` | `layers` | `000000.exr` … `000002.exr` in the `out` folder |
| HDR video | `video: {codec: "hevc", color: "bt2020_pq", bit_depth: 10}`, the build's own VideoToolbox tool | `layers` | one MP4 at `out`, read back with `media_decode` as `rgba32f`, frames 0, 1 and 2 |

## The film

`threeFrameFilm`: 1280 × 720, profile `film`, 30 fps, three frames (`span` 70,560,000 flicks), `requires.modules`
`scene3d`. A perspective camera at (x, 2, 7) looking at (0, 0.5, 0), x keyed from −1.5 at frame 0 to 1.5 at frame 2,
past a floor (`muted`), a cube (`accent`) and a post (`ink`): three different pictures. No 2D item, overlay, status
mark, caption or view, so the direct route can hand the bare texture. The film with the fault is the same document
with the item `fault`, `test.validation_error@1 {frame: 1}`, and `test.guards` in `requires.modules`.

## Readings

- **The same device**: one `deep-show run` process keeps its export's GPU device for every call of its scenario. The
  export with the fault and the fresh export are two `export` calls of one scenario; between them the only call is the
  `deep show` of the clean revision.
- **The fresh clean export**: a new `export` call, the same one as the failed export's, of the clean film presented as
  the next revision of the same document ID with `removes: ["fault"]` (a whole revision names what it removes, #393).
  It writes to the same `out` as the failed export, so whatever the failure left at `out` or its temporary name is in
  its way. The clean revision has the same scene as the faulted one, since the fault item draws nothing else, so a
  cache keyed by document, time or scene would meet what the failed draw left.
- **After each injected validation error**: before the fresh export counts, the export with the fault must answer
  not `exported`, `code: "validation"`, `frame: 1`, and the process's stderr must hold exactly one device error: a
  validation error quoting `test.validation_error@1 frame 1 <draw>` with the route's draw. A program that misses the
  fault, or draws frame 1 through another draw (`bytes`), leaves the comparison unproven, so the test fails there
  (issue, Proof).
- **The clean control**: the clean film exported by the same call in a `deep-show run` process of its own, which never
  saw the fault, on the same machine. Its record: `handed` (frames 0, 1 and 2, three different BLAKE3s, so a
  picture from the wrong frame can't match), what reached the output (direct and EXR: each file under `out`, its
  relative path and SHA-256; HDR: each decoded frame's planes SHA-256, which `media_decode` gives with `frames`), one
  output frame per frame, and on the direct route `{handoff: "surface", draws: 3, frames_read_back: 0}`.
- **Matches**: the fresh export is `exported`, and its `handed` rows, its output and (direct) its route facts equal
  the control's exactly. The HDR delivery is compared as decoded frames, never as encoded bytes; equal decoded frames
  rest on VideoToolbox giving the same stream for the same planes on one machine, as #3967's base run saw for six
  frames in two separate exports.
- **Poisons**: anything the failed export leaves that changes the next one: the fresh export failing or stopping (an
  error left raised for it to read), raising a device error of its own (the stderr count above covers the whole
  process), taking another route (handoff `copy`, fewer draws or a frame read back), handing other pixels or writing
  other files.
- **A cached picture**: a frame of the fresh export handed or written from anything the failed export kept, such as
  the opaque magenta frame 1 the failed draw left, a ring slot, a render target, or a file at `out` or its temporary
  name, instead of drawn by the fresh export. Equal `handed` rows and outputs rule out a picture other than the
  control's at every frame, frame 1 included; on the direct route `work.draws` 3 says the fresh export drew all three.

## Tests

| File | Test | Asserts |
|---|---|---|
| `fresh-after-fault.test.ts` | `AC3 #5511.9eb43c1f direct video: …` | the control and the fresh export after the `texture` fault, as above |
| `fresh-after-fault.test.ts` | `AC3 #5511.9eb43c1f EXR: …` | the same after the `layers` fault, by the frame files |
| `fresh-after-fault.test.ts` | `AC3 #5511.9eb43c1f HDR video: …` | the same after the `layers` fault, by `handed` and the decoded delivery |

Off macOS the direct and HDR video tests read `BLOCKED:`; an export answering `outcome: "blocked"`, or
`gpu_unavailable`, `unsupported_platform` or `no_encode_tool`, reads `BLOCKED:` naming the reply. Neither is a pass.

No planted twin and no `twins.json`. A poisoned or cached next export shows as a not-exported reply, an extra device
error, or a hash that differs from a control that never saw the fault, so the judge needs no wrong program of its own,
and the suite's brief fixes the surfaces. The wrong programs these tests fail on: the merge base (no
`test.validation_error@1`, no `handed`), and the suite's planted `export_ignores_raised_errors`, which exports the film
with the fault, so the precondition fails (a reading from the brief, not run).

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<your own> \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5511-redraft-ac3a \
  --testTimeout=600000 --no-file-parallelism fresh-after-fault.test.ts
```

Build first under `scripts/lease` with the same `CARGO_TARGET_DIR`, so the test's own `cargo build` finds it built. It
runs alone (`lane.json`): it builds deep-show and draws on the GPU.
