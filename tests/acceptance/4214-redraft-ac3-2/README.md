# Blind redraft of #4214 AC3: a line plays at most the documents plus one, and the core's footprint holds

Written blind: this job saw only issue #4214's body (and the bodies of #4212, #3262, #3828 and #1416 for context), the
design sections `node scripts/design-section.mjs --issue 4214` prints (The canvas core, Bound value, Admission and
latch), the base commit `c228d141b` (origin/main, "Merge pull request #4886"), the issue's own harness
(`reports/tla-canvas-performance-2026-12-01/harness/`, untracked in the main checkout: `lib.mjs`, `e2-kept-calls.mjs`,
`e3-triggers.mjs`) and, for its surfaces, `crates/deep-show/src/canvas_side.rs` and `packages/hub/src/canvas.ts`. It
never saw an implementation of #4214, nor any other draft of this criterion.

Criterion: AC3 `#4214.b9df09dd` (`scripts/proof-change.mjs`'s ID of the issue's third box), "After 3,200 shows of
four six-item documents, no line plays more calls than the core holds documents plus one, and the core's footprint is
within 16 MiB (drafted) of its footprint after 50. On main a line plays 3,201 and the core grows by about 147 MB."

## The run

`shows.mjs` `showThreeThousandTwoHundred` starts one `deep-show canvas` (the hub's canvas core) and sends it one JSON
line at a time, as `packages/hub/src/canvas.ts` sends them and as the issue's harness (`lib.mjs`, `e2-kept-calls.mjs`)
does, the shapes copied from it:

1. The world: four live sessions, four documents on the one panel `main`.
2. 3,200 `deep_show` calls, a whole revision each of a six-item board (four rects and two labels, the harness's
   `figure`), cycling over the four documents, each a new width of one bar, each with `include: ['issues', 'pixels']`.
   Every show must be `presented`, else the run is BLOCKED.
3. After show 50 and after show 3,200, the same steps, the e2 harness's: a `revisions` read; an idle session starts (a
   world line); a read; the idle session ends (a world line); the first read after it, which on the base plays every
   kept call again; a read again. Then the footprint is read.

Each answer line is kept with what it was and its `played`.

## The surfaces read

**`played`**, the count surface this suite defines for the issue, read exactly so: every answer line of
`deep-show canvas`, a world line's included, carries `played`, an array with one entry per call the side played to
give that answer, in the order played, each entry the `doc` that call names as a string, or `null` for a call that
names none. A call line's own call is one of its entries. A world line that plays nothing carries `[]`. A document
re-evaluated or checked again in place of playing its calls counts as one entry. Document IDs compare without regard
to case.

**The core's footprint** is macOS's physical footprint of the `deep-show canvas` process, read with
`footprint -f bytes --noCategories -p <pid>`, once after the steps at show 50 and once after them at show 3,200, at
the same point of the same steps. The test judges `phys_footprint_peak`: the most footprint the process has held at
any moment of its life up to the reading. So "its footprint after 3,200 within 16 MiB of its footprint after 50"
reads: at no moment of the 3,150 shows after the 50th, and of the steps after them, did the core hold more than
16 MiB over the most it held by the 50th.

Why this reading:

- Footprint, not resident memory. Footprint is the memory the kernel charges the process (its dirty pages, plus the
  pages it has compressed or swapped out, counted at their full size), so memory pressure, which compresses or swaps a
  process's pages, does not lower it. Resident memory (`ps -o rss`), which the issue's table reads, drops when pages
  are compressed, so under pressure it could flatter a growing core. It also counts the 400 MB debug binary's code
  pages that have been read in, and pages the allocator has freed but the kernel hasn't taken back yet.
- The peak, not the footprint at the reading. A core that holds 3,200 calls' worth of memory for the length of one
  answer and frees it after holds it all the same while every other session's call waits. At the base the footprint
  at the reading grew by 20.8 MiB (56.8 MiB after 50, 77.6 MiB after 3,200; `phys_footprint`), while the peak grew
  by 123.1 MiB (61.2 to 184.3 MiB) through the read that played 3,201 calls (BASE-FAILURE.txt). The issue's "about
  147 MB" is resident memory, which keeps that read's freed pages: of the two footprint readings, the peak is the one
  whose base value is the issue's.

