# Acceptance tests for #230, Oracle lane: an upstream GPU library's lavapipe expectations, held to our backend

Written first, blind, from issue #230 (as saved on November 30, 2026), its oracle map (`issues/230.md` in the oracle
repository the issue's Oracle line links), the upstream files that map pins, the #230 suite's surface
(`tests/acceptance/230/README.md`, written by the same job) and base commit `d63e9cdf0`
(`d63e9cdf01dc5716af68fbeda51c899cec2d5427`), by a job that never saw an implementation of #230; none existed, and no
other worktree, branch or PR was read. #136's rule applies: a linked test counts only when run against our output, so
what is taken from the upstream here is run on what our own backend draws on the bundled adapter, in the #230 suite's
containers. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

Scope: criterion 8, the one criterion of nine the oracle map links upstream tests to, with the use "run on our code;
port". Criteria 1 to 7 and 9 have no upstream test.

## Sources

| Criterion | Upstream, pinned | Files | Use | License |
|---|---|---|---|---|
| 8 | an upstream GPU library at commit `eddf0b4c8f2c50b7895ad26ee946401e563cdd32` | `tests/src/expectations.rs`: `FailureCase::backend_adapter` (lines 134 to 140) and `FailureCase::lvp_poison_memory` (181 to 192); `tests/tests/wgpu-gpu/zero_init.rs`: its module note (lines 1 to 5) and the five cases it expects to fail on lavapipe with poisoned memory (lines 1625 to 1736); `tests/tests/wgpu-gpu/multiview/mod.rs`, line 51; `tests/tests/wgpu-gpu/oom.rs`, lines 31 to 44; `tests/tests/wgpu-gpu/binding_array/buffers.rs`, lines 32 to 33 | port | Apache-2.0 OR MIT. No upstream code or data is copied into this folder, so nothing is vendored and no notice is carried |

| Upstream | What it holds | Our output |
|---|---|---|
| its known failures on lavapipe are listed by the Vulkan backend with the adapter name `llvmpipe` (`backend_adapter`), or with the driver `llvmpipe` (`lvp_poison_memory`) | which adapter an expectation applies to | `deep-gpu run`'s `adapter` reply in the container: `seam.name` holds `vulkan`, and `adapter.name` and `adapter.driver` each hold `llvmpipe`. So what the upstream expects of that pair is what to expect of ours |
| its note on method: fresh memory is often zero by chance, which hides a missing initialization, so its zero-initialization cases are best run on lavapipe with `LVP_POISON_MEMORY=true` in the environment | a read of memory the program never wrote shows only when fresh memory isn't zero | every run here is made twice, with and without `LVP_POISON_MEMORY=true` in the container's environment |
| its zero-initialization cases read a resource back and require zeros where nothing was written; five of them (a plane of a two-plane texture left unwritten) and one multiview draw are expected to fail on lavapipe with poisoned memory, "read back non-zero" | on lavapipe some unwritten memory does read back as it was | our outputs must not depend on it: the exact-class fixtures' bits (`seam_suite`'s record), the three headless snapshots' evaluated data, item table, GPU layer and writer layers, and the frame hashes of the 12 s fixture film's first 2 s, each equal with and without the poison |

Not taken, and why:

- **The upstream's cases themselves** (the tests of its own API under `tests/tests/wgpu-gpu/`, 75 files and folders). They are
  written against the library's own test harness, a crate of its workspace that isn't among the linked files, at a
  pin that isn't the version our lock file links. Running them is "run on our code" only with a runner: the
  upstream's workspace at the pin, built in the headless image for each platform, its GPU tests run on the bundled
  adapter with their own expectations. No such runner exists at the base and this job may not fetch one. So that
  half of the lane reads **BLOCKED with one unblock ask**: provide the runner, the pinned upstream workspace built in
  the image `scripts/headless-image.mjs` names, with its GPU tests' report for the bundled adapter; a test of this
  folder then holds that report to the pair our backend runs on.
- **`oom.rs`**: every case skips lavapipe, which keeps making resources past its memory budget. Our backend's
  out-of-memory rung can't be reached on it; no criterion of #230 asks for it.
- **`binding_array/buffers.rs`** (a crash on lavapipe), **mesh shaders** and **multiview**: our backend uses none.
- **The two-plane texture cases**: our NV12 conversion pass writes both planes as integers into buffers, and the
  #230 suite's deliveries hold every frame to export.fidelity.

## Run them

As the #230 suite (its README: Run them), on the shipped image alone:

```sh
node scripts/throttle.mjs build --wait 30 -- node scripts/headless-image.mjs --platform linux/arm64
node node_modules/vitest/vitest.mjs run --root tests/acceptance/230-oracle --no-file-parallelism poison.test.ts  # AC8
node node_modules/typescript/bin/tsc -p tests/acceptance/230-oracle/tsconfig.json                               # type-check (exits 0)
```

The file imports the #230 suite's helpers and builds nothing of its own. A run makes, for the platform the runtime
runs natively, one `adapter` call, the GPU seam's suite twice, the three headless snapshots twice and two exports of
the film's first 2 s as a PNG sequence (48 frames each), about four minutes (expected, not measured). `lane.json` says
the folder runs alone, its one file slow.

## Criteria to tests

| AC | ID | File | Tests, and the wrong program each fails on |
|---|---|---|---|
| 8 | `#230.a0caa65b` | poison.test.ts | 2 for each platform: the adapter our backend opens is Vulkan's `llvmpipe`, by name and by driver (wrong program: the merge base, with no image; or a backend that opens another adapter in the container); with lavapipe's fresh memory poisoned, the exact-class fixtures, the headless snapshots and the export's frame hashes are what they are without it (wrong program: a pass that reads a render target, a buffer or a texture level it never wrote, which reads zeros on a fresh heap and the poison under it; the failure names the fixture, the case or the frame) |

4 tests in 1 file.

## Legs that read BLOCKED or INCONCLUSIVE

Both tests draw on lavapipe, so each is a GPU leg of the #230 suite: INCONCLUSIVE on a platform the container
runtime emulates, BLOCKED when the runtime doesn't answer or the entry point's ask is open, and failing at the base at
the missing recipe, `scripts/headless-image.mjs`. Neither needs OpenH264 or a Mac's side. On this machine the
`linux/arm64` tests can be decided and the `linux/amd64` tests read INCONCLUSIVE.
