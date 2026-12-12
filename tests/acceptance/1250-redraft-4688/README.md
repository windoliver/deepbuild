# #1250's budgets criterion, redrafted blind for #4609: judged on each run's idle cores

Criterion `#1250.7b1c7063`: "Budgets, on the reference Mac in the local preflight: a 10 s clip of the fixture is
written within 3 s of the key while the play continues at its frame budget, and keeping the track for a 60-minute play
costs under 8 MiB."

## What was read

The brief; issue #1250's body; issue #4609's body; the criterion; `AGENTS.md`; `GLOSSARY.md`;
`docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion, Criteria
to tests); `docs/parallel-proof.md` 12a; `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`,
`fingerprint`, `references`, imported, never copied); `scripts/loads-lint.mjs`; `scripts/proof-binaries.mjs` (how a
lane finds and builds a test's own `cargo build`); `tests/acceptance/1832/README.md` (the line form); in
`crates/deep-show/src`: `main.rs` (the `run` surface, the scenario's `clock`, `state` and calls), `clip.rs` (Save clip,
its card, `track`'s `kept_bytes`), `track_call.rs`, `canvas_side.rs`, `evidence.rs`, `scene3d/look.rs`; the gallery's
paddle game (`crates/deep-show/gallery/marks2d_01_paddle.{json,wat,wasm}`); `crates/deep-canvas-marks/looks/clean.json`;
`crates/deep-canvas-input/src/track.rs` (`kept_bytes`); `docs/canvas-primitives.md` (Look `look@1`: indexed basis);
and, for conventions only, `benchmarks/canvas.mjs`, `benchmarks/atlas-cells.mjs` and the suites
`1015-redraft-4644a`, `238-redraft-4663-a`, `4291-redraft-4609`, `534`, `157`, `1619`, `3604`, `3551`, `4609`. Nothing
of those suites is imported.

## Run

`npx vitest run tests/acceptance/1250-redraft-4688` (alone: `lane.json`). `beforeAll` runs
`cargo build --locked --release -p deep-show --bin deep-show`, which a lane builds before the file runs, so in a lane
it only finds the binary fresh. The tests drive `target/release/deep-show run` (or `$CARGO_TARGET_DIR/release`), one
process per test, one JSON scenario line at a time.

## The fixture

The gallery's paddle game, its own WebAssembly program read from `crates/deep-show/gallery/marks2d_01_paddle.wasm` and
kept in the evidence store, as a `logic@1` item at 60 steps a second (`step_rate: 60`) reading the `steer` slider, its
paddle and star driven from the item's writes, in a 256 x 192 document at 60 frames a second, under a look on an
indexed basis: the clean look's roles (`crates/deep-canvas-marks/looks/clean.json`) with
`basis: {indexed: {size: [256, 192], scale: 1, palette: [ground, ink, muted, accent], tables: {}, protected: [],
snap: integer}}` and no finish, kept in the evidence store and named by the document's `look.asset`.

The scripted play: one `steer` entry of yours at every step, its value `160 + round(120 sin(2 pi k / 240))`, a sweep
of the paddle every 4 s. It is loaded whole with the `track` call's `load`, the way a recorded play reaches the hub.

## Expected values

| Clause | Measured | Limit | Judge |
|---|---|---|---|
| a 10 s clip of the fixture is written within 3 s of the key | ms from the key to the written card | 3,000 ms | `judgeLimit`, five runs after one warm-up |
| keeping the track for a 60-minute play costs under 8 MiB | bytes the app keeps for 216,000 entries | 8 MiB, 8,388,608 bytes | `judgeLimit`, five runs after one warm-up |

Each run of the clip budget also proves the clip was the criterion's: the card reads `written`, format `gif`, range
`[30 s, 40 s]` in flicks, its file is in the piece's exports folder under the document's ID, and the file is a GIF89a of
512 x 384 holding 300 images (10 s at 30 a second, the play's 60 halved). Each run of the track budget proves the
reply holds all 216,000 entries and that the app gives its count as a positive whole number.

## How each run is timed and judged

- **The clip: the key alone, by difference.** `deep-show run` answers a whole scenario per line, so the key can't be
  timed from inside it. Each run sends two lines to one warm process, the same scenario twice: present the fixture,
  load 40 s of the scripted play, then at 40 s either read the panel's cards (`clips`, which saves nothing) or press
  Cmd+Shift+C (`input` with the key). The run is the second line's time less the first's, floored at 0. So it holds
  everything the key costs here, the live play stepped up to the key (the headless hub steps it only when asked),
  the replica from its checkpoint, the GPU opened and the 300 index frames drawn, and the GIF written. That is more than
  the app pays at the key, never less.
- **Over 100 ms.** One idle reading spans both lines of a run: two presentations, two track loads and a 300-frame
  clip, which is well over 100 ms. The track budget's run is one line that presents the fixture and loads 216,000
  entries, also well over 100 ms. A run under 100 ms would read null and the run INCONCLUSIVE, which skips.
- **The load is pinned.** `helpers.ts` sets `os.loadavg` to answer `2 x cores + 1` and calls
  `module.syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported, in the vitest worker that calls
  `judgeLimit`; `os.cpus()` stays real, so `idleMark`/`idleSince` read the real cores. Every run's `loads` are that
  pinned reading. A judge that decides by the load reads every budget INCONCLUSIVE; the judge as #4609 has it doesn't.
