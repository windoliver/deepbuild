# Acceptance test for #5219, criterion 2 (blind redraft): a clean 3D export keeps the merge base's frame hashes

Written from issue #5219 and the base commit `492efe4b90` ("Merge pull request #5354 …"), by a job that never saw an
implementation; none existed. The issue links no design section (`node scripts/design-section.mjs --issue 5219` prints
none). This folder covers the second criterion only. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #5219: a 3D export or view frame the device raised an error on is written as drawn; its three criteria.
- `tests/acceptance/1870`: how a suite builds `deep-show` with cargo and drives `deep-show run` with one scenario, and
  its one-box 3D fixture, which this folder copies rather than imports.
- `crates/deep-show/tests/readouts_export.rs`: a working `deep_show` then `export` scenario for a 3D still to
  `png_seq`.
- The base's `crates/deep-show/src/export.rs` and `export/run.rs` (the reply `{"outcome": "exported", "receipt": {…,
  "frame_hashes": […], …}}`; a failed export answers another outcome and leaves nothing at `out`),
  `export/frames.rs` (`Seen`, whose `finish` gives each exported frame's digest), `crates/deep-gpu/src/blake3.rs`
  (what that digest hashes), `export/fidelity.rs` (`read_pngs`, which holds each written PNG to its frame hash) and
  `crates/deep-codecs/src/export.rs` (`export.png` writes the frames as PNGs with straight alpha into the folder `out`,
  named `000000.png` onward).

## The fixture

One document `01JB5219D00000000000000001` on panel `main` (`[0, 0, 800, 600]`), presented by session `sess-5219`: a
`camera@1` 8 m out on z looking at the origin (fov 40) and one `mark.box@1` with id `box`, `size: [2, 2, 2]`, accent
fill, no light, `requires: {modules: {scene3d: "^1"}}`, 320 × 240, `transport: {span: "1s"}` (no frame rate, so the
export's default rate).

## The surface

`deep-show run`, one scenario a run, with two calls:

1. `{"call": "deep_show", "session": "sess-5219", "doc": DOC, "document": …, "t": "0s", "size": [320, 240]}`;
2. `{"call": "export", "doc": DOC, "out": "<temp>/still", "range": {"still": {"t": "0s"}}, "video": {"codec":
   "png_seq"}}`.

No `planted` field: this is the clean export. It draws the 3D frame on the GPU (Vulkan on Linux, Metal on macOS), so
it is not gated to a platform.

| File | Criterion | What it drives and expects |
|---|---|---|
| `clean-export.test.ts` | AC2 `#5219.e49c918d` | the scenario above, twice. The export reply's `outcome` is `exported`, its `receipt.frame_hashes` equal `BASE_FRAME_HASHES`; and the PNG files under `out`, by path relative to `out` and SHA-256 of their bytes, equal `BASE_PNG_SHA256S`. A failure names what deep_show and export answered. |

The criterion ID is the first 8 hex digits of SHA-256 of the criterion's text, "A clean 3D export keeps the merge
base's frame hashes."

## How the hashes are defined

- A frame hash is an entry of the export reply's `receipt.frame_hashes`, one per exported frame (one for this still):
  the lowercase hex of the BLAKE3 digest of the frame's BGRA8 pixel rows, top-down and unpadded (320 × 240 × 4 bytes),
  as `deep_gpu::blake3` computes it on the GPU from the frame the export drew. The test compares the list as the
  reply gives it.
- A PNG hash is the lowercase hex SHA-256 of the bytes of a `.png` file the export wrote under `out`, keyed by its path
  relative to `out` (the base names the one frame `000000.png`), the map sorted by path. It pins the file names, the
  file count and the encoded bytes.

## The base's values

Measured at `492efe4b90b335f78f7eb0922078d57e951253a8` with this scenario on a `deep-show` built there, two runs, on
an NVIDIA GB10 (driver NVIDIA 580.178.04, Vulkan; the receipt's adapter `software: false`):

- `BASE_FRAME_HASHES`: `["ecaf6e215a0616ee4203c72443fa8346d1e4f7284f490e9238a1c03ec87a9848"]`, the same in both runs.
- `BASE_PNG_SHA256S`: `{"000000.png": "403ce03cb0639e46a43423cd1ebf70093bc6c1e3eb19767aabc1ea0d942510b0"}`, from
  the second run.

Both are the reading of one machine's GPU; on another GPU they have to be measured again at the base.

What the base showed: the first run printed a whole `exported` reply with that frame hash, then the process died with
SIGSEGV at exit. Its stderr held one line, `TU: error: ../src/freedreno/vulkan/tu_knl.cc:387: failed to open device
/dev/dri/renderD128 (VK_ERROR_INCOMPATIBLE_DRIVER)`, and since it crashed, no PNG was read from that run. The second
run exited 0. The test still requires `deep-show run` to exit 0, so a run that crashes this way at exit fails it.

## What a wrong program changes

The test passes at the base by construction, since its expected values are the base's own. It fails on a program that:

- refuses or fails the clean frame, for instance a `frame3d` that reads errors raised before its own frame or treats
  every frame as raised: `outcome` is then not `exported`, the receipt has no `frame_hashes`, and `out` holds no PNG;
- draws or writes the frame differently from the base, for instance one that reads the frame back from another
  texture, draws it at another size or skips a pass while reading the raised errors: the BLAKE3 frame hash and the
  PNG's SHA-256 both change;
- writes more, fewer or differently named frames: the `frame_hashes` list and the PNG map change.

## Running

    CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
      npx vitest run tests/acceptance/5219-redraft-ac2/clean-export.test.ts --testTimeout=600000

after `npm ci` and a build of the workspace packages. The file builds `deep-show` with `cargo build --locked --bin
deep-show` into `$CARGO_TARGET_DIR` (or `target/`) and copies the binary out.
