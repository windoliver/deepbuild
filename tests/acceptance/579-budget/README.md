# Acceptance tests for #579, criteria 1, 2 and 5: the cache manifest's disk budget, its floor, and their costs

Written first and blind, from issue #579's body, the design sections it links (`docs/canvas-primitives.md`: Carried
state: the cache manifest; Carried state; Content key; `docs/technical-design.md`: Evidence), AGENTS.md, GLOSSARY.md
and base commit `30acbf636` (`claude/i579-cache-manifest`), which declares the manifest
(`crates/deep-canvas/src/registry/carried.rs`) and holds `tests/acceptance/579/` for criteria 4 and 14, and no
implementation of these three. Read at the base for the surfaces extended: `tests/acceptance/579/`, `522/` (its lab,
views and frames), `1918/` (`rng`, `useTemp`), `2009/` (the build, `obj`, `none`, `caught`), `2010/` (the
ball-and-goal lab), `crates/deep-physics-rapier/src/runner.rs` (`bake`, `keep`, `stored`, `seek`, `play`),
`runner/live.rs`, `runner/timeline.rs`, and `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`,
`idleSince`). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

| Criterion | ID | File |
|---|---|---|
| 1: "With the budget set to 1 GB for the test, a physics lab's bakes for 30 revisions of its 60 s span, 80 MB each, keep what the entries take on disk at or under 1 GB: the bakes the current revision and a golden name stay, and the others go least recently read first; the lab's frames after each removal match by pixel hash those of a run with no budget; a planted manifest that removes the bake the current revision names makes the next seek simulate again and fails, naming the key" | `#579.66c52068` | `eviction-order.test.ts` |
| 2: "With the test volume's free space held at 2.1 GB, a write that would leave it under 2 GB removes cache entries first and never writes past the floor; with only a job's output left, an irradiance bake a light job made, the new entry isn't written and its result is rebuilt when next needed, while the job's output stays; a manifest that removes the job's output to make room fails, naming it" | `#579.f1654c5c` | `floor.test.ts` |
| 5: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a lookup takes under 50 µs at p95 and choosing the next entry to remove under 1 ms with 100,000 entries (targets, to be measured); nothing runs per frame" | `#579.58cfb4d4` | `budgets.test.ts` (timed) |

## Run them

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/579-budget --no-file-parallelism
npx tsc -p tests/acceptance/579-budget/tsconfig.json
```

`lane.json` runs the suite alone. Each file builds `deep-physics` in its `beforeAll` with
`cargo build --locked -p deep-physics-rapier --bin deep-physics` (through `../2009/helpers.ts`'s `cargoError`, so
`CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set), honoring `CARGO_TARGET_DIR`, and copies each binary
into a temporary folder before the next build:

| File | Builds | Disk |
|---|---|---|
| `eviction-order.test.ts` | clean, then `--features test-cache-removes-current` | up to 1 GB per budgeted store, and a 30-bake store with no budget |
| `floor.test.ts` | clean, then `--features test-cache-removes-job-output` | at most 100 MB a store |
| `budgets.test.ts` | clean | one bake |

Stores are temporary folders, deleted after each test. No process is started but `cargo` and `deep-physics`, each
waited for or stopped by its own PID.

`budgets.test.ts` is timed: its second test judges five readings, after one warm-up, with `judgeLimit` and each run's
idle cores (`idleMark`, `idleSince`). Only on a reference Mac under the perf lane's rule does it read PASS or FAIL;
elsewhere it fails with `INCONCLUSIVE:` and the rule's reason, never a pass, and is never retried. Its targets are the
issue's fixed limits. Deviation: "compared with the merge base" has no reading here, since the merge base has no cache
index to time; the limits are judged as fixed targets.

## The surface under test