- **Verdicts.** FAIL fails. PASS passes. INCONCLUSIVE fails when the machine is a fit reference Mac by the judge's own
  fingerprint checks (a call with the same fingerprint, zero loads and every core idle reads PASS) and every run left a
  core or more idle; otherwise it skips with a message that starts `INCONCLUSIVE`. A machine that isn't fit when a test
  starts skips before any work, `INCONCLUSIVE` too.
- **The judge's own reading first.** Each test begins with one `judgeLimit` call that gives a fit reference Mac's
  fingerprint (`references[0]` with mains power, Low Power Mode off, nominal heat), five runs of 0 against a limit of 1,
  two cores idle in each, and the pinned load; it must read PASS. This is what lets the wrong program below fail on any
  machine, not only on a reference Mac, and it names the pinned load and the cores when it fails.

Every `judgeLimit` call here gives `loads` and `idle`.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: the three lines that read `idle`
become three that read `loads`, calling a run loaded when its one-minute load at its start or end is at or above
`cpus().length`, and ignore `idle`. Its `find` matches once in the file as exported, and the result passes
`node --check`. Under it each test fails at its first assertion, the judge's own reading, which reads INCONCLUSIVE
beside the pinned load instead of PASS; on a fit reference Mac the budget's own verdict would fail too.

## Readings where the issue leaves a choice

- **"The fixture."** The issue names a 256 x 192 indexed fixture game at 60 fps for its first criterion; the
  budget's fixture is read as that one. The game is the gallery paddle, an existing program, on the look above, since
  the issue gives no game. The GIF's scale is Save clip's default, 2.
- **"Within 3 s of the key."** Timed by difference, as above, which over-counts; the card's own `timing.wall` isn't
  used, so the reading isn't the app's word.
- **"A 60-minute play."** One entry at every step for an hour, 216,000 entries: the densest a 60-step piece reads one
  control. The issue gives no rate; this is the most the fixture's play could hold, so a pass covers any sparser play.
- **"Costs under 8 MiB."** Read as the `track` call's `kept_bytes`, the app's count of every byte it holds for the
  track, its entries, values and index. A process's peak memory would also count the 13 MB JSON line that carries
  the track in, so it can't isolate the track. The count is checked to be a positive whole number and the reply to
  hold every entry, but its accuracy is the app's.
- **The document's span** is 60 s for both budgets; the hour's track is loaded on it whole.

## Not tested here

- **"While the play continues at its frame budget."** `deep-show run` and `canvas` play each call on one thread, and
  the headless hub has no play running beside a call, so there is no frame to time while the clip is written. No
  surface in the base plays the piece and writes a clip at once that a test can read. This clause is open.
- The other criteria of #1250 (the clip's frames, palette and delays, the MP4, the short and refused clips, the
  sidebar, the still): their own suite holds them; none is a measurement on the reference Mac.
- The track test loads the hour whole through `track`'s `load`; it does not play an hour live.
