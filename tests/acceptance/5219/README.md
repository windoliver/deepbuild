# Acceptance tests for #5219: a 3D export frame the device raised an error on is written as drawn

Written first, from issue #5219 (it links no design section) and the base commit `b93f8a96fe` ("Merge pull request
#5260 …"), by a job that never saw an implementation; none existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #5219: `rgba3d` (`export/frames.rs`) and `view3d` (`over3d.rs`) draw through `Hub::frame3d`, which calls
  `painted3d` and never reads `Gpu3::raised`.
- The base's `crates/deep-show`: `scene3d.rs` (the plant `renderer_raises_validation_error`, which makes the device
  raise one validation error in the frame `Gpu3` draws), `export/run.rs` (an export answers `{"outcome": "exported",
  "receipt": {…, "frame_hashes": […]}}`, or a refusal or failure with an `outcome` other than `exported`, a `code` and
  often `issues`), and `tests/readouts_export.rs` (a working still `png_seq` export scenario on a 3D document).
- `tests/acceptance/1870`, whose build, run and judging this suite follows, and `tests/acceptance/1722`'s `isObject`,
  `shown` and `sha256`, which it imports.

## The fixture

One document `01JB5219D00000000000000001` on panel `main` (`[0, 0, 800, 600]`), written by session `sess-5219`: a
`camera@1` 8 m out on z and one `mark.box@1` `[2, 2, 2]` with id `box`, no light, `requires: {modules: {scene3d: "^1"}}`,
320 × 240, 30 fps over 1 s.

## Surfaces

`deep-show run`, one scenario a run, with two calls: `deep_show` with the whole document and `include: ["issues"]`,
then `{"call": "export", "doc", "out": <tmp>/still, "range": {"still": {"t": "0s"}}, "video": {"codec": "png_seq"}}`.
The plant is the scenario's own top-level `"planted"`.

| File | Criterion | What it drives and expects |
|---|---|---|
| `raised-validation-export.test.ts` | AC1 | the still export under `renderer_raises_validation_error`: the export's reply is not `exported` and holds the value `validation` somewhere in it, and no `.png` is under `out`. A failure names the outcome, code and reply it got, and what `deep_show` answered. |
| `clean-export-hashes.test.ts` | AC2 | the same export with no plant: `exported`, the receipt's `frame_hashes` and the written PNGs' hashes equal the merge base's. |
| (none) | AC3 | the implementer's planted `frame3d` that skips the device's raised errors, run through `raised-validation-export.test.ts`: it must fail it, its message naming `exported`. |

## The hashes (AC2)

Two readings, both measured at `b93f8a96fe` with the scenario above:

- `frame_hashes`: the export receipt's own `frame_hashes` list, as the base writes it.
- PNG hashes: SHA-256 of each written `.png` file's bytes, files under `out` sorted by their relative path.

Both are GPU readings: on another GPU they have to be measured again at the base before the test judges anything.

## Running

    CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
      npx vitest run tests/acceptance/5219/<file> --testTimeout=600000

after `npm ci` and a build of the workspace packages. Each file builds `deep-show` with `cargo build --locked --bin
deep-show` into `$CARGO_TARGET_DIR` (or `target/`) and copies the binary out. The 3D frame draws on the machine's
device: Vulkan on Linux, Metal on macOS.
