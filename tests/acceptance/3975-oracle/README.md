# Oracle tests for #3975: upstream's parallel determinism on worker_buffers

Written blind beside `tests/acceptance/3975/`, from the same inputs (that folder's README, What was read), and the
issue's Oracle page `doneright/oracles/issues/3975.md`, which pins two upstream tests for criterion 2 and none for
criteria 1, 3 and 4. A linked test counts only when it runs against our output (#136), and these run against
`deep-logic`'s bakes and the web player's. The implementing agent doesn't edit these files.

## What was read

The Oracle page, the upstream files `crates/rapier3d/tests/thread_count_determinism.rs` and
`crates/rapier3d/tests/parallel_path_parity.rs` at the pinned commit, `tests/acceptance/1500-oracle/` and
`tests/acceptance/172-oracle/` for the shape of a port, and everything `tests/acceptance/3975/README.md` lists.

## Source

| Criterion | Upstream, pinned | File (test) | Use | License |
|---|---|---|---|---|
| 2 (`#3975.ee809b76`) | the upstream physics engine, commit `3406750a38286a0d3c7d0f4be2f9d53153e81d90` | `crates/rapier3d/tests/thread_count_determinism.rs` (`identical_results_for_any_worker_count`) | port | Apache-2.0 |
| 2 (`#3975.ee809b76`) | the same commit | `crates/rapier3d/tests/parallel_path_parity.rs` (`parallel_and_sequential_builds_agree`) | port | Apache-2.0 |

No upstream code is copied. The rule is re-expressed in the receiving file, whose header names both upstream files,
the commit and the license. The receiving file keeps upstream's numbers:

- `identical_results_for_any_worker_count`: a reference run on 1 thread and 160 steps. Every step is compared, in
  order, and the test stops at the first step that diverges, naming that step and the thread count against 1, with
  both values. Upstream samples its checksum every 10 steps, so the deep hash is kept every 10. Upstream's pools are
  2 and 8 threads; ours are `worker_buffers` on 2, 4 and 8, adding the issue's 4. Upstream's per-step state, events
  and phase checksum become our step hash, each block's fuel, and the deep hash.
- `parallel_and_sequential_builds_agree`: separate builds, one parallel and one single-threaded, agree on one hash
  after 220 steps of settling and ten drops 40 steps apart, 620 steps in all. Ours are `worker_buffers` on 4 threads
  against `one_instance` and the web player, single-threaded wasm in headless Chrome. They must agree on the last deep
  hash. A deep hash is kept every 20 steps, so it is taken at step 619 or the latest before it.

Left out: upstream's scene, its soft bodies and its event log. No world field reaches the engine, so our fixture is
#212's 8,000-agent steer with 8 blocks.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `thread-count-determinism.test.ts` (3, slow) | `#3975.ee809b76` | 160-step bakes of the fixture under `worker_buffers` on 1, 2, 4 and 8 threads; 3-step bakes on 1 and 2 threads with `--planted sync_skips_dirty_page`; 620-step bakes under `one_instance` and `worker_buffers` on 4, and the web player in headless Chrome |

It imports the fixture, its piece and the `--verdict` runner from `../3975/` and #212's helpers from `../212/`.

## Planted names to add

`sync_skips_dirty_page` (see `tests/acceptance/3975/README.md`). On 2 threads it must fail upstream's every-step
comparison at step 1, `2 threads vs 1`.

## Run them

Node 24, a debug `deep-logic` from `DEEP_BIN_DIR` or built as #212's helpers build it, and headless Chrome at
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` or `CHROME_BIN`. Either missing is `BLOCKED`.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3975-oracle/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3975-oracle --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/3975-oracle/node_modules
```

## What this job ran, and what it didn't

This job ran the type check. It ran no bake and no Chrome, and built no Rust. Every test here drives the binary, so
none was run at the base: the base has no `--verdict worker_buffers`, so each would stop at its first bake.
