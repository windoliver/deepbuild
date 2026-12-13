# Evidence for #230: the headless Linux build on a bundled software adapter

## The second round: H.264 with AAC on Linux, December 12–13, 2026

This round adds the encoders and the decoder off macOS: OpenH264 fetched on an ask, an LGPL FFmpeg AAC tool, an FFmpeg H.264 decode worker, and the bundled fonts in the image. The tree is the PR's head, main merged in at `52743c571`.

Two machines ran the blind suite, each file once:

- **The x86_64 lane.** A GitHub-hosted `ubuntu-24.04` runner, x86_64, 4 CPUs and 16 GB, with Docker 29.5.2 and the containerd snapshotter. It runs `.github/workflows/linux-x86-lane.yml` on the unmerged branch `ci/linux-x86-lane`, dispatched by hand for #230 only. `linux/amd64` runs natively there. It isn't a reference Mac, so a leg that compares with the Mac's own build reads INCONCLUSIVE there, and `linux/arm64` legs read BLOCKED or INCONCLUSIVE.
- **The reference Mac.** Mac17,10, Apple M5 Max, arm64, whose container runtime is a `linux/arm64` VM with 4 CPUs and 6 GB. `linux/arm64` runs natively there. `linux/amd64` runs under emulation, so its GPU legs read INCONCLUSIVE.

### The x86_64 lane, run 49078600351 on the merged head

| File | `linux/amd64` |
|---|---|
| `budgets.test.ts` (criterion 7) | 2 of 2 pass |
| `export.test.ts` (criteria 1, 8, 9) | 7 of 8 pass: all five of criterion 1 and the decode worker of criterion 8. Criterion 9's leg needs the Mac's pictures |
| `adapter.test.ts` (criterion 4) | 1 of 1 passes |
| `films.test.ts` (criterion 2) | Each film renders twice with equal pixel hashes. The evaluated data and the frame comparison need the Mac's run |
| `seams.test.ts` (criterion 8) | 4 of 5 pass. The exact-class bits against the Mac's GPU need the Mac's run |
| `openh264.test.ts` (criterion 3) | 2 of 2 pass |
| `image.test.ts` (criterion 6) | 4 of 4 pass |
| `scene3d.test.ts` (criterion 5) | 4 of 4 pass |
| `230-oracle/poison.test.ts` (criterion 8), run 49081557981 | 2 of 2 pass |

Every leg that needs the Mac reads INCONCLUSIVE, "a run of a reference Mac's own build, and this machine isn't one".

`suite-lane-amd64.txt` holds each test's line. Each file's run also ends with an EACCES from the suite's own clean-up: the containers run as root and leave root-owned files in the work folder the runner's user can't delete. No test's result depends on it.

Two earlier runs gave the same results: 49056912190 at `2889215a2`, and 49072379173 at `4ab637573`. The first one's pictures showed a defect: the Mac's frames 12 and 24 carry the film's open caption, and the container's carried none. The image held no fonts, so every text item drew nothing. `4ab637573` ships `crates/deep-text/fonts` beside the core.

### The reference Mac on the merged head

| File | Result |
|---|---|
| `export.test.ts` (criteria 1, 8, 9) | 8 of 14 pass: every `linux/arm64` leg (criterion 1's five, the decode worker and criterion 9's pictures) and `linux/amd64`'s ask with no AAC tool, a CPU leg run under emulation. The other six `linux/amd64` legs read INCONCLUSIVE under emulation |
| `films.test.ts` (criterion 2) | 4 of 6 pass: `linux/arm64`'s three, and `linux/amd64`'s evaluated data, equal to the Mac's byte for byte at every frame of the six films, a CPU leg run under emulation. `linux/amd64`'s two GPU legs read INCONCLUSIVE |
| `seams.test.ts` (criterion 8) | 6 of 10 pass: `linux/arm64`'s five, among them the exact-class bits equal on lavapipe and on the Mac's GPU, and `linux/amd64`'s capture refusal. `linux/amd64`'s four GPU legs read INCONCLUSIVE |

The Mac's reporter lists failing tests by name, and passing ones only in each file's count.

`scene3d.test.ts`, `openh264.test.ts`, `adapter.test.ts`, `image.test.ts` and `230-oracle/poison.test.ts` didn't run on the Mac on the merged head. They were stopped at the hour a change's testing may take, while `scene3d.test.ts` cross-built its `linux/amd64` image. Their `linux/amd64` legs pass on the lane on the same head. Before the merge, on this change, `openh264.test.ts` passed both `linux/arm64` legs, `adapter.test.ts` its `linux/arm64` leg, and `image.test.ts` 8 of 8. `scene3d.test.ts`'s `linux/arm64` legs didn't run in this round: the container runtime's disk filled up the first time, and the second run was stopped.

`suite-mac.txt` holds each test's line.

### Two rows no machine here runs

AC2's frame comparison for `linux/amd64` and AC8's exact-class bits for `linux/amd64` each need a native x86_64 container and the reference Mac's own build in one run. The lane has no Mac, hosted macOS runs aren't used, and the Mac's `linux/amd64` is emulated. On the Mac, the `linux/arm64` legs of both run the same comparisons natively, and on the lane `linux/amd64` renders each film twice with equal pixel hashes. On December 13 the owner chose to close #230 on these, as with #4262.

### Readings

