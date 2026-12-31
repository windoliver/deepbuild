# Fifth blind redraft of #5876's first criterion (`#5876.272b8824`)

Written blind from issue #5876's body, the five design sections it links (`node scripts/design-section.mjs --issue
5876`), the owner's ruling of 2026-12-28 on "the measured drop", the earlier drafts' fixture readings handed to this
job, and the base (main `4077ca4f52` less #5876's work). No implementation, PR, comment, other checkout or earlier
`tests/acceptance/5876*` folder was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft.

> On a fixture whose frame is over its class because one planted pass shades every pixel eight times, the read's first
> row is that pass, and its `saves_ms` is within 25% of the measured drop once the pass is removed (drafted); a planted
> read that ranks by the estimate alone, on a fixture whose estimate and measurement disagree, fails, naming the row

## Run them

On the reference Mac, with nothing else drawing on the GPU:

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5876-redraft5-272b8824 --testTimeout=3600000 --no-file-parallelism
```

The file first runs `cargo build --locked --bin deep-show` (debug, default features) and copies the binary to a
temporary folder. Each test drives `deep-show run` (#393's one-scenario-line convention, #411's `deep_query` call) in a
temporary evidence folder. HOME is left as it is, so deep-show takes the machine's GPU lease (the hub's, or
`~/.cache/deepbuild-gpu/lease` with no hub, as `crates/deep-show/src/kit/lease.rs` says), not one in a test folder.
A read that says `INCONCLUSIVE` or `BLOCKED` anywhere fails the test with that word first; it never passes. At the
base, deep-show's `main.rs` declares a `frame_cost` module whose file isn't in the tree, so the build should fail
there (read, not built).

## The fixture

Two 3D documents at 1920 × 1080 under an orthographic camera (#1173's form): a 1 cm `mark.box@1` at the origin, and in
the planted one a `particles@1` item anchored to it, eight still puffs (`count: 8`, eight births in the first 0.1 s,
life 100 s, no motion), each 2,400 px across at opacity 0.1 with `resolution: full`. A 2,400 px puff centred on a
1920 × 1080 frame covers every pixel, so the pass shades every pixel eight times. The design gives puffs
`resolution: full | half = half`; at the default half a puff shades a quarter of the frame's pixels, so `full` is
what "every pixel" asks for. The bare document is the same less the particles item. Both read `of: {t: "1s"}` over
the default 120-frame window, when all eight puffs are alive.

### The estimate against the class

The estimate is the base's cost model (`crates/deep-canvas/src/cost.rs` `estimate_by`, `crates/deep-canvas/costs.json`):
each pass it charges costs `ns_per_pass` plus its pixels times `rw_bytes_per_px` at the `us_per_mb` of the side of
`step_mb` that traffic falls on, with the pixels the document's `size`; overdraw, puff count and resolution enter no
term. At 1920 × 1080 = 2,073,600 px:

| Pass | Fixed | Traffic | Estimate |
|---|---|---|---|
| `scene3d.output` | 20,759 ns | 12 B/px = 24.88 MB, `step_mb` 0, × 29.3938 µs/MB = 731.4 µs | 752.2 µs |
| `scene3d.geometry` | 59,789 ns | 20 B/px = 41.47 MB, at or over 14 MB, × 15.2152 µs/MB = 631.0 µs | 690.8 µs, plus 24.27 ns a vertex of the box (under 1 µs) |
| `effects.particles` | 25,083 ns | 12 B/px = 24.88 MB, under 93.5 MB, × 0.0454 µs/MB = 1.1 µs | 26.2 µs |

So the planted document's GPU estimate is about 1.47 ms (the check read 1.49 ms for the same scene in the fourth
draft, whose puffs differed only in resolution, which no term reads), the bare one's about 1.44 ms, and CPU about
0.03 ms against the figure class's 4 ms. The plant is priced at almost nothing: 26 µs.

The class is `budget: {class: figure, frame_gpu_ms: L}`, a tightening of the figure class's 2 ms. Each test reads the
check's estimate E from the check itself, showing the planted document under `frame_gpu_ms: 0.001` and taking
`over_budget`'s `actual.gpu_ms` (as #5878's ac7 sets its cap from the estimate), and sets L to 1.05 × E rounded up to
0.001 ms: about 1.565 ms with E = 1.49. The estimate is the same on every machine, so both documents are presented
with a 5% margin. The test then shows, from the two reads, that the frame's GPU p95 is over L with the plant and
within L without it, and prints the two frames' times and L when that fails.

Whether the frame is over L by measurement is the one thing this job can't work out: it needs the puffs' measured
time at full resolution plus the bare scene's to pass about 1.57 ms. The readings handed over give eight puffs at
1920 × 1080 about 0.55 ms as one pass, without saying at which resolution. At half, full shades four times the
pixels. The scene's own drawing read 0.8 to 1.3 ms over real geometry; this scene has only a 1 cm box.

## Tests

`planted-pass.timed.test.ts` (timed: it judges measured GPU times):

1. `#5876.272b8824 with eight full-frame puffs putting the frame over its class, the first row is their pass and its
   saves_ms is within 25% of the frame's measured drop without them`. The planted pass is the one `kind: pass` row in
   the read with the plant whose `id` isn't in the read without it; there must be exactly one. The drop is the whole
   frame's GPU p50 with the plant less the whole frame's GPU p50 without it (the owner's ruling).
2. `#5876.272b8824 a planted read that ranks by the estimate alone, on the puffs the estimate prices below another
   pass, fails naming the planted pass's row`. The same documents and preconditions with the scenario's
   `planted: "frame_cost_ranks_by_estimate"`. It first shows that the estimate disagrees with the measurement: the
   check's `over_budget` names its top contributors, and its first isn't the planted pass (the estimate puts
   `scene3d.output` at 752 µs over the puffs at 26 µs). Then the same judge must fail on the ranking, with a failure
   that names the planted pass's row.

`frame_cost_ranks_by_estimate` is this job's own name for the planted read, and the implementation provides it.

## What the design left unclear

- `saves_ms` against "Before it shows". The issue says `saves_ms` is "what the frame would cost without it by the
  cost model's coefficients". By the base's coefficients the puffs' pass is 26 µs at 1080p whatever its overdraw:
  The cost model's text multiplies per-pixel terms by the overdraw, but `effects.particles` has no `ns_per_px` and the
  estimate reads no overdraw. If the read prices the pass near its measured time and the check prices it the same
  way, the frame is over its class by estimate too and is refused before it shows, unless the rest of the scene is
  priced under its measurement. The design doesn't say whether `saves_ms` uses coefficients the check doesn't. These
  tests judge only the criterion's numbers.
- The shape of `frame: {cpu_ms, gpu_ms} (p50 and p95)`. The helper reads `frame.gpu_ms.p50` or, failing that,
  `frame.p50.gpu_ms`.
- `of`. The issue writes `{t: "0s"}`, while the hub's tool schema at the base describes a string. These tests use
  the issue's form, `{t: "1s"}`.
- Which percentile is "the frame's time". The drop uses p50. Over or within the class uses p95, the frame budget
  check's rule.
- How INCONCLUSIVE is written in the reply. Any occurrence of the word fails the test.
- Whether `over_budget`'s `ids` are in cost order. The design says the check "names the top three contributors". The
  fourth draft's reading listed `scene3d.output, scene3d.geometry, effects.particles`, the estimate's order, so the
  twin takes the first as the estimate's costliest.
