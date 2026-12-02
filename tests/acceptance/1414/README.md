# Acceptance tests for #1414: every wait on the render thread has a limit

Written first, blind, from issue #1414 (its body, its twelve acceptance criteria, its proof line and the tracker's
comment of Nov 9) and base commit `2ff88ef0f` (origin/main), by a job that never saw an implementation; none existed.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). The issue links no design section (`node scripts/design-section.mjs --issue 1414`).

## What was read

AGENTS.md, GLOSSARY.md, `docs/technical-design.md`'s Dogfooding, and at the base, for surfaces only:
`crates/deep-gpu-layer/src/worker.rs` (`Worker::start`, `call`'s `recv().expect`, `send`'s `expect`, the work loop
with no catch), `main.rs` (`deep-gpu run [--backend noop] [--planted <name>]`, `Planted::parse`, an unknown name
answering `bad_input`), `serve.rs` (one scenario line `{out, calls}`, one answer `{ok, replies}`), `calls.rs`,
`session3.rs` and `film.rs` (frame loops that retry `View::wait_free` with no limit), `view3d/parse.rs`;
`crates/deep-gpu/src/device.rs` (`Backend::Noop`, `Gpu::open`), `memory.rs` (`drain` polls `wait_indefinitely`),
`encode.rs` (`Pool::new`, `run`, `Drop` joining with no limit), `view.rs` (`wait_free` gives up silently after 10 s),
`tests/noop.rs`; `crates/deep-scene3d-render/src/lib.rs` (`read_back`); `crates/deep-show/src/scene3d.rs` (`print`),
`probe.rs` (`render_back_3d` under a shared GPU lease), `ask.rs` (`render_back`), `main.rs` (a scenario's `planted`),
`kit/mod.rs` (`kit`, `Verdict` with no INCONCLUSIVE, the reply's `lease`), `kit/lease.rs` (no hub: the lease file
`~/.cache/deepbuild-gpu/lease` under `HOME`), `kit/gpu.rs` (the kit's GPU draw polls `wait_indefinitely`),
`tests/render_back_world.rs`; `crates/deep-codecs/src/lib.rs` (`Helper::start`, `ask` turning a cut or unreadable
line into `null`, `Drop` waiting on the child with no limit) and `pipe.rs` (planted helper scripts); the lint scripts
`scripts/lanes.mjs` (`checks`, the lint lane's commands), `lanes-lists.mjs` (lane.json), `alone-lint.mjs`,
`repo-rules.mjs`, `wait-ratchet.mjs`, `blocking-call-guard.mjs` (`--root`, one `FAIL <rule>: <path>…` line per
finding, exit 1); `scripts/proof-change.mjs` (`criterionId`); `benchmarks/budgets.json`; and suites 2662, 3219, 3934,
4082 and 999 for format.

What the base does, by reading: a call whose work never answers blocks `Worker::call` forever; work that panics kills
the render thread and `call`'s `expect` panics the caller; `memory::drain` and every 3D read-back poll with no limit;
`Pool`'s drop joins its workers with no limit; the frame loops retry `wait_free` forever; `Helper::ask` answers `null`
for a cut, empty or non-JSON line and blocks forever on a silent helper; its drop waits forever on a helper that ignores
its closed input; the kit has no INCONCLUSIVE.

## Run them

Nothing here was compiled or run: this job may not build. Every base failure below is predicted from reading; the
implementer records the real one in `BASE-FAILURE.txt`. **The implementer adds these entries** (this job may write only
here):

```toml
# crates/deep-gpu/Cargo.toml
# Issue #1414: the acceptance tests, written blind in tests/acceptance/1414.
[[test]]
name = "acceptance_1414_drain"
path = "../../tests/acceptance/1414/drain.rs"

[[test]]
name = "acceptance_1414_pool"
path = "../../tests/acceptance/1414/pool.rs"
```

```toml
# crates/deep-gpu-layer/Cargo.toml
# Issue #1414: the acceptance tests, written blind in tests/acceptance/1414.
[[test]]
name = "acceptance_1414_render_thread"
path = "../../tests/acceptance/1414/render_thread.rs"

[[test]]
name = "acceptance_1414_frame_loop"
path = "../../tests/acceptance/1414/frame_loop.rs"
```

```toml
# crates/deep-codecs/Cargo.toml
# Issue #1414: the acceptance tests, written blind in tests/acceptance/1414.
[[test]]
name = "acceptance_1414_helper_reply"
path = "../../tests/acceptance/1414/helper_reply.rs"

[[test]]
name = "acceptance_1414_helper_waits"
path = "../../tests/acceptance/1414/helper_waits.rs"
```

```toml
# crates/deep-show/Cargo.toml
# Issue #1414: the acceptance tests, written blind in tests/acceptance/1414.
[[test]]
name = "acceptance_1414_render_back"
path = "../../tests/acceptance/1414/render_back.rs"

[[test]]
name = "acceptance_1414_kit"
path = "../../tests/acceptance/1414/kit.rs"
required-features = ["test-kit-gpu-pass"]
```

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked --no-fail-fast -p deep-gpu --test acceptance_1414_drain --test acceptance_1414_pool
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked --no-fail-fast -p deep-gpu-layer --test acceptance_1414_render_thread --test acceptance_1414_frame_loop
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked --no-fail-fast -p deep-codecs --test acceptance_1414_helper_reply --test acceptance_1414_helper_waits
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked --no-fail-fast -p deep-show --features test-kit-gpu-pass \
  --test acceptance_1414_render_back --test acceptance_1414_kit
node --test tests/acceptance/1414/lint.test.mjs
```

Each file is its own test binary, so a surface one criterion needs and the base lacks fails that file's build alone.
`deep_gpu_run.rs` (the two deep-gpu-layer files), `helper_scripts.rs` (the two deep-codecs files) and `show_run.rs`
(the two deep-show files) are shared by `mod`. Every hang runs on a thread or in a child process under a test-side
bound of its limit plus a margin, read from the constants below, so a hang fails naming what still waits instead of
hanging the run. Every child process (`deep-gpu run`, `deep-show run`) is stopped by its own handle, by PID, once
its answer is read or its bound passes; the planted helper scripts end on their own (`sleep` for twice their bound).
Each deep-show run has its own `HOME` under the temp folder, so no hub answers and the lease is that `HOME`'s
`~/.cache/deepbuild-gpu/lease`, never the machine's.

Slow files (minutes, mostly waiting out the limits): `kit.rs`, `render_back.rs`, `render_thread.rs`, `frame_loop.rs`,
`helper_waits.rs`, `drain.rs`, `pool.rs`. `kit.rs` and `render_back.rs` need the machine's GPU; the rest run on wgpu's
noop backend or with no GPU. `lane.json` can list only `.test.mjs`/`.test.ts` files, so it lists none; its why says
the folder is alone for the GPU.

## The implementer adds

Names are this job's where the issue gives none; each is the smallest that lets its criterion be read.

Limits, each a `std::time::Duration` (`WAIT_FREE_RETRIES` a `u32`), set well above the longest settled wait perf
records (the issue's scope):

- `deep_gpu::wait::POLL_LIMIT`: one device poll through the one bounded wait.
- `deep_gpu::wait::CALL_LIMIT`: one render-thread call (`Worker::call`).
- `deep_gpu::wait::POOL_LIMIT`: a `Pool`'s drop.
- `deep_gpu::wait::WAIT_FREE_LIMIT` and `deep_gpu::wait::WAIT_FREE_RETRIES`: one `wait_free` and how many times a frame
  loop retries it.
- `deep_codecs::HELPER_LIMIT`: a helper's `ask` and its drop.

Calls whose types the tests read:

- `deep_gpu::memory::drain(&Device)` keeps returning `()`: landed callers (`tests/acceptance/3016/fixture.rs`,
  `crates/deep-scene3d-render/tests/held_memory.rs`, a dozen in deep-gpu-layer) call it as a bare statement, which a
  `Result` would turn into an `unused_must_use` warning the lint lane fails on.
- `deep_gpu::wait::take_expired() -> Vec<String>`: the bounded waits that expired in this process since it was last
  called, oldest first, each one text naming its wait and the thread it ran on (by `std::thread::current().name()`);
  taking empties the list. An expired drain's entry contains `drain`.
- `deep_codecs::Helper::ask(&mut self, &Value) -> Result<Value, E>` with `E: Display`: a cut, empty or non-JSON reply
  line, or no reply within `HELPER_LIMIT`, is `Err`, its text naming the request (containing its `op`).

Plants:

- `deep_gpu::wait::plant_polls_never_finish()`: from then on, every device poll through the bounded wait in this
  process waits as if the device never finished, until its limit.
- `deep-gpu run --planted render_call_never_answers`: the first render-thread call a scenario call makes runs work that
  never returns.
- `deep-gpu run --planted render_call_panics`: the first render-thread call a scenario call makes runs work that
  panics on the render thread.
- `deep-gpu run --planted slot_never_frees`: no slot of any view the run opens ever turns free, so each `wait_free`
  runs to its limit.
- deep-show scenario `"planted": "device_poll_never_finishes"`: each device poll a `render_back` or `kit` call makes
  waits as if the device never finished (`plant_polls_never_finish` from that call on is one way).
- deep-show scenario `"planted": "kit_render_thread_dies"`, `"kit_helper_dies"`, `"kit_helper_silent"`: the kit's GPU
  case ends on, respectively, the error a render-thread call returns once its thread is dead (work that panicked), the
  error `Helper::ask` returns for a helper that exits after half a reply line, and the error it returns for a helper
  that never replies.

Replies the tests read:

- A `deep-gpu run` call that ends on a failed render-thread call or frame loop replies `{"code": …, "reason": <text>}`
  (`refused`'s shape). Its reason names the call (contains `surface` for the `surface` call), and for an expired call
  also the thread (`deep-gpu render`); a frame loop's names `wait_free`. Each call after a panic replies the very
  reason the panicked call did.
- A 3D `render_back` that ends on an expired wait replies `not_presented` (as `outcome` or `code`) with the expired
  wait's name in `wait`.
- The kit's `verdict` can read `INCONCLUSIVE`.
- The lint: `scripts/bounded-wait-lint.mjs [--root <checkout>]`, a command of the lint lane in `scripts/lanes.mjs`. It
  reads the `.rs` files under `<root>/crates/*/src` (default: this checkout), prints one `FAIL …` line naming
  `<path>` relative to the root for each `PollType::wait_indefinitely()` there that isn't the one bounded wait's own,
  and exits 1 on a finding, 0 with none. A crate's `tests/` folder is out.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`, computed from the live issue. Each Rust test's name starts `ac<N>_`
and each failure message starts with the ID; each `lint.test.mjs` title starts with it.

| ID | Criterion | Test | What it reads and asserts | Base (predicted) |
|---|---|---|---|---|
| `#1414.e78969c9` | AC1 | `render_thread.rs`: `ac1_…never_answer…` | `deep-gpu run --backend noop --planted render_call_never_answers`, one `surface` call; within `CALL_LIMIT` + 120 s its reply's reason names `surface` and `deep-gpu render` | build fails (`deep_gpu::wait`); with it, `bad_input` for the unknown plant; on a base with only the plant, no answer within the bound |
| `#1414.21df5e74` | AC2 | `drain.rs` | noop device, `plant_polls_never_finish`, `take_expired` empty; `drain` on a thread named `acceptance 1414 drain` returns within `POLL_LIMIT` + 30 s; `take_expired` then holds an entry naming `drain` and that thread, and a second take is empty | build fails (`deep_gpu::wait`); with the plant alone, `drain` never returns and the bound fails |
| `#1414.fc8bcc3d` | AC3 | `pool.rs` | a one-worker `Pool` runs two jobs that leave a thread-local whose destructor parks forever, so the worker never exits; its drop returns within `POOL_LIMIT` + 30 s | build fails (`POOL_LIMIT`); with it, the drop never returns and the bound fails |
| `#1414.30079635` | AC4 | `kit.rs`: `ac4_a_kit_that_ends_on_an_expired_device_poll…`, and the unplanted guard | the kit (`test.kit.gpu`, fixtures, GPU backend, no hub) planted `device_poll_never_finishes` reads `INCONCLUSIVE`, no `FAIL` anywhere, held the lease (`lease.gpu` true) and the lease file is gone once the answer is read. Guard: unplanted it reads `PASS` holding and releasing the lease | build fails (`deep_gpu::wait`); with it, `bad_input` for the plant, and no INCONCLUSIVE |
| `#1414.5cbc82eb` | AC5 | none here (below) | the perf lane | — |
| `#1414.b2ff2e75` | AC6 | `render_back.rs` | a box scene shown, then `render_back` at 0 under `device_poll_never_finishes`: `not_presented` with a `wait`, within `POLL_LIMIT` + 300 s, and the render-back's GPU lease file gone after | build fails (`deep_gpu::wait`); with it, the unknown plant is refused |
| `#1414.b42cbc62` | AC7 | `frame_loop.rs` | `view3d` of the box scene, clean look, two frames, `--planted slot_never_frees`: within `WAIT_FREE_LIMIT` × (`WAIT_FREE_RETRIES` + 1) + 180 s the reply's reason names `wait_free` | build fails; with it, `bad_input`; with only the plant, the loop never ends |
| `#1414.24c23916` | AC8 | `lint.test.mjs` | the lint lane runs `scripts/bounded-wait-lint.mjs`; a temp root with a poll in `crates/deep-planted-1414/src/settle.rs` exits 1 with a FAIL line naming it; the same poll under `tests/` exits 0; this checkout exits 0 | the script is missing: every test fails |
| `#1414.94ad91ea` | AC9 | `render_thread.rs`: `ac9_…panic…` | `--planted render_call_panics`, 101 `surface` calls, all answered within one `CALL_LIMIT`: the first reason names `surface`, the next 100 are that reason exactly | build fails; with it, `bad_input`; with only the plant, the caller panics and the run ends with no answer |
| `#1414.db5ebbac` | AC10 | `helper_reply.rs` | a helper script that writes half a reply line and exits: `ask` of `{"op": "probe"}` is an error containing `probe`; a second test does the same for an empty line and a non-JSON line | builds (a local trait reads either `Value` or `Result`); `ask` answers `null` and the test fails naming the request `probe` |
| `#1414.969edcaa` | AC11 | `helper_waits.rs` | a helper that reads the request and sleeps: `ask` is an error naming `probe` within `HELPER_LIMIT` + 30 s, and its drop returns within the same; a helper that never reads its input: its drop returns within the same | build fails (`HELPER_LIMIT`); with it, both block and the bounds fail |
| `#1414.5dd9d39f` | AC12 | `kit.rs`: three `ac12_…` tests and the unplanted guard | the kit planted `kit_render_thread_dies`, `kit_helper_dies`, `kit_helper_silent`: each reads `INCONCLUSIVE`, no `FAIL`, held the lease, and the lease file is gone after; a failure names the lease file and its holder | as AC4 |

## Readings where the issue leaves a choice

- **`Worker::call` is reached through `deep-gpu run`.** deep-gpu-layer is a binary crate with no library, so a test
  can't call `Worker` itself; its public surface is the scenario binary, and each scenario call reaches the render
  thread through `Worker::call`. The `surface` call is the cheapest call that does, on the noop backend.
- **"Naming the call"** is the reason containing the scenario call's name (`surface`); a reason built from the closure's
  type name, or a name passed with the call, both contain it.
- **"At once" (AC9)** is the 101 calls all answered within one call's limit: a program in which any later call waits
  for its limit on the dead thread runs past it.
- **"Never exits" (AC3)** is a worker thread whose exit never finishes: its thread-local's destructor parks forever,
  which a real wedged encode looks like to `join`.
- **"A device poll planted to never finish" (AC2, AC6, AC4)** is a plant on the one bounded wait itself, since a real
  driver can't be wedged on demand and the noop device always finishes.
- **"Returns within its limit" (AC2)** leaves `drain`'s type as it is, `()`. The scope's "an expired wait names the
  wait and the thread" is read from the bounded wait's own record, `take_expired`, not from `drain`'s return.
- **"A check" (AC4, AC12)** is the canvas kit on the GPU backend, the check that holds the machine's GPU lease. With no
  hub its lease is the lease file; "holds 0 leases afterwards" is the file gone when the answer line is read, and the
  reply's `lease.gpu` being true shows it held one to release.
- **The unplanted kit (guard)** shows the planted kits' INCONCLUSIVE comes from the plant: on a machine whose kit can't
  pass on the GPU, it fails as `BLOCKED:` and the planted kits prove nothing there.
- **AC10's empty and non-JSON lines** are the scope's other two unreadable replies; on the base they answer `null` too.

## AC5: no frame slower

"No frame on the fixture scene takes longer than before for the added limits" is a timing criterion, best effort under
load (AGENTS.md, Delivery). No test here repeats it: it is the perf lane's reading of the frame-time budget tasks
against the merge base, `node scripts/perf.mjs` over `canvas-class-core-view` (its fixture scene
`benchmarks/canvas/core_view.json`, 300 warm frames, p95 GPU and CPU frame times), `canvas-class-showpiece` and
`canvas-frame-history`, in a budget window on the reference Mac. The implementer records one reading with the load; a
reading that is INCONCLUSIVE leaves the box unticked (`Part of #1414`).

## Not tested

Recovering a wedged device (not in scope). Each of the ~30 other `wait_indefinitely` polls one by one: the lint's run
over this checkout holds all of them to the bounded wait. The film frame loop (`film2d`, macOS window) beside
`view3d`'s. A hub's lease table: with a hub the kit's lease is the table's, released the same way.

## Unvalidated

This job compiled and ran nothing. The scenario shapes (the box scene, the clean look under `view3d`, the kit call)
are copied from base suites and tests, not checked; if a guard fails for a shape reason rather than a criterion's, the
dispute goes to a redraft.
