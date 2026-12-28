# Acceptance tests for #4368, criterion 5's Linux half: the same WGSL renders the same pixels on macOS Metal and Linux Vulkan

A blind, owner-approved addition to `tests/acceptance/4368/`. The job saw only issue #4368, its epic #4366,
`node scripts/design-section.mjs --issue 4368`, base commit `d26dfa8e4` and the folders `tests/acceptance/4368/` and
`tests/acceptance/385-redraft-4368/`. It never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof).

`tests/acceptance/4368/shaders.test.ts` checks criterion 5's "zero platform-specific shader forks" half on its own and
leaves "render identically on macOS, Linux and Windows" open. This folder tests the Linux part of that. Windows is
deferred, and nothing here runs on it.

What was read:

- Issue #4368's criterion 5, and `tests/acceptance/4368/README.md` (its surface: `renderer2d`, `layers` with
  `by: ["gpu_layer"]`, the planted `mask_skips_feather`).
- `tests/acceptance/230/helpers.ts` and `seams.test.ts`: the headless Linux image built by
  `scripts/headless-image.mjs`, run with `docker run --pull never --network none`, `deep-gpu run` inside it, lavapipe as
  the Vulkan adapter, and the rule that an emulated platform never counts for GPU output.
- `tests/acceptance/385/helpers.ts`: `blendDoc`, the multiply group over a ramp.
- At the base: `crates/deep-gpu-layer/src/marks2d.rs` (`layers`, `side`), `timing.rs` (`adapter`), `main.rs`
  (`--planted`).

## What the base does (measured on this Mac, Mac17,10 M5 Max, load average about 55–82 on 18 cores)

- The container runtime is colima, aarch64, 4 CPUs, about 6 GB. `docker images` already holds arm64
  `deepbuild-headless:*` images built from earlier trees, and the builder `deepbuild-headless-builder:6eff3bc035b8`.
- In one of those images (`deepbuild-headless:3837c88cad8d`, linux/arm64), `deep-gpu run` with `{"call": "adapter"}`
  opens `llvmpipe (LLVM 19.1.7, 128 bits)`, driver `llvmpipe Mesa 25.0.7`, seam `wgpu-vulkan` 30.0.1, type `cpu`, with
  timestamps. `layers` with `by: ["gpu_layer"]` refuses each mask fixture `{"ok": false, "code": "module_missing",
  "path": "items/cut"}`, as on the Mac. It draws the multiply group on `gpu_layer`. `renderer2d` is
  `{"code": "bad_input", "reason": "unknown call"}`.
- colima shares only the home folder with its VM. A work folder under `/private/var/folders` (this checkout's own
  `target/`) mounts empty in the container, and `layers` there answers `not_written`. The suite names that `BLOCKED`
  and doesn't pass.

## The tests

| Test | What it checks |
|---|---|
| `renderer2d` names the same renderer | On the Mac, `renderer2d`'s renderer isn't `vello_gpu*` and `adapter` says `metal`. In the linux/arm64 container, `adapter`'s seam is `wgpu-vulkan`, and `renderer2d`'s `{name, version}` and sorted `shaders` equal the Mac's. |
| The same pixels | The GPU layer's pictures (`layers`, `by: ["gpu_layer"]`) of `maskDoc` alpha, luminance, feather and oklab, and of #385's `blendDoc('multiply')`. Each Linux picture is the Mac's size and within 1 code of the Mac's in every pixel and channel, alpha included (`compareToGolden`). |
| Planted twin | The Linux side run with `--planted mask_skips_feather` draws the feathered mask more than 1 code off the Mac's picture. #4368's README puts that edge about 83 codes off. |

The tolerance is 1/255 per channel, criterion 1's (from Vello CPU goldens) applied between the two GPU platforms.
Criterion 5 says "identically", but lavapipe is a CPU rasterizer with its own float rounding. One code is the smallest
step an 8-bit picture can show, and it's the bound both platforms already have to meet against the same golden.

The Mac picture is the reference, not the golden. This criterion is about the platforms agreeing; criterion 1 already
checks each against Vello CPU. The Linux leg runs only on linux/arm64, native on this Apple-silicon runtime. An
amd64 run here would be emulated, and `image()` makes that leg `INCONCLUSIVE`.

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/4368-c5-linux --no-file-parallelism
npx tsc -p tests/acceptance/4368-c5-linux/tsconfig.json
```

The file builds `deep-gpu` once with cargo (`../4368/helpers.ts`'s `useBuilds`). The first Linux call runs
`node scripts/headless-image.mjs --platform linux/arm64`. That names the image by this checkout's tree, reuses it if
Docker holds it, and otherwise builds it in the builder image from the pinned bases. It never pulls: a missing pinned
base is `BLOCKED`, as is a container runtime that doesn't answer. A fresh image builds the Rust programs inside a
4-CPU VM and can take hours (`LONG`, 6 h, is each test's bound).

Run it from a checkout under the home folder so colima shares the work folder (`target/acceptance-230/`). From
elsewhere, the pixel tests are `BLOCKED`.

`lane.json` puts the folder in `alone` (it shares the GPU and the container runtime) and lists `linux.test.ts` as
`slow`. `BASE-FAILURE.txt` is the run at the base. A run with `--root` may leave Vitest's cache in this folder's
`node_modules/.vite`; delete it.
