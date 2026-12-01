# 0042: The headless Linux build and its software adapter

Status: accepted (#230). The design says a machine with no hardware adapter draws on Mesa's lavapipe, bundled with the Linux build and loaded beside the core, never through the system loader. The decisions below are written nowhere else.

## The software adapter

- **It is opened as a driver, with no Vulkan loader.** `crates/deep-gpu/src/software.rs`, `open`. The file `libvulkan_lvp.so` beside the running program is loaded with `libloading`, its driver interface is negotiated through `vk_icdNegotiateLoaderICDInterfaceVersion`, and `vk_icdGetInstanceProcAddr` stands in for the loader's `vkGetInstanceProcAddr` in an `ash::Entry`. No manifest is read and `VK_ICD_FILENAMES` and `VK_DRIVER_FILES` change nothing, so an image needs no `libvulkan.so.1` and holds no file under `vulkan/icd.d`.
- **Why the block is sound.** `open`'s `unsafe` block. The library is the bundled driver and is never unloaded, so every function pointer taken from it lives as long as the process. The two symbols are called with the signatures the driver interface gives them. The raw instance is made from this entry with exactly the extensions and the API version handed to `wgpu::hal::vulkan::Instance::from_raw` with it, which is what that call requires, and wgpu owns the instance from then on.
- **It is taken only when no hardware adapter answers.** `unless_hardware_answers`, called by `seam::pick`. The platform's adapters are enumerated first, and one whose device type isn't a CPU keeps the pick as it was. A CPU adapter the system loader offers is never used: the bundled file is the only software adapter.
- **A missing file is a refusal that names the adapter.** `refusal`, code `software_adapter_missing` with `adapter: "lavapipe"`. An export turns it into BLOCKED `software_adapter_unavailable` before a frame is drawn (`crates/deep-show/src/export.rs`, `bundled_adapter_removed`), after its encode tool is found, so an export blocked on its encoder says so on a machine that also lacks the adapter.
- **The tier's table is the macOS tier's rows under another name.** `seam::TIER`, `vulkan` on Linux. lavapipe reports all three rows, and `--withhold` takes the absent path of each as on macOS.
- **Its GPU family is `llvmpipe`.** `crates/deep-gpu-layer/src/effects.rs`, `family`, so the GPU seam's cross-family comparison counts it as a family apart from every Apple one.

## What the build leaves out

- **GPUI is a macOS dependency of the render crates.** `crates/deep-marks-render/Cargo.toml`, `crates/deep-gpu-layer/Cargo.toml`, and the `gpui` feature of `crates/deep-text-gpui`. On Linux `deep-show` and `deep-gpu` link no window toolkit and reach no system font library. `cargo build -p <crate>` is needed there: a build of the whole workspace unifies features with the app's crates.
- **`deep-gpu` runs with no window.** `crates/deep-gpu-layer/src/window_none.rs`. `present` latches the view's newest slot and reports it sampled and completed at once, as a compositor that shows every frame would, so the ring advances and `frames` answers. `capture` refuses, and a plug-in's panel answers `unsupported_platform`.
- **The copy handoff holds its bytes behind a lock.** `crates/deep-gpu/src/surface.rs`, `Shown` off macOS. `finish` writes the read-back into it and `read` returns it; before, the bytes were dropped and every slot read as zeros.
- **A control that reads the camera is refused.** `crates/deep-show/src/seams.rs`, `capture_missing`: `hands@1` reads the camera through the capture seam, which has no backend off macOS, so the document's check adds `module_missing` on the control's class.
- **An export asked for the software adapter runs where the adapter is one.** `Hub::draws_on_software_adapter`. `adapter: "software"` was refused on every build; it still is where a hardware adapter answers.

## The container recipe

- **One entry point, keyed by the tree.** `scripts/headless-image.mjs`. The image's tag is the first 12 hex digits of the SHA-256 of the checkout's tree, as git writes it with the check run's own outputs left out, the platform, the feature set and what is left out, so an unchanged tree builds nothing.
- **It never pulls.** The bases are pinned by digest in `scripts/headless-image.json`. One that isn't in the runtime is BLOCKED with its pull command.
- **The other architecture is cross-compiled.** The builder image runs on the runtime's own architecture and holds the other one's C toolchain, so only the image's assembly and its runs are emulated.
- **lavapipe comes from Debian's `mesa-vulkan-drivers` package**, of which only `libvulkan_lvp.so` is kept, beside the programs. Debian 12's Mesa 22.3 lacks a shader capability the 3D passes need, so the runtime base is Debian 13.
- **The programs are dev-profile builds**, as every proof binary of this repository is. The export budget of #230 is not measured on them.
