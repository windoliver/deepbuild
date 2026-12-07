# Acceptance tests for #4364: a physics step stops rebuilding static collider maps and double-scanning contacts

Written first, from issue #4364 (its Scope, five acceptance criteria and its Proof line), the design sections it names
(`docs/technical-design.md`: The physics module; `docs/canvas-primitives.md`: World and backend `physics.world@1`) and
base commit `bb228c4b5` ("Merge pull request #4696 …"), by a job that never saw an implementation; none existed, and no
other worktree, branch or pull request was read. The worktree stood at `6db2698b7`, one merge past `bb228c4b5`, which
touches neither `crates/deep-physics-rapier`, `crates/deep-canvas-physics` nor `crates/deep-play`, so the fixtures read
from it are the base's. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- The issue, live with `gh issue view 4364 --repo windoliver/deepbuild`; AGENTS.md; the two design sections
  (`node scripts/design-section.mjs --issue 4364`).
- At the base, only for the surfaces these tests extend: `tests/acceptance/1918/`, `1919/`, `1921/`, `2009/`, `2011/`
  (READMEs and helpers), `tests/acceptance/4420/lane.json`; `crates/deep-physics-rapier` (`runner.rs`'s `take`, `run`,
  `bake`, `time` and `backend_calls`, `lib.rs`'s `tally` and `Backend::read`, `occurrences.rs`'s `before`, `uses` and
  `gather`, `planted.rs`, `main.rs`, `Cargo.toml`); `crates/deep-canvas-physics/src/reading.rs` (`take`, which reads
  the backend once a step when any output is valued) and `doc/reads.rs` (`Output::valued`); `scripts/physics-budget.mjs`
  and `scripts/proof-change.mjs` (criterion IDs).

