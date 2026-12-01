# Acceptance tests for #1046: a tour, a video or a still in the piece's place fails playtest.not_live

Written first, blind, from issue #1046 ("Playtests: a tour, a video or a still in the piece's place fails
playtest.not_live": its opening sentence, its `Runs on:` line, its one Scope line, its one acceptance criterion and
its Oracle line), its Oracle page, the two closed issues it depends on (#184, #1040), #172 and its epic #219, the seven
design sections it links and those they lean on, and the base commit `91f756592` (origin/main when this job started;
its last merge is #4049), by a job that never saw an implementation: no other worktree, branch, pull request, plan or
session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). The Oracle page lists no upstream test for the criterion, so there is no oracle
folder. Lean: one criterion, four tests, one for each subject that fails and one for the two that pass.

## What was read

- **The issue**, as saved for this job (title, state, labels, body; it has no comments), and its body byte for byte.
  The criterion's ID is `#1046.07e414c3`: `#1046.` and the first 8 hex digits of the SHA-256 of its text, trimmed,
  white space collapsed (`criterionId` in `scripts/proof-change.mjs`). Every test's name starts with it.
- **Its Oracle page**: no upstream test checks the criterion ("our own outcomes"), so nothing is ported.
- **The bodies** of #184 (playtests), #1040 (the fallback page and tour pages), #172 (the web player) and #219.
- **The design**: `docs/technical-design.md`: Checks for work beyond code (the Playtest bullet), Extension API
  (TypeScript, in-process), How we know version 0 works (Criteria to tests, Wrong programs, Dogfooding, Tests written
  first, Repo guards). `docs/canvas-primitives.md`: Check input: playtest, Replica `deep_drive`, Input track, Export:
  web player, Check input: extension reads, Control, Check input, Check input: export kinds, One word per idea.
  `docs/parallel-proof.md` sections 5 and 7. AGENTS.md, CONTRIBUTING.md, GLOSSARY.md and ADR 0001.
- **The base, for surfaces and conventions only**: the suites `184` (README, `helpers.ts`, `programs.ts`, `ac02`,
  `ac07`), `1047` (README, `helpers.ts`, `lane.json`), `1040` (README, `helpers.ts`, `game.test.ts`), `294` (README,
  `helpers.ts`, `lane.json`), `169`, `172`, `501`, `533` and `1042` (`helpers.ts`); `packages/checks/playtest`
  (`index.ts`, `run.ts`, `types.ts`, `codes.ts`, its manifest); `packages/extension-host/src` (`host.ts`:
  `deep.canvas.play`, `runCheck`; `plays.ts`); `packages/conformance/src/slot-types.ts`; `packages/hub/src/core.ts`
  (its `play`); `crates/deep-replica/src/drive/play.rs`; `crates/deep-logic/src` (`play.rs`'s `piece_of`,
  `piece.rs`'s control slots); `crates/deep-show/src/export` (`web.rs`, `run.rs`, `tools.rs`, the `export` call);
  `crates/deep-canvas-export/src/page/list.rs`; `crates/deep-canvas-input/src/track.rs`; `scripts/lanes.mjs`,
  `scripts/lanes-lists.mjs`, `scripts/proof-change.mjs`, `scripts/throttle.mjs` and the lint scripts for comments,
  waits, repo rules and the glossary.

Code was read only to learn the surfaces. Every expected value comes from the issue and the design, or from a
fixture as its test made it.

What the base does, as its code reads and its run showed, which these tests don't credit: the playtest's input has no `subject`, and
`runPlaytest` reads none and hands none on, so a playtest whose subject is a tour page, an MP4 or a still plays the
piece's document and passes; `playtest.not_live` is in the check catalog and the manifest and nothing raises it; a playtest whose subject
is a web player bundle plays the hub's revision of the document, never the document the bundle holds. What it already
does, which the tests rely on: #184's playtest of a piece's document, its host and validator; the replica's play of a
canvas document (`document`), its logic item's program from the hub's assets; `deep-show`'s web export, whose receipt
reads `fallback: tour_only` for a piece past the page's caps and marks the fallback page's index page and manifest;
its film and still exports on an input track, each with a receipt; and #1040's index page, which opens the fallback
page where the browser has no WebGPU.

## Run them

macOS with Google Chrome; Node 24 and the pinned Rust toolchain; `npm ci` and `npm run build --workspaces` once (the
hub's record, evidence and supervisor read their packages' `dist`). One file:

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/1046 not-live.test.ts --testTimeout=600000 --hookTimeout=180000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1046
rm -rf tests/acceptance/1046/node_modules/.vite
```

Every test passes its own timeout (90 minutes), above `--testTimeout`. The file builds what it drives once, through
the base's helpers, honoring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set
and Homebrew's rustup or the pinned toolchain put on PATH when present:

| Build | Command | Used for |
|---|---|---|
| `deep-show` full | `cargo build --locked --bin deep-show --no-default-features --features full` (#169's `useShow`) | the maze's document shown, its web export, its MP4 and its still |
| `deep-drive` debug | `cargo build --locked -p deep-replica --bin deep-drive --features env-plants` (#184's `driveBin`) | the two replicas |
| `deep-logic` | `cargo build --locked --bin deep-logic` (#533's `logicBin`) | the region offsets of the maze and the route bot |
| #533's assembler | `tests/acceptance/533/wat`, into `target/acceptance-533-wat` (#533's `assemble`) | the maze's program and the route bot's |

No planted program is driven, so `DEEP_DRIVE_PLANT` is never set; the `env-plants` build is #184's, reused so one
build serves both suites.

**The folder runs alone**: `lane.json` says so (`shared: the sandbox log stream`, #184's reason: the file opens an
extension host with its supervisor and starts two replicas; it also exports through the GPU and opens headless
Chrome). No file is timed or listed slow.

Gates. Off macOS every test fails `INCONCLUSIVE:` first thing (the replica's binaries exit on any other OS), never a
pass. Cargo that can't run is `BLOCKED:`, and so are a missing Google Chrome, a Chrome that still gives a page an
adapter with WebGPU switched off, a route bot that doesn't press `arrow` to `won`, an export that answers no
receipt or writes no MP4 or not one PNG, and a bundle whose index page names no document. A build that fails, a
replica that doesn't say ready and an extension that doesn't load fail naming it. The criterion reads no time and
nothing here depends on the machine's load. Folders are temporary and deleted; the replicas, the server and Chrome
are the base helpers' children, stopped by PID.

Time, at the base on a machine shared with other sessions' builds: the file ran 59 s with its binaries built. The
first test took 50 s: it assembles the two programs, starts two replicas, opens the hub, plays the route bot's run,
makes the three exports in one `deep-show run`, opens Chrome and plays 3 runs and 3 replays of 7,200 steps; each
later test took under a second beside that. A cold build of `deep-show` took 12 m 42 s and of `deep-drive` 5 m more.

## At the base

**Each of the four tests fails at the base at its own assertion about the new behavior, after its fixture held**
(`BASE-FAILURE.txt` holds the run's words). The hub opens and the playtest extension installs, passes conformance
and loads; the replicas play #184's maze in this suite's document; the route bot presses `arrow` to `won`;
`deep-show` shows the document and writes the bundle, whose receipt reads `tour_only`, the MP4 and the one PNG; and
Chrome with WebGPU switched off opens the fallback page the receipt marks and never starts the player. Then:

- with the tour page, the MP4 or the still as its subject, the playtest answers `passed` with `testsRun` 3 and no
  failure, having played 3 runs and 3 replays of 7,200 steps each: the base reads no `subject`;
- with the bundle as its subject it answers `passed` with `testsRun` 3, as with the document, and no play or replay
  reached the hub's replica with the subject: the base hands none on, so it played the hub's revision.

The three runs record one track, the route bot's ten presses, so `notPlayedFromSubject` names every replay of that
track under each run: a run's replays are the plays of its recorded track without a bot, whichever run asked.

An earlier run that day stopped before any fixture: #533's assembler didn't build, since
`tests/acceptance/533/wat/Cargo.lock` listed 10 unused patches where `.cargo/config.toml` holds 16 since
`081821cbd`. The caller regenerated that lock file with cargo and lands it as its own commit ahead of this suite;
the suite needs it, as #184's does.

## The surface

The issue names the subject, `playtest.not_live`, `tour_only`, the video, the still, the document and the web player
bundle. It gives no spelling for how a check's input names its subject, how a play is told of it, or what the failure
reads. **Every name below marked "mine" is this job's choice**, the least the criterion needs, each reusing a field
the base already has; the implementer builds exactly these, or a dispute goes to a blind redraft. Everything else is
the base's, as #184's README, "The surface", gives it.

### The playtest's input

- **`subject`** (mine; optional), in the playtest's input, the check's `play`, beside `piece`:
  `{"piece": "01JD1046P00000000000000001@1", "subject": {"export": {…receipt…}, "page": "c87f….html"}, "bots":
  [{"logic": {…}}], "runs": 3, "seed": 184, "span": 120, "stuck": {"measure": "maze.cell", "by": 1, "within": 10},
  "goals": [{"name": "won", "when": "maze.won"}], "frames": {"every": 0}}`, #184's input and one field more.
- **No `subject`**: the subject is the piece's document, `piece`, as at the base.
- **`subject.export`** (mine): an export of the piece, given by its receipt, whole, as `deep-show`'s `export` call
  answered it (`reply.receipt`). The tests give three: the maze's web export's (it reads `target: "web"` and
  `fallback: "tour_only"` at the base), the MP4's (`target: "video"`) and the still's (`target: "png"`, one frame).
  What a playtest must answer rests, in these tests, on no field of a receipt but the web receipt's `fallback`,
  which the criterion names; the Chrome leg reads the web receipt as #1040's suite does (its files, their marks and
  the player's hash).
- **`subject.page`** (mine; optional, with a web export's receipt): the page of the bundle a browser opened, as its
  bundle path, when it isn't the player's. The tests give the path Chrome showed when it opened the bundle with
  WebGPU switched off, which is the file the receipt marks `fallback: "index"` (#1040's mark). With no `page`, the
  subject is the web player bundle.
- `piece` stays the piece whose export it is, `<doc>@<rev>`, so the grant and the host's rules read it as at the base.

### The result

- **A subject that is no live play** (mine, but for the code): `outcome: "failed"`, `testsRun: 0`, and a failure whose
  `message` starts with `playtest.not_live`, as #184's failures start with their codes, and holds, as a whole word,
  `tour_only`, `video` or `still`: the one the subject is, and neither of the other two. Example:
  `playtest.not_live: the subject is a tour_only fallback, the page its export opens without WebGPU, not the piece
  played live`. The failure's `test` isn't read.
- **Before any run**: no play the hub's replica was handed for that check ran a step.
- **The document or the bundle**: `outcome: "passed"`, `testsRun: 3`, as #184's.

### `deep.canvas.play` and the hub's replica

- **`run.subject`** (mine: the input's own field, on the run): for a bundle, the playtest gives the subject to each
  run's play and to each run's replay. The host hands it to the hub's replica with the run's other fields, as it does
  at the base for any field it doesn't know. The tests read it on the play call as the hub's replica got it:
  `call.subject` equals the input's `subject`, keys in any order.
- **The hub plays the document the bundle holds.** The hub in these tests is test code, as #184's is: two
  `deep-drive` processes behind a map. Handed a play with no `subject`, it plays the document it keeps as
  `<doc>@1`; handed one whose `subject.export` is the receipt of a bundle it keeps, it plays the document read from
  that bundle's own bytes (the file the index page names as its document, inflated and held to its hash); handed any
  other subject it refuses. It never hands `subject` on to `deep-drive`.

## The maze (`maze.ts`)

**The maze** is #184's: its 6 × 6 grid, its five walls, the token at (0, 0), `won` from the step it stands on (5, 5),
one cell an `arrow` press (1 north, 2 east, 3 south, 4 west), the arrays `cell`, `won` and `presses`, its program
assembled by #184's `mazeProgram('clean')`, one logic item `maze` stepping at 60 Hz. Here it is a canvas document, so
that `deep-show` can export it: 320 × 180, 2 s at 30 fps, a ground, an ink band, a token two drivers move by
`maze.cell`, and the control `arrow`, a press whose four arrow keys carry the values 1 to 4. Each press is counted in
`presses`, so every press is a new state and the piece is past the page's caps: its web export's receipt reads
`tour_only`. Its tour presses east three times, the route's first three presses.

**The logic bot** is #184's route bot (`routeBotProgram`): every 4th step until `won`, the press its table gives for
`maze.cell`; ten presses along E E E N N N N E E N.

**The exports**, made in one `deep-show run` after the document is shown: the web export, with no track; the MP4,
`video: {codec: "h264"}`, on the recorded track of one route-bot run; and the still, `video: {codec: "png_seq"}` with
`range: {still: {t: "59f"}}`, the film's last frame, on the same track.

## Criteria to tests

| ID | Criterion (clause) | Test, and the wrong program it fails on |
|---|---|---|
| `#1046.07e414c3` | the maze's web export opened with WebGPU off, whose receipt reads tour_only, fails with playtest.not_live before any run, naming tour_only | `not-live.test.ts`, first test. The web export's receipt reads `tour_only`. Chrome, WebGPU switched off, opens the bundle: it shows the fallback page the receipt marks and never starts the player. The playtest whose subject is that receipt and that page fails, counts no run, has a failure that starts with `playtest.not_live` and names `tour_only` and neither `video` nor `still`, and no play ran a step. **Fails on the base**, which plays the document and passes |
| `#1046.07e414c3` | an MP4 of a logic-bot run fails with playtest.not_live before any run, naming the video | second test. The route bot's run in a replica presses its route to `won`; `deep-show` exports the maze on that track to an MP4. The playtest whose subject is its receipt fails as above, naming `video` and neither of the others. **Fails on the base**, which plays the document and passes |
| `#1046.07e414c3` | a still of its last frame fails with playtest.not_live before any run, naming the still | third test. One PNG, the film's last frame on the same track. The playtest whose subject is its receipt fails as above, naming `still` and neither of the others. **Fails on the base**, which plays the document and passes |
| `#1046.07e414c3` | the maze's document and its web player bundle pass | fourth test. The playtest of the document passes with 3 runs. The playtest whose subject is the web export's receipt, with no page, passes with 3 runs; each run's play ran steps, its recorded track was played again without its bot, and every one of those plays was handed the subject, so the hub played the document the bundle holds. **Fails on the base**, which hands no subject on: each run and replay is named. A program that fails every export fails here too |

## Readings where the issue and design leave a choice

- **"In the piece's place"** is read as a field beside `piece`, not in it: the piece stays the document whose export
  the subject is, which the grant names (the design: `deep.canvas.play` never reads past the grant), and a playtest
  with no subject reads as it did.
- **An export is given by its receipt.** The Scope line's subject is "the piece's document, or an export of it", the
  design says "the receipt's `tour_only` marks the first", and the glossary's receipt is DeepBuild's account of an
  export. So the check can judge a subject from the receipt alone, before any run, with no file read.
- **"The maze's web export opened with WebGPU off" and "its web player bundle" are one export.** What tells them
  apart is the page a browser opened: without WebGPU the index page opens the fallback page, which this receipt marks
  tour-only, and #1040's criterion 4 says the check "runs on this page". The test takes the page from Chrome's own
  address after opening the bundle with WebGPU switched off, and holds it to the receipt's mark.
- **"An MP4 of a logic-bot run"** is the app's own film export of the maze on that run's recorded track, so it is an
  export of the piece with a receipt. The app's exports take entries written by `you`, `tour`, `agent` or `peer`, so
  the bot's ten entries are given with the writer `you`, their times, controls and values kept.
- **"A still of its last frame"** is the app's still export of the same film's last frame, frame 59 of 60.
- **"Naming tour_only, the video and the still"**: the failure holds the word for its own subject and neither of the
  other two. A failure that lists all three, as the catalog's meaning does, doesn't say which.
- **"Fail"** is the run outcome `failed`, as #184's failing playtests answer, with no run counted.
- **"Before any run"** is read on the hub's replica: no play handed to it for the check ran a step. A play of no
  step, such as #184's first play of each bot, is no run (as #1047's suite reads it).
- **"Pass"** with 3 runs of the route bot, not 20 of two bots: the criterion names no count (as #184's suite plays
  fewer where a criterion names none).
- **"Plays from the document the bundle holds"** (Scope) is read where the play is made: each run and replay reaches
  the hub's replica with the subject, and the hub plays the bundle's own document.
- **The document's control is a press.** #184's piece declares `arrow` a slider. A page lists toggles, choices,
  stages and presses, so a slider's maze would export as one state and its receipt would read `page`. A press with
  four keys is "an arrow press", fills the same slot in the logic item's read region, and makes the receipt read
  `tour_only`, as the criterion says it does.

## Not covered (no criterion says so)

A full playable page as the subject; a game project's build; an export whose receipt is damaged, of another piece or
of another revision; a page the receipt doesn't list; a PNG sequence of many frames, a ProRes or HEVC film, a PDF, a
deck, a Lottie or a glTF export; a video or a still not made by the app; the bundle opened with WebGPU on; which
replica call or hub code reads a bundle; the failure's `test`; evidence beyond what the base's validator asks; the
check catalog's text and the planted twin of the extension's own kit; `from`, a play interface, a soak or a policy
with an export as the subject.

## What the implementer adds outside this folder

Nothing for the suite to run: no line in `scripts/lanes-lists.mjs` (the folder's `lane.json` puts it in `alone`), no
dependency, no fixture, no build feature and no planted name. The work itself is theirs: `subject` in the playtest's
input and on its runs and replays, the judgement before any run, the hub's play of a bundle's document, and the
docs. One thing the hub checks at install: `packages/checks/playtest/deepbuild.json`'s `digest` must be its files'
once they change, or the extension isn't installed and every test here fails in `openHub`.

## The judges (`judges.ts`)

Each clause is decided by a function from plain data to a list of what is wrong: `notLiveGaps` (the outcome, the
count, the code, the one word and the plays that ran steps), `passGaps`, `runsHanded` and `notPlayedFromSubject`.
They import nothing, so before anything was built each was run as a plain node script against planted inputs: a
good input passes, and each wrong one fails naming what the criterion names (a passed result, a refusal that doesn't
start with the code, the catalog's sentence that lists all three, a run or a replay handed no subject).

## Imports from other suites

- `../184/helpers.ts`: the replica process and its pool, the hub's assets, the playtest's input and its run
  (`playInput`, `runPlaytest`), `driveBin`, `macOnly`, `blocked`, `tempDir`, `runSeed` and plain tools.
  `../184/programs.ts`: the maze's program, its arrays, the route and the route bot.
- `../169/helpers.ts`: `deep-show` built once (`useShow`), `deep-show run`, the scenario, `deep show`, the evidence
  store. `../172/helpers.ts`: the web export's call. `../501/helpers.ts`: a PNG sequence's files.
- `../1040/helpers.ts`: the web receipt, the fallback page the receipt marks, the server, headless Chrome with WebGPU
  switched off and the rule that the index page opened the fallback page and never started the player.
  `../1042/helpers.ts`: the index page's manifest and a bundle file's bytes by hash.
- `packages/extension-host`, `record`, `asks` and `supervisor`, by their `src/index.ts`, as #184's and #1047's
  helpers import them to open a hub. This suite opens its own, as #1047's does: the playtest loaded under a grant of
  the maze's document, its replica this suite's.

## Files

`README.md`, `lane.json`, `tsconfig.json`, `helpers.ts` (the hub and its replica, the route bot's run, the exports,
the page Chrome opened, a playtest's run), `maze.ts` (the maze's document), `judges.ts`, `not-live.test.ts` (the
criterion's four tests), and `BASE-FAILURE.txt`, what was run at the base.
