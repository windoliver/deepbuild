# Acceptance tests for #3828: render-backs and patches on different documents run side by side in the canvas core

Written first, blind, from issue #3828 as it reads on December 9, 2026 (its opening paragraphs, Scope, Design line,
six acceptance criteria, Proof, Depends on; no comments), the design sections it links and the owner's surface brief
for this job, at base commit `f982cff48a` (`origin/main`, whose last merge is #5180), by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). Lean: one or two tests a criterion, the smallest real surface first:
`deep-show canvas` driven directly for criteria 3 to 5, #3222's harness for criterion 2, the kept outputs and the
issue's comments for criterion 1.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-table.test.mjs` | `#3828.19eb72b8` | reads `docs/evidence/3828/sessions-{1,4,16}.json` and their probe logs, works out each kind's wait and service at p50 and p95, and finds them, with the machine and load, in a comment on #3828 (`gh api`) |
| `ac2-slow-render-back.test.mjs` | `#3828.868d4794` | #3222's harness, `--sessions 15 --patches`, then the same with `--slow`, in this checkout; the 15 patches' p95 from arrival to answer, judged on a reference Mac at rest, else INCONCLUSIVE. A timed file |
| `ac3-one-document.test.mjs` | `#3828.8efd78d9`, `#3828.67966057` | one core sent 16 writers' 48 interleaved patches to one document at once, and a `revisions` read; a fresh core fed the same lines one at a time; each patch's revision number and revision hash |
| `ac4-sessions-1.test.mjs`, `ac4-sessions-4.test.mjs`, `ac4-sessions-16.test.mjs` (body in `ac4.mjs`) | `#3828.60193840` | one core sent #3222's script for 1, 4 or 16 sessions, the sessions side by side; a fresh core fed the same lines one at a time; every reply's issues, revision hash and snapshot hashes, and each 2D document's revision rows |
| `ac5-alone.test.mjs` | `#3828.5c236b6c`, `#3828.67966057` | (1) six sessions' documents shown, then a burst of 12 render-backs, patches, revisions and checks written at once; (2) #3222's script for 16 sessions side by side. Every call answer's `ran`, and no revision or check overlapping another call |
| `core.mjs` | | starts `deep-show canvas` from `target/debug`, writes lines with an `id`, pairs answers by it, feeds lines one at a time to a fresh core |
| `script.mjs` | | #3222's documents, world and per-session script as the hub's lines, from `docs/spikes/3222/harness.mjs` and the hub's world shape |
| `judge.mjs` | | the comparisons: the compared values of a reply, each patch's revision row, overlaps in `ran`, nearest-rank percentiles |
| `harness.mjs` | | runs `docs/spikes/3222/harness.mjs --gate` in this checkout and stops it and its hub by PID |
| `twins.json` | `#3828.67966057` | criterion 6's two planted cores |
| `lane.json` | | the folder runs alone; ac2 is timed; ac2, ac4-sessions-16 and ac5 are slow |
| `BASE-FAILURE.txt` | | each file run once at the base |

## Criteria to tests

IDs are `criterionId` of `scripts/proof-change.mjs`, from the issue's body. Each test's name starts with them.

| Criterion | Test | What it holds |
|---|---|---|
| 1 `#3828.19eb72b8` | `ac1-table` | `docs/evidence/3828/sessions-<n>.json` and `sessions-<n>.probe.jsonl` for n = 1, 4, 16; each output holds #3222's `n × (2 + 6 × max(2, ⌈20/n⌉))` rows (122, 128, 224), every one of the five kinds, a probe `line` mark for every row's start and reply, the machine (`model`, `cpus`), the load at start and end, and a `machine.commit` on `origin/main`. Some comment on #3828 holds, for each n and each kind, a table row naming n and the kind whose first four durations are wait p50, wait p95, service p50 and service p95 (wait = `startedMs − arrivedMs`, service = `repliedMs − startedMs`, nearest rank, as #3222's README defines them), in `ms` or `s` to the precision written; the same comment names the output's `machine.model` and its one-minute load at start and end as the harness recorded them |
| 2 `#3828.868d4794` | `ac2-slow-render-back` | The 15 patches' p95 of `repliedMs − arrivedMs` with the planted slow render-back in flight is at most twice the same p95 with no slow call. The slow call must still be unanswered when the first patch arrives, else INCONCLUSIVE. Off a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1 by `machine.model`), or with either run's one-minute load at start or end at or above its cores, INCONCLUSIVE with the reading, never PASS |
| 3 `#3828.8efd78d9` | `ac3-one-document` | 16 sessions, one shared document `01JC38D…001` seeded at revision 0 with an empty board; writer i's k-th patch (k = 0..2) creates its own rect `w<i>-<k>` at base 0, sent round by round (all 16 writers' first, then second, then third), all 48 written before any answer is read, then `{"call": "revisions", "doc"}`. Each patch's `reply.rev` and the `hash` of the revision row whose `patches` holds its patch ID equal those a fresh core gives the same lines fed one at a time. BLOCKED if, fed one at a time, a patch gets no revision |
| 4 `#3828.60193840` | `ac4-sessions-<n>` | #3222's script for n sessions as the hub's lines (below), each session sending its next call when its last is answered, all sessions at once with no gaps, then one `revisions` read per 2D document. For every call: `reply.issues`, `presented.hash`, `reply.snapshots[].sha256` and `reply.revisions` equal those of a fresh core fed the same lines one at a time. BLOCKED if the reference holds none of one of them |
| 5 `#3828.5c236b6c` | `ac5-alone` (1), (2) | Every call answer carries `ran: [start, end]`, whole numbers, start ≤ end; no whole revision or check (a call with `document`) has a `ran` that overlaps another call's (`a.start < b.end && b.start < a.end`) |
| 6 `#3828.67966057` | the tests of 3 and 5 | No test of its own (below) |