The issue names the manifest entry, the budget (20 GB), the floor (2 GB), the removal order and the planted
manifests, but no call, field or feature. **Every name below that the issue or the design doesn't give is this job's
invention**, the smallest these criteria need, on `deep-physics`'s existing calls (`bake`, `seek`, `view`, `frame`;
#2009, #2010, #522 READMEs). The lab is #522's `lab()` with the ball's kick `(6 + 0.05 r, 3, 0.4)` m/s for revision r,
an empty track, `steps: 7200` (60 s at 120 Hz), frames of 60/1 (0 to 3600).

### Call fields

- **`bake`** gains:
  - **`budget: bytes`**: the store's disk budget for this test (absent: 20 GB).
  - **`pad_to: bytes`**: the entry takes exactly this many bytes as the manifest counts it, and that many on disk (the
    test's stand-in for an 80 MB bake).
  - **`kept_while: ["revision" | "golden"]`**: what names this bake. A store's current revision names only the newest
    bake given `"revision"`; a bake given `"golden"` stays named by its golden. A bake with none is a cache.
  - **`hold_free: bytes`**: the test's hold on the volume. The store reads its volume's free space as `hold_free` less
    the bytes its entries take now, in place of the volume's own (`free_bytes`), and writes nothing that would leave it
    under the 2 GB floor.
  - Reply: **`written: bool`** and **`removed: [{key, kind, bytes}]`**, the entries removed to make room, in order.
- **`seek`** (with `frame`) gains `hold_free` and, in its reply, **`simulated: bool`** (true when the store held no
  bake under the key and the seek baked again, waiting for it, as a check on the virtual clock does) and
  **`pixel_hash`**: the sha256, 64 hex, of the lab's frame drawn on the CPU. A seek counts as a read of its bake.
- **`put`**: `{"call": "put", store, kind, key: 32 hex, bytes, rebuild: "evaluation" | "job", hold_free?}` writes an
  entry of `kind` (here **`light.irradiance`**, `rebuild: "job"`: an irradiance bake a light job made). Reply as
  `bake`'s.
- **`cache`**: `{"call": "cache", store}` → `{"ok": true, "entries": [{key, kind, bytes, rebuild, kept_while}]}`, every
  entry the store's manifest holds. A bake's kind is **`physics.bake`**.
- **`cache_time`**: `{"call": "cache_time", entries: 100000, lookups: 10000, seed}` fills a store index with that many
  seeded entries and read times, times that many lookups and one choice of the next entry to remove →
  `{"ok": true, entries, lookup_p95_ns, choose_ns}`.
- **`frame`** replies gain **`cache_ops`**: the manifest's lookups, writes and removals that frame.

### The order the tests expect

Writing an entry counts as reading it. Before a write of n bytes, while the entries plus n would pass the budget (or
leave less than the floor free), the cache entry read least recently goes first: never a named one, never one with
`rebuild: job`, never the entry being written. When none is left to remove, the entry isn't written (`written: false`),
nothing else is removed, and the reply is still `ok: true`. `helpers.ts`'s `LeastRecentlyRead` is that rule.

### Planted wrong programs (Cargo features of `deep-physics-rapier`)

| Feature | Criterion | Wrong program |
|---|---|---|
| `test-cache-removes-current` | 1 | The manifest also removes the bake the current revision names, as least recently read. |
| `test-cache-removes-job-output` | 2 | The manifest removes the job's output to make room. |

`twins.json` lists each by its criterion.

## What each test expects to fail at the base

At the base neither planted feature exists, so those builds fail (`deep-physics builds with --features …`). Past
that, on the clean build: `bake` ignores the new fields and its reply has no `removed`, failing the first assertion of
every test in `eviction-order.test.ts` and `floor.test.ts` (`the write names what it removed`, or, for `put`, an
answer with no `written`); `seek` keeps answering `no_bake` with no `simulated` or `pixel_hash`; `cache`, `put` and
`cache_time` are unknown calls; `frame` has no `cache_ops`. A program that removes nothing passes the budget, the
listing fails; one that removes everything loses the named bakes; one that removes in write order fails the seeded read
sequences.