What the base does, which these tests don't credit: a bake whose world has a valued output calls `Backend::read()` in
`reading::take` and again in `Run::take` on every step with read body series; `gather()` builds `uses()`, a `BTreeMap`
of every collider, on every step; the `test-count-calls` build counts `read` and `step` but no lookup build; the `time`
reply gives each step's whole backend step as `ms` and nothing splits Rapier's own step out.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/4364 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/4364/tsconfig.json
```

| File | Builds |
|---|---|
| `ac1-byte-parity.test.ts` | `cargo build --locked --bin deep-physics` (#2009's helper) |
| `ac2-collider-lookup.test.ts`, `ac3-one-read.test.ts` | `cargo build --locked -p deep-physics-rapier --bin deep-physics --features test-count-calls` |
| `ac4-wrapper-time.test.ts` | `cargo build --release --locked -p deep-physics-rapier --bin deep-physics` here, and the same in a `git archive bb228c4b5` export in a temporary folder with its own `CARGO_TARGET_DIR` (git's `GIT_*` variables and any `RUSTFLAGS` stripped) |

Binaries are copied into temporary folders and deleted after each file; the base export and its target are deleted as
soon as its binary is copied out. Every test has a 60-minute timeout (#2009's `TIMEOUT`). `lane.json` runs the folder
alone: ac4 is timed. Nothing but `git archive`, `tar`, `cargo` and `deep-physics` is started, each waited for.

## The surface under test

Every call, reply field, cargo feature and planted name below that the base lacks is this job's invention, the
smallest the criteria need; the implementer adds exactly these, or a dispute goes to a blind redraft.

- `deep-physics`, JSON lines (#2009, #2010, #1918, #1921): `bake` with `world` or `scene` + `world`, `steps`, `read`
  (bodies whose series it answers) and `values: true`; its reply's `key`, `step_hashes`, `occurrences`, `outputs`,
  `bodies` and `values`; `runtime`'s `runtime_digest`. Unchanged from the base.
- **`backend_calls` (`test-count-calls`, #1919) counts `uses`**: each time the wrapper builds the lookup of every
  collider's body ID and shape-use index, one `uses`, so `{"ok": true, "calls": {…, "uses": n}}`. Built once with the
  world, it reads at least 1 after a bake.
- **`time` answers `solver_ms`**: beside `ms`, one number a step, the milliseconds spent inside Rapier's own world step
  call (all of them, if a step makes more than one) during that step, so `ms[k] − solver_ms[k]` is the wrapper's time.
  `{"ok": true, "target", "ms": [n], "solver_ms": [n], "top": […]}`. It must not change what a step computes, and the
  wasm32 build (which has no `Instant`) must step as before.
- Planted names, each through `deep-physics --planted <name>`, listed in `crates/deep-physics-rapier/src/planted.rs`'s
  `PLANTED` and taken by `Run::new`:
  - `occurrences_rebuild_uses` (new): `gather()` rebuilds the all-collider lookup from every body's colliders on every
    step, as the base does, counting `uses` each time in a `test-count-calls` build; everything else as shipped.
  - `take_reads_twice` (new): `Run::take` calls `Backend::read()` once for the valued outputs and again for the read
    body series on each step, as the base does.
  - `occurrences_in_engine_order` (the base's, #1918): occurrences in the engine's order, unsorted.

## The worlds

- The drop: #1921's 800-body drop scene (`dropScene()` from `../1921/helpers.ts`, imported read only), 600 steps;
  baked with `read: ["boxes#1000", "balls#1399"]` and `values: true`; timed by `time` with its scene.
- The rig (`rig()`): a floor, a 0.1 m rubber ball dropped from 1 m (restitution 0.5), a 0.5 m crate sliding at 2 m/s,
  and a 1 m bar hinged to the world at one end, falling from level so its tip strikes the floor; outputs `ke` (an
  `expr` over the ball's speed and mass), `ball_speed` and `touches` (valued), `swing` (joint coordinate), `load`
  (joint force) and `ball_at` (position). 240 steps, `read: ["ball", "arm", "crate"]`, `values: true`.

## Criteria

| Criterion | Test | Planted twin |
|---|---|---|
| 1 `#4364.a9de01e0` byte-for-byte parity | `ac1`: the drop and the rig against `fixtures/base.json` | `occurrences_in_engine_order` on the drop, caught by the same comparison (the rig writes too few occurrences a step for engine order to differ) |
| 2 `#4364.0162dcd4` no per-step all-collider lookup | `ac2`: `uses` per step is 0 (two bakes, 120 and 240 steps, one process: the counts' difference of differences over 120) | `occurrences_rebuild_uses`: ≥ 1 a step (`ac2`) |
| 3 `#4364.a04e5dc2` one `read()` a step | `ac3`: `read` per step ≤ 1 on the rig, the same way | `take_reads_twice`: > 1 a step |
| 4 `#4364.e0f1071b` wrapper time −40% | `ac4`: release builds, one warm-up round, then five rounds of merge base and this checkout | none |
| 5 `#4364.32301061` four suites unchanged | no test here: see below | the suites' own |

`fixtures/base.json` holds what the base's debug `deep-physics` answered: the runtime (`runtime_digest`), and for the drop
and the rig the bake key, every step hash, and the SHA-256 of each of `occurrences`, `outputs`, `bodies` and
`values` as `canonical` JSON (#1918's: each `-0` kept). A build whose `runtime_digest` differs from the recorded one
(another target, rustc or pin, which the key names) compares everything but the key, and then reads INCONCLUSIVE, never
PASS.

Criterion 4's comparison, with the solver held fixed: the same document steps through the same Rapier states at both
trees (criterion 1), so Rapier's own step costs the same at both. The merge base's wrapper time is the median of its
five runs' whole time (Σ `ms` over the 600 steps) less the median of this checkout's five runs' Σ `solver_ms`; this
checkout's is the median of its runs' Σ (`ms` − `solver_ms`). The drop is 1 − ours ÷ the base's, at least 0.40. The
twin is judged the same way against the base runs of its own rounds (its solver time standing in): its drop is under
0.40, and its fastest run's wrapper time is above the slowest of this checkout's runs in those rounds. Its rounds are
separate, so a twin that won't run fails only its own test. Each run's 1-minute load is in the message; a base whose whole time isn't above the
solver's is INCONCLUSIVE. Under AGENTS.md's budget rule this is one reading, recorded with its load.

Criterion 5: the #1918, #1921, #2009 and #2011 suites, unedited, each run with its own README's command on macOS
arm64; their wasm32 legs are #2011's web host (`node scripts/physics-budget.mjs`, ac2) and `node
scripts/physics-wasm32.mjs` where those suites call it. Their runs are the proof; this folder adds none.

## The base

See `BASE-FAILURE.txt`.

Dec 4: the owner dropped criterion 2's clause that the planted rebuild "fails the alternated timing check" (#4364, PR #4755). The rebuild costs about 0.019 ms a step, so a fix fast enough clears 40% with or without it. `ac4`'s twin test and the blind redraft of that clause were removed with it.
