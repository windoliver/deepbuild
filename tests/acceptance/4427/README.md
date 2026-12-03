# Acceptance tests for #4427: coalescing dirty-range uploads and an O(touched) `Cache::retire`

Written first, blind, from issue #4427 (its body, scope, three acceptance criteria and proof line), the design it links
and base commit `dc2d56347` (origin/main), by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

AGENTS.md, GLOSSARY.md, `docs/technical-design.md`'s Dogfooding, and `node scripts/design-section.mjs --issue 4427`:
`docs/canvas-primitives.md`'s Render worker ("Uploads past the class's upload_bytes_per_frame continue in later frames
while the frame reports settling"); its other link, `#dirty-classes-and-content-key`, names no heading there. Epic
#4424 and #4433 for where the model lives (`formal/tla-perf/<Name>.tla` + `.cfg`, checked by TLC with
`tla2tools.jar`). At the base, for surfaces only: `crates/deep-gpu/src/upload.rs` (`Uploads::new`, `queue`, `flush`
returning settling, the FIFO and the tail `to_vec`), `cache.rs` (`Cache`, `Planted`, `Reader`, `read`, `release`,
`retire`, `writers`, `get`, `charged`, `totals`, and its two unit tests from #379), `counted.rs` (`Queue::write_buffer`
adds to `uploaded` and `writes`; `Wgpu::counts().read()`), `alloc.rs` (`note`, `core_thread`, `start`, `stop`,
`outside`), `device.rs` (`Backend::Noop`, `Gpu::open`, `Device { device, queue }`), `wait.rs` (`poll`),
`crates/deep-gpu/Cargo.toml`, `tests/noop.rs`, `crates/deep-gpu-layer/src/counting.rs` and `live.rs` (the caller of
`retire`, #420's retirement); `scripts/proof-change.mjs` (`criterionId`); suites 1414, 1468 and 3024 for format.

## Run them

**The implementer adds these entries** (this job may write only here):

```toml
# crates/deep-gpu/Cargo.toml
# Issue #4427: the acceptance tests, written blind in tests/acceptance/4427.
[[test]]
name = "acceptance_4427_uploads"
path = "../../tests/acceptance/4427/uploads.rs"

[[test]]
name = "acceptance_4427_cache"
path = "../../tests/acceptance/4427/cache.rs"

[[test]]
name = "acceptance_4427_accounting"
path = "../../tests/acceptance/4427/accounting.rs"
```

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked --no-fail-fast -p deep-gpu \
  --test acceptance_4427_uploads --test acceptance_4427_cache --test acceptance_4427_accounting
TLA2TOOLS=/private/tmp/tla/tla2tools.jar node --test tests/acceptance/4427/tla.test.mjs
```

`tla.test.mjs` finds the jar at `$TLA2TOOLS` (default `/private/tmp/tla/tla2tools.jar`) and Java at `$JAVA`, else
`$JAVA_HOME/bin/java`, else `java` on the path. Missing either, the TLC tests fail with `BLOCKED:`, never a pass. It runs
TLC from `formal/tla-perf/` as `java -cp <jar> tlc2.TLC -workers 1 -deadlock -metadir <tmp> -config
GpuUploadAndCacheCost.cfg GpuUploadAndCacheCost.tla`. `-deadlock` turns off TLC's deadlock check, so a model whose
cost steps end in a final state isn't failed for stopping there.

Every file runs on wgpu's noop backend or on no GPU. `cache.rs` holds the timing reading, so `lane.json` puts the folder
alone. `lane.json` can list only `.test.mjs`/`.test.ts` files, so its `timed` list is empty and its why names the file.

## Surfaces the tests assume

The issue names the first three. The fourth is this job's, the smallest surface that lets "visits <= 4 entries" be read.

- `deep_gpu::upload::Uploads::queue(&mut self, buffer: wgpu::Buffer, data: Arc<[u8]>)`, unchanged.
- `deep_gpu::upload::Uploads::queue_range(&mut self, buffer: wgpu::Buffer, offset: u64, bytes: Arc<[u8]>)`: `bytes`
  written at `offset`. The tests pass 64 B at a 64 B-aligned offset.
- `deep_gpu::upload::Uploads::flush(&mut self, queue: &deep_gpu::counted::Queue) -> bool`, unchanged: returns whether
  the frame is still settling. Upload bytes are read as `device.device.counts().read().uploaded`, so every byte flush
  writes must go through the counted queue (`write_buffer`, `write_buffer_with` or a counted staging copy), or the test
  fails and says the upload went around the counter.
- **`deep_gpu::cache::Cache::<R>::visited(&self) -> usize`** (assumed name): how many entries the cache has visited in
  its `retire` calls since it was made. It counts each cached entry a retire reads or changes, once per reading. A full
  scan of 10,000 entries counts 10,000 or more; retiring a revision that holds one entry counts 1 to 4. A count that
  never moves fails: retiring one entry must visit at least that entry.
- Heap allocations are counted as `alloc.rs` describes. `uploads.rs` installs a `#[global_allocator]` that calls
  `deep_gpu::alloc::note()` on each alloc, alloc_zeroed and realloc. The test thread calls `alloc::core_thread()`, then
  `alloc::start()` right before `flush` and `alloc::stop()` right after. Following `alloc.rs`, wgpu's own allocations
  count only outside `deep_gpu::alloc::outside(|| …)`. So flush must wrap its calls into wgpu (the queue write, a
  staging belt's calls) in `outside`, as `memory::drain` and deep-gpu-layer's frame path do, and allocate nothing of
  its own.
- Unchanged and read by `accounting.rs`: `Cache::new(Planted::default())`, `Cache::read(&mut self, &str, &Reader,
  FnOnce() -> Result<(R, Option<u64>), String>)`, `release(u64)`, `retire(u64) -> Vec<Retired<R>>` with `Retired {
  result, bytes }`, `writers(&str) -> Vec<String>`, `get(&str) -> Option<&R>`, `charged(&str) -> impl Iterator<Item =
  (&str, Option<u64>)>`, `totals() -> (usize, Option<u64>)`, `Reader { revision, writer }`. A key stays a `&str` at the
  interface; interning inside it is the implementer's choice.

## Criteria to tests

IDs come from `scripts/proof-change.mjs`'s `criterionId`, computed from the live issue. Each Rust test's name starts
`acN_<id hex>_` and each failure message starts with the ID. Each `tla.test.mjs` title starts with it.

| ID | Criterion | File: tests | What it asserts | Base |
|---|---|---|---|---|
| `#4427.30ca2f20` | AC1: `GpuUploadAndCacheCost.tla` passes with 0 violations | `tla.test.mjs`: the cfg check, the TLC check | `formal/tla-perf/GpuUploadAndCacheCost.{tla,cfg}` exist. The cfg lists `NoStaleBufferUploads`, `DirtyRangeUploadOnly`, `ZeroUploadHeapAllocs` and `RetireIsOTouched` under `INVARIANT(S)`, and the model defines each one. TLC prints `No error has been found`, reports no violated invariant and exits 0. | fails: neither file exists |
| | twins | `tla.test.mjs`: planted model, planted cfg | A planted model of the issue's trace (`staleUploaded = 2`, `bytesUploaded = 1,920,000`, `tailHeapAllocs = 1`, `cacheScanned = 10,000`) with the four invariants fails TLC with `is violated`. A cfg missing `RetireIsOTouched` fails the cfg check. | both pass (they bite) |
| `#4427.e1989932` | AC2: 5 revisions, 0 obsolete bytes; a 1-instance delta <= 256 B, 0 heap allocations in `flush()` | `uploads.rs`: `ac2_…five_rapid_revisions…`, `ac2_…single_instance_delta…` | A 640,000 B buffer (10,000 × 64 B) on the noop device, `Uploads::new(256 KiB)`. (1) Five whole revisions are queued before any flush and settled over at most 64 flushes. The buffer, read back, holds revision 5, and the counted upload bytes come to exactly 640,000 (0 obsolete). (2) Revision 5 settles, then one instance is warmed and another (instance 4,242) edited through `queue_range`. The edit's flush uploads <= 256 B (and at least the 64), isn't settling, makes 0 counted heap allocations, and the read-back buffer holds both edits. | build fails: no `Uploads::queue_range` (E0599). Against the base's own `queue`, (1) uploads 3,200,000 B, 2,560,000 obsolete (seen with a local shim, below) |
| | twins | `uploads.rs`: `ac2_…planted_fifo…`, `ac2_…planted_uploader_copying…` | A FIFO that uploads every queued version, and turns a range into a full-buffer upload, fails on `obsolete bytes` and `over 256 B`. One that coalesces and uploads only the range but copies it into a `Vec` inside flush fails on `heap allocations`. | pass at the base (they bite) |
| `#4427.2e833ae4` | AC3: retiring a 1-item revision on 10,000 entries visits <= 4 and takes < 5 µs p95 (>= 200× a scan); #379/#420 accounting unchanged | `cache.rs`: `ac3_…visits_at_most_4`, `ac3_…under_5_us_p95…`; `accounting.rs`: `ac3_…accounting_and_writer_charges…` | (1) 10,000 content keys, each read by its own revision, plus a 1-item revision. Retiring it hands back its one result, and `visited()` grows by 1 to 4. (2) 400 retires of fresh 1-item revisions on that cache: p95 < 5,000 ns and >= 200× the p95 of the planted scanning cache, both read in the same run. (3) A result shared by two writers is made once and charged in full to each. Retiring its first revision hands back only that revision's own result. Writers, charged, totals (with `None` while one result is unsized), release, a repeated retire and an unknown revision are all as the base does them, with 10,000 more entries present. | `cache.rs`: build fails, no `Cache::visited` (E0599). `accounting.rs` passes at the base, as it must (unchanged behaviour) |
| | twins | `cache.rs`: `ac3_…planted_cache_scanning…`, `ac3_…planted_scanning_cache_does_not_pass…`; `accounting.rs`: `ac3_…planted_index…` | A cache that scans every entry twice, as the base does, fails at `over 4` visits and never passes the time check. A reverse index that drops a shared result with its first revision fails at `shared result stays`. | pass at the base (they bite) |

## Readings where the issue leaves a choice

- **"Visits <= 4 entries"** is read from `Cache::visited()`, named above. That's the smallest counter the issue's
  "touches only the keys held by that revision" can be read through. Timing alone can't tell 4 from 40.
- **"0 obsolete bytes"** is what the counted queue uploaded beyond one copy of the 640,000 B buffer while five
  revisions settle, together with the buffer holding revision 5 after. A coalescing uploader uploads exactly 640,000 B.
- **"Inside `Uploads::flush()`"** is the edit's flush, read after one warm-up edit through the same uploader. A pool
  made on first use is allowed; a heap allocation on each frame isn't. Allocations count as `alloc.rs` defines them
  (outside wgpu's own calls), the counter #379 already uses.
- **The 256 KiB frame budget** is the test's: it makes the whole buffer settle over three flushes and the edit fit in
  one.
- **"< 5 µs p95 (>= 200× faster than scanning)"**: one reading of 400 retires, its p95, set against the planted scan's
  p95 from the same run. That's the issue's "scanning 10,000 entries" on this machine. It is a timing criterion,
  best-effort under load (AGENTS.md, Delivery). A reading that misses while the one-minute load is at or above half the
  cores, and is still at least 10× the scan (so it isn't the scan itself), fails with `INCONCLUSIVE:`, never a pass.
  Don't rerun it: report it INCONCLUSIVE, leave the box unticked and write `Part of #4427`. Any other miss is a
  failure.
- **"All #379 and #420 cache accounting & writer-charge tests pass unchanged"** covers two things. The two unit tests
  in `crates/deep-gpu/src/cache.rs` and suites `tests/acceptance/379`/`420` stay as they are and must pass (the
  implementer runs them). `accounting.rs` holds the same behaviour against the public `Cache` surface, so a reverse
  index that breaks shared results fails here too.
- **The TLA+ criterion** is read as TLC on the committed model and cfg, the path #4424 and #4433 plan. Fixing the
  bounds in the model (`<= 256`, `= 0`, `<= 16`) is the model's job. These tests check only that the four invariants
  are defined and checked, and that TLC finds none violated.

## Unvalidated or not tested

- The base can't build `uploads.rs` or `cache.rs`. To check that each assertion bites and can be met, this job built
  local copies outside the repo. In one, `Uploads::queue_range` was stubbed and the base's `flush` ran: it failed AC2
  with 2,560,000 obsolete bytes. In another, a reference coalescing uploader (`Vec` with capacity, writes wrapped in
  `alloc::outside`) passed all four upload tests. In a third, `visited()` was stubbed as a constant 0 or 1 on the
  base's cache: it failed the visit check (0 visits) and the time check (about 45 µs p95, 1–2× the scan). These are
  not in the suite.
- The bound values inside the TLA+ model; the reference-Mac before/after numbers the issue's proof line asks for
  (the implementer records them); `crates/deep-gpu-layer` callers of `retire`.
