# Evidence for #230: the headless Linux build on a bundled software adapter

Taken on November 30, 2026 on a reference Mac (Mac17,10, Apple M5 Max, arm64) whose container runtime is a linux/arm64 VM with 4 CPUs and 6 GB. `linux/arm64` runs natively there. `linux/amd64` is cross-compiled and runs under emulation, so its legs that read frames aren't run and read INCONCLUSIVE. The tree is the change before main was merged into it, at base `d63e9cdf0`.

## The images

`images.txt` holds the entry point's line for each of the ten images, five a platform: the shipped image, the two `--without` images and the two `--features` images. `suite-image.txt` shows the same tree asked again builds nothing.

## The blind suite, each file once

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

## Not run

`export.test.ts`, `budgets.test.ts`, `taste.test.ts` and `230-oracle/poison.test.ts` got no test grant within the hour a change's testing may take, and were stopped waiting. They read INCONCLUSIVE.

## Runs outside the suite

The `own-run-*` files are this change's own runs of `deep-show run` and `deep doctor --json` in the same `linux/arm64` images. They are not acceptance tests.

- `own-run-blocked-no-adapter-arm64.json`: in the image without the adapter, a `png_seq` export of the 12 s fixture film is BLOCKED `software_adapter_unavailable`, naming lavapipe, with no frame drawn. Nothing was left in the output folder.
- `own-run-png-seq-receipt-arm64.json`: in the shipped image the same export delivers 288 frames. Its receipt reads `adapter.software: true` and `handoff: copy`, with 288 digests read back. The H.264 request beside it is BLOCKED `no_encode_tool`.
- `own-run-gltf-without-scene3d-arm64.json` and `own-run-gltf-full-build-arm64.json`: a glTF export of a figure that needs no media is refused `module_missing`, naming scene3d, in the build without scene3d, and `not_3d` in the full build.
- `own-run-doctor-canvas-arm64.jsonl` and `own-run-doctor-export-no-adapter-arm64.jsonl`: `deep doctor`'s canvas items in the shipped image, and `canvas.export` in the image without the adapter.
