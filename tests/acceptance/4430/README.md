# Acceptance tests for #4430: fair aging in the slow lane, memory backfilling, per-writer canvas admission

Written first, blind, by a job that saw only issue #4430, the design and base commit `cca70d6f7` (`origin/main`). No
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4430 as of December 2, 2026 (open, no comments): its three findings, Scope, four acceptance criteria and
  Proof. Sibling #4433, for the folder `formal/tla-perf/` and the `.tla` with `.cfg` pair. Epic #4424 was not needed.
  `reports/tla-design-validation-2026-11-29.md` is not in the repository and was not read.
- The design: `node scripts/design-section.mjs --issue 4430 --all` (The canvas core), `docs/canvas-primitives.md`
  Admission and latch, and `docs/technical-design.md` Fast and slow lanes. AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/gate-runner.ts` (`stop`, `turnEnded`,
  `queueSlow`, `place`, `pump`, `runPlace`, `onBase`), `slow-queue.ts` (`inStartOrder`), `gate-options.ts`,
  `heavy.ts` (`HeavyQueue.wait`, `attempt`, `release`), `admission.ts`, `packages/leases/src/index.ts` (`openLeases`,
  the `mem` pool), `canvas.ts` (`Canvas.call`, `next`, `start`, `send`), `hub-canvas.ts` (`show`),
  `scripts/proof-change.mjs` (`criterionId`), `wait-ratchet.mjs`, `lanes.mjs`. The blind suites `3932`, `3933`, `3927`
  and `3563` were read for format and for how they drive these classes.

## Run them

```sh
npm ci
npm run build --workspaces
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4430
node node_modules/typescript/bin/tsc -p tests/acceptance/4430/tsconfig.json
```

Run from the checkout's root with the repo's Node (24.22). The whole folder takes under a second, plus TLC's run. No
hub, no cargo build, no network and no model is needed. The only process started is TLC under `JAVA`. Without
`JAVA` the test runs `java` from `PATH`. If no Java runs, or `TLA2TOOLS` names no file, the model test fails with a
message starting `BLOCKED:`. It never passes in that case. The folder runs with the parallel suites and has no
`lane.json`.

## The surfaces

- **`worktree-wait.test.ts`** drives the hub's own `GateRunner` in one process, as `3932` does. `gate-world.ts` hands it
  only what the hub would: two check slots, of which a slow run may hold one; a snapshot per stop; and a run that ends
  when the test ends it. A stop is `gate.stop` with one check, then `gate.turnEnded`. The budget is 0, so every check
  goes to the slow lane. A run ends `failed`, so no `on_base: fails` check runs on the merge base.
- **`memory-backfill.test.ts`** drives `HeavyQueue` (`@deepbuild/hub/lease`) on a real lease table with a 1,000 MB
  `mem` pool, as `3933` does. Each command's memory is read from its heavy.command entry (`entryMemory`). The kernel's
  reading is left unread.
- **`canvas-admission.test.ts`** drives the hub's `Canvas` (`packages/hub/src/canvas.ts`), the queue `HubCanvas.show`
  hands every revision to. Only the canvas executable is replaced (`canvas-core.ts`), through `vi.mock` of `spawn` and
  `existsSync` for the `deep-show` path alone. The stand-in core speaks the base core's line protocol, as `3927`'s test
  core does: it answers a world line `ok`, and answers a call with `made_for: <document title>`. It records the order
  it reads calls, and can hold its answers from a named call until the test releases them.
- **`model.test.ts`** runs TLC on `formal/tla-perf/SchedulerFairnessAndHOL.tla` with the `.cfg` of the same name beside
  it.

## Criteria to tests

Each tag is `#4430.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it from the issue's body.

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#4430.70f9dd61` | `SchedulerFairnessAndHOL.tla` passes with 0 violations | `model.test.ts` | TLC checks formal/tla-perf/SchedulerFairnessAndHOL.tla with its .cfg and finds 0 violations of BoundedWorktreeWait, NoMemoryQueueHOL, NoCanvasWriterFloodHOL |
| `#4430.5ccd06c2` | F-2: b dispatched within 2 rounds | `worktree-wait.test.ts` | under the F-2 workload, worktree b's waiting check starts within 2 dispatch rounds while a and c keep queuing faster checks that rank above it |
| `#4430.b4d350a0` | F-10: small starts at once, big runs next | `memory-backfill.test.ts` | under the F-10 workload, small (50 MB) starts at once while big (600 MB) waits on 500 MB free, and big starts next once 600 MB frees |
| `#4430.d4faa46c` | F-34: A coalesces, B within 1 slot wait | `canvas-admission.test.ts` | … session A's obsolete intermediate revisions coalesce to its latest: A2 to A7 never reach the canvas core and are answered superseded, A8 gets its own reply |
| `#4430.d4faa46c` | | `canvas-admission.test.ts` | … session B's one call executes within 1 slot wait: the call in flight when it arrived, and none of session A's queued revisions after it |