Beside each reading the run records, not judges: `phys_footprint` at the reading, resident bytes from `ps`, the 1, 5
and 15 minute load averages, the kernel's memory pressure level (`sysctl kern.memorystatus_vm_pressure_level`: 1
normal, 2 warn, 4 critical) and the free share (`kern.memorystatus_level`).

## What each test asserts

| Test | Asserts | Fails on |
|---|---|---|
| `no line of deep-show canvas plays more calls than the core holds documents plus one` | every answer line (2 + 3,200 + 12 lines) carries `played` as an array of strings or `null`; each call line lists its own document; no line's `played` holds more than 4 + 1 = 5 entries. The failure names the first line over and the line that played the most | the base (no `played` at all); a side that plays its kept calls again (3,201 at the first read after the idle session's end) |
| `the footprint of deep-show canvas is within 16 MiB of its footprint after 50` | the peak footprint read after 3,200 minus the peak footprint read after 50 is at most 16 MiB (16,777,216 B) | the base (its peak grows by over 100 MiB in the read that plays 3,201 calls); the twin `keeps-every-call-it-takes` |

Both tests read one run, started by the first and shared by the second.

At the base (BASE-FAILURE.txt, about 2 minutes of run at a load of 13 to 15, pressure level 2): the count test fails
at line 1, which carries no `played`; the footprint test fails with a peak growth of 123.1 MiB. The base's count, read
through the scratch count surface of the twin's build, is 51 at the first read after the idle session's end at show 50
and 3,201 at show 3,200, the issue's value.

## FAIL, PASS and INCONCLUSIVE

- A count over the bound, a line with no `played`, or a growth past 16 MiB is node:assert's `AssertionError`: FAIL.
  A growth past 16 MiB fails whatever the load or pressure: neither adds pages to the process's footprint.
- A growth within 16 MiB reads PASS, unless either reading was taken while the kernel's pressure level was critical (4)
  or could not be read: then the test throws `INCONCLUSIVE`, never a pass. Load is recorded, not judged: it changes
  how long the run takes, not what the core keeps.
- No footprint (the `footprint` tool missing, failing, or printing no `phys_footprint_peak` line) is `INCONCLUSIVE`.
- A run that passes 45 minutes, or an answer that takes over 10 minutes, is `INCONCLUSIVE`, naming the line.
- A show not presented, an answer not `ok`, or a core that ends is `BLOCKED`.

## The planted twin

`twins/keeps-every-call-it-takes/lines.json` (`twins.json` names it under `#4214.b9df09dd`): over the change's
`crates/deep-show/src/canvas_side.rs`, the line where a line of input is read as its JSON object keeps that object and
its text for the life of the process. It is a core that keeps what each call brought, whatever else it bounds, so
what it keeps grows with the calls it has taken, not the documents it holds. Its `find` line is the base's
`fn object`, which this job expects the change to keep; if the change rewrote that line, the twin reads BLOCKED and
needs a blind redraft.

Run here: with no implementation to lay it over, it was laid over the base with a scratch count surface (not
committed; BASE-FAILURE.txt says what it is). Its footprint at the reading grew by 107.4 MiB against the base's 20.8
MiB, so what it keeps is about 87 MiB over 3,213 lines, five times the 16 MiB allowed, and its peak grew by 192.2 MiB.
It fails the footprint test at its assertion. On a change that keeps the core's footprint flat it would still add
those 87 MiB. It also fails the count test there, but by the base's own replays (3,201), not by anything it plants.

## Files

| File | What it is |
|---|---|
| `ac3-shows.test.mjs` | the two tests |
| `shows.mjs` | the run: the core, the lines, the footprint and machine readings |
| `twins.json`, `twins/keeps-every-call-it-takes/lines.json` | the planted twin |
| `lane.json` | the folder runs alone |
| `BASE-FAILURE.txt` | the run at the base, and the twin's run |

## How to run

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/4214-redraft-ac3-2/ac3-shows.test.mjs
```

Node 24 on macOS (`footprint` and `sysctl` are macOS's). The binary is `$DEEP_BIN_DIR/deep-show` when `DEEP_BIN_DIR` is
set, else this checkout's `target/debug/deep-show`; there is no build inside the test. To run the twin, build
`deep-show` with its `lines.json` laid over `crates/deep-show/src/canvas_side.rs` and give its folder as
`DEEP_BIN_DIR`. The evidence folder is a temporary `dh4214r3-*`, removed after; the core is stopped by its PID.
Nothing uses the network.