## Criterion 6: the planted cores

Criterion 6 has no test of its own: it is the tests of criteria 3 and 5 run on the planted cores, so each of those
tests' names starts with its own ID and `#3828.67966057`, and `twins.json` maps `#3828.67966057` to the two twins
(`proof-runs.mjs` reads a test's twins by the tags in its name). The planted programs are the owner's brief's, named
in the world line's `planted` field:

- `two_calls_on_one_document`: `ac3-one-document` writes 48 patches on one document before reading an answer, so the
  second is read while the first is unanswered; the planted core plays it at once on a worker's own hub, built from
  the world line, which holds none of the patches played before it, so its revision number and hash differ from the
  one-at-a-time core's and the test fails at its assertion naming that patch.
- `check_beside_patch`: `ac5-alone` (1) writes `checkOf(2)` and right after it a patch of another session's document
  (`patchOf(3)`), with a 3D render-back drawing ahead of them; the planted core plays the check on a worker beside the
  patch, their `ran` overlap, and the test fails naming the check and the patch. (2) has the same pairs among 16
  sessions' calls.

**Reaching a twin by hand.** A world line can't carry `planted` through the hub, so the suite drives the core
directly, and `DEEP_3828_PLANTED=<name>` puts `"planted": "<name>"` in every world line this suite sends (the
reference core of `ac3` and `ac4` never gets it). It is a name of this suite's, read only by `core.mjs`; it selects
the planted program the core already holds and is no switch of the program's. The twin folders under `twins/` that
`proof-runs.mjs` lays are the implementer's to add: a core whose side runs with that plant whatever the world line
says, so the tagged tests fail on it as above.

**Not run.** No planted core exists at the base, so neither twin was run by this job: at the base a world line naming
either is refused `bad_input`, which `core.mjs` reports as BLOCKED.

## The surface under test

All from the owner's brief; nothing else is asked of the program.

- **`deep-show canvas`**, from `target/debug/deep-show`. In: `{"world": {...}, "id": n}` and `{"call": {...}, "id": n}`,
  one JSON line each. Out: one answer line per line, repeating its `id`, in the order calls finish. A call's answer
  carries `ran: [start, end]` in whole microseconds on the core's own clock. The suite never sends `sync`: it pairs
  every answer by its `id` and waits for each.
- **Where the numbers are**: a patch's `reply.rev`; `{"call": "revisions", "doc"}`'s `reply.revisions` rows (`rev`,
  `hash`, `patches`); a whole revision's `presented.hash`; a render-back's `reply.snapshots[i].sha256`; `reply.issues`.
- **#3222's harness**, `docs/spikes/3222/harness.mjs --sessions <n> [--patches] [--slow] --gate --home <dir> --out
  <file>`, unchanged, and its output's `calls[]` (`kind`, `arrivedMs`, `startedMs`, `repliedMs`, `planted`),
  `machine` (`model`, `cpus`, `commit`) and `load` (`start`, `end`).
- **The kept outputs** for criterion 1: `docs/evidence/3828/sessions-1.json`, `sessions-4.json`, `sessions-16.json`,
  each with its `*.probe.jsonl`, as the harness wrote them, and the table posted as a comment on #3828.

## The fixtures and the lines

- **#3222's script** (`script.mjs`, `ac4`, `ac5` (2)): sessions `uuidOf("session-<i>")` as the harness mints them,
  2D document `docId(2i+1)` and 3D document `docId(2i+2)`; the world as the hub sends it for the harness's world file:
  every session live, each 2D document seeded with an empty board on panel `main`, each 3D document on the panel.
  Each session: a whole 2D revision (bar 240), a whole 3D revision (x 0), then `max(2, ⌈20/n⌉)` rounds of the
  harness's rotation from its own place (patch, check, 2D render-back, 3D revision, 3D render-back, 2D revision),
  values `w = 100 + ((6r + k + i) mod 140)`, 3D `x = (w mod 30)/10 − 1.5`. A patch's `base` and a render-back's `rev`
  are the session's last reply's `rev` on that document, as the harness's sessions take them. Patch IDs are
  `01JC38P` + `1000i + k` (the harness mints random ones). No seeded gaps: a session sends its next call as soon as
  its last is answered, so every session has a call in flight most of the time.
- **The one-at-a-time reference** is the same lines, world included, in the order they were written to the core under
  test, with the same IDs, each written to a fresh core only after the answer to the one before; each core has an
  evidence store of its own under `/tmp/dh3828-*`.
- **`ac5` (1)**: `sessionsWorld(6)`; each session's 2D and 3D revisions one at a time; then, written at once:
  render-back 3D s0, patch s1, check s2, patch s3, render-back 2D s4, revision 3D s5, render-back 3D s1, patch s4,
  revision 2D s0, check s3, patch s5, render-back 3D s2.
- **`ac3`**: above (Criteria to tests).

## How to run

```sh
npm ci --ignore-scripts
npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --bin deep-hook

node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3828/ac1-table.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3828/ac2-slow-render-back.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3828/ac3-one-document.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3828/ac4-sessions-1.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3828/ac4-sessions-4.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3828/ac4-sessions-16.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3828/ac5-alone.test.mjs
```

macOS, Node 24.22, `git`; `ac1` needs `gh` signed in to read the issue's comments (BLOCKED otherwise). One file at a
time. No file builds anything. Every process is stopped by its PID: each core by the file that started it, the
harness by `harness.mjs` (SIGTERM, which stops the hub and sessions it started; SIGKILL after 30 s), and the hub it
named in its ready line. Temporary folders are `/tmp/dh3828-*`, removed after.

## Readings where the issue leaves a choice

- **"Their time"** in criterion 2 is each patch's time from its arrival at the hub to its answer (`repliedMs −
  arrivedMs`, #3222's wait plus service), at p95 by nearest rank over the 15 patches, with and without `--slow`.
- **"Under load"**: a one-minute load at either run's start or end at or above the machine's cores. Power, Low Power
  Mode, thermal state and the design's five runs aren't read: the harness doesn't record them.
- **"On main"** in criterion 1: the output's `machine.commit` is an ancestor of `origin/main` as this checkout's git
  reads it.
- **"The same calls played one at a time"** (3) and **"a core that takes one call at a time"** (4) are the owner's
  brief's: the same lines fed to a fresh `deep-show canvas`, each after the answer to the one before.
- **"Overlap"** (5) is strict: one call ending at the microsecond the next starts doesn't overlap it.

## What was run

- **At the base** (`BASE-FAILURE.txt`), each file under a test grant, on a shared Mac17,10 at a one-minute load of 28
  to 137 on 18 cores: `ac1-table` fails at its own assertion (no kept output); `ac3-one-document` passes in 13 s, as
  the base plays one call at a time; both `ac5-alone` tests fail at their own assertion in 31 s together, the base's
  answers carrying no `ran` (#3222's 16-session script played side by side took 29 s there). The build waited over an hour in all for a build grant, and
  the test grants 15 to 47 minutes each, so with AGENTS.md's hour spent the chain was stopped by its PID before
  `ac4-sessions-1`, `-4`, `-16` and `ac2-slow-render-back`: not run. At the base `ac4` should pass (one call at a
  time) and `ac2` fail, or read INCONCLUSIVE under load.
- **The twins** weren't run: no planted core exists at the base.
- **Not run either**: the suite on any implementation (none existed), `ac1`'s comment matching against a real
  posted table, and the files side by side in one `node --test`.

## What isn't asserted, because no criterion says so

- The hub's `Canvas` on its own (what it sends while what, `sync`, pairing by any pending ID, #3927's admission):
  criteria 1 and 2 read it only through #3222's harness.
- That render-backs and patches do run side by side: criterion 2 reads its effect on time; no test asserts an overlap.
- The design line in `docs/technical-design.md`.