### Model (`#4430.70f9dd61`)

Asserted:

1. The `.tla` and `.cfg` exist.
2. The `.cfg` has an `INVARIANT(S)` section.
3. Each of the three invariants is defined in the `.tla` and named in the `.cfg`.
4. TLC prints no `is violated`, `Error:` or `TLC threw`.
5. TLC prints `Model checking completed. No error has been found.` and exits 0.

The bounds `<= 2` and `<= 1` are the model's to state. The test checks the invariants by name and does not parse
their bodies. The test was checked against a throwaway model written for that purpose and deleted afterwards: it
passed when every invariant held, and it failed with `Invariant NoCanvasWriterFloodHOL is violated` when one was
broken.

### F-2 (`#4430.5ccd06c2`)

Worktree a stops with a faster check, `unit-slow` (`on_base: fails`, 30 s), and its run takes the slot. Worktree b
stops with `journey` (`on_base: passes`, 300 s), which queues. Then, for up to 8 rounds: c and a take turns stopping
with the faster check, and the run going ends. Asserted:

1. b's run starts at all.
2. b's run starts at the 2nd freed slot or earlier.

On the base, `on_base: fails` ranks above queue order, so b is never dispatched. The run fails at assertion 1 with
`a1 c1 a2 c3 a4 c5 a6 c7 a8`, the issue's trace. That base is the non-aging scheduler the criterion names. To check
the test can pass, it was run against a scheduler with no ranking (pure queue order): it passed.

### F-10 (`#4430.b4d350a0`)

A running 500 MB command leaves 500 MB of the 1,000 MB pool free. big (600 MB) joins and waits. small (50 MB) joins.
Asserted:

1. small is granted and holds 50 MB.
2. big still waits.
3. Once the 500 MB command ends, big's next poll is granted and holds 600 MB.

On the base, small waits with `session:BIG is ahead of it in the queue`. To check the test can pass, the base's
bounded pass for a head waiter blocked by memory outside DeepBuild (#3933) was widened to cover one blocked on the
`mem` pool. The test then passed.

### F-34 (`#4430.d4faa46c`)

Session A sends A1. The core reads A1 and holds its answer. A sends A2 to A8 without waiting. B then sends B1 on its
own document. The core is released.

Coalescing asserts:

1. A2 to A7 never reach the core and are answered `outcome: superseded`.
2. A8 reaches the core and gets its own reply.

B's test asserts:

1. A1 was the only revision in flight when B1 arrived.
2. B1 gets its own reply.
3. Of A's revisions, at most 1 is read before B1, the one in flight included.

On the base, the core reads `A1 A8 B1`, so B waits for 2 slots. The coalescing test already passes on the base:
#3927's newest-wins admission holds it. To check B's test can pass, it was run against a `Canvas` that hands the next
slot to a lane other than the last one served (round-robin between sessions). Both tests passed.

## Readings where the issue and the design leave a choice

- **A "round"** is one slow-lane slot freeing and the pump starting the next run. "Within 2 rounds" means b's run is
  the 1st or 2nd started after b queued.
- **The F-2 workload's "faster checks"** rank above b's on the base by `on_base: fails`. Ranking by expected time alone
  would not starve b on the base, because only `on_base` and a person-opened turn rank the slow queue there.
- **"1 slot wait"** counts the session-A call in flight when B arrived. B may be read right after it, or after A8 if
  A1 is the only call in flight. The test does not require B1 ahead of A8.
- **The F-10 pool** is 1,000 MB with 500 MB held, so the free memory is the issue's 500 MB. "Big runs next" is read
  as: big's first poll after the memory frees is granted.

## Not asserted

- The planted non-aging scheduler and the planted pre-fix models. Those are the implementer's, or #4433's.
- The bounded bypass count under an endless stream of small jobs. #3933's suite covers that for memory outside
  DeepBuild.
- The Rust side (#4376), `HubCanvas`'s quotas, rate limits and `coalesce_key`, and anything through a running hub.
- Fast-lane priority for held stops, which the base already has and the Scope keeps.

## What this job did besides writing

Each "can pass" check above was made by editing one source file on disk, running the one test, and copying the
base's file back at once. Those edits were `slow-queue.ts`, `heavy.ts` and `canvas.ts`. The throwaway model was made
under `formal/` the same way and removed. `git status` showed only this folder afterwards. `scripts/repo-rules.mjs`
reports one `BLOCKED physics-build` (no `target/debug/deep-physics` in this checkout); it names no file here.