- `budget-reading.json`, from the lane: the export took 59.1 s on the wall clock (59.9 s measured outside the container) against 120 s, held to 4 CPUs and 8 GB, on llvmpipe (256 bits) with OpenH264 2.7.0 at QP 21. The two earlier runs read 59.8 s and 55.2 s.
- `frame-comparison-arm64.json`, from the Mac: over the first 60 frames of each of the six films, four match the Mac's frames pixel for pixel. In `figure-with-controls` and `physics-with-sound`, 0.0007% and 0.0004% of pixels differ by more than one code value (at most 66 and 69, PSNR 77.5 and 81.9 dB).
- `receipt-amd64.json`, `doctor-amd64.jsonl`, `blocked-no-openh264-amd64.json`, `blocked-no-aac-tool-amd64.json` and `blocked-no-adapter-amd64.json` are the lane's. `receipt-arm64.json`, `doctor-arm64.jsonl` and the other `*-arm64.json` files are the Mac's.

### The taste call

`container-frame-0.png`, `container-frame-12.png`, `container-frame-24.png`, `container-film.mp4` and `shown-container.json` are the lane's, from run 49078600351. `mac-frame-0.png`, `mac-frame-12.png`, `mac-frame-24.png` and `shown-mac.json` are the Mac's, from its run of `export.test.ts`. The pictures are on `refs/evidence/230` and `media.json` lists them. `tests/acceptance/230/TASTE.json` records the call. Decoded from the two deliveries, frames 0, 12 and 24 differ in 2.8%, 4.5% and 4.3% of pixels by more than one code value, at most 4, 36 and 27, at the text and block edges, where OpenH264 and VideoToolbox encode differently.

### Not run

- `budgets.test.ts` on the Mac: its criterion names a 4-vCPU, 8 GB x86_64 runner, which the lane is.

## The first round, November 30, 2026 (#4088)

Taken on November 30, 2026 on a reference Mac (Mac17,10, Apple M5 Max, arm64) whose container runtime is a linux/arm64 VM with 4 CPUs and 6 GB. `linux/arm64` runs natively there. `linux/amd64` is cross-compiled and runs under emulation, so its legs that read frames aren't run and read INCONCLUSIVE. The tree is the change before main was merged into it, at base `d63e9cdf0`.

### The images

`images.txt` holds the entry point's line for each of the ten images, five a platform: the shipped image, the two `--without` images and the two `--features` images. `suite-image.txt` shows the same tree asked again builds nothing.

### The blind suite, each file once

Each file ran once under a test grant, with `DEEP_230_SHOWN` set to this folder. The one-minute load was between 28 and 61 on 18 cores.

| File | Result | What it shows |
|---|---|---|
| `image.test.ts` (criterion 6) | 8 of 8 pass, both platforms | `suite-image.txt` |
| `seams.test.ts` (criterion 8) | 6 of 10 pass | All five `linux/arm64` tests pass, and `linux/amd64`'s capture refusal. The other four `linux/amd64` tests are INCONCLUSIVE under emulation. `suite-seams.txt` |
| `scene3d.test.ts` (criterion 5) | 4 of 8 pass | The seal holds export without scene3d and refuses the planted module, on both platforms. The frame-hash and glTF tests fail at "the 2D fixture film is presented": the build without scene3d also drops media, which `strokes-and-paper` requires. `suite-scene3d.txt` |
| `openh264.test.ts` (criterion 3) | 1 of 4 pass | On `linux/arm64` the `png_seq` export delivers by a copy, every hash a digest read back from the GPU pass on lavapipe. The ask's two tests fail: this change raises no OpenH264 ask. `suite-openh264.txt`, `blocked-no-openh264-*.json` |
| `adapter.test.ts` (criterion 4) | 0 of 2 pass | `linux/arm64` fails at the OpenH264 ask, which the test needs before it tries the image without the adapter. `suite-adapter.txt` |
| `films.test.ts` (criterion 2) | 0 of 6 pass | On `linux/arm64` the two fixture films there render twice with equal pixel hashes and their evaluated data equals this Mac's; under emulation the evaluated data equals it too. Each test then reads BLOCKED on the four films #77 adds. `suite-films.txt`, `frame-comparison-arm64.json` |

`frame-comparison-arm64.json` is the reading criterion 2 names: over the first 60 frames of each of the two films, no pixel of the container's frames differs from this Mac's.

### Not run

`export.test.ts`, `budgets.test.ts`, `taste.test.ts` and `230-oracle/poison.test.ts` got no test grant within the hour a change's testing may take, and were stopped waiting. They read INCONCLUSIVE.

### Runs outside the suite

The `own-run-*` files are this change's own runs of `deep-show run` and `deep doctor --json` in the same `linux/arm64` images. They are not acceptance tests.

- `own-run-blocked-no-adapter-arm64.json`: in the image without the adapter, a `png_seq` export of the 12 s fixture film is BLOCKED `software_adapter_unavailable`, naming lavapipe, with no frame drawn. Nothing was left in the output folder.
- `own-run-png-seq-receipt-arm64.json`: in the shipped image the same export delivers 288 frames. Its receipt reads `adapter.software: true` and `handoff: copy`, with 288 digests read back. The H.264 request beside it is BLOCKED `no_encode_tool`.
- `own-run-gltf-without-scene3d-arm64.json` and `own-run-gltf-full-build-arm64.json`: a glTF export of a figure that needs no media is refused `module_missing`, naming scene3d, in the build without scene3d, and `not_3d` in the full build.
- `own-run-doctor-canvas-arm64.jsonl` and `own-run-doctor-export-no-adapter-arm64.jsonl`: `deep doctor`'s canvas items in the shipped image, and `canvas.export` in the image without the adapter.
