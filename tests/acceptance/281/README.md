# Acceptance tests for #281: Join details: refusals with a reason, each peer's lag in the app's own overlay, and relay limits on rate and frame size

Written first, blind, from issue #281 (its body, Scope, Fields, nine acceptance criteria, Proof line and Oracle line; no
comments), the design sections it links and those they lean on, and the base commit `58c845f6b` (`origin/main`), by a
job that never saw an implementation. No other worktree, branch, pull request, stash, plan or transcript was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

Lean: one file per criterion, each test's name carrying its criterion's ID, and exactly the planted programs the
criteria name. The Oracle page maps no upstream test to any of the nine criteria (relay@1, its refusals and limits and
the lag overlay are our own), so nothing is ported and there is no Oracle lane: these tests are the local proof for all
nine.

## What was read

- The issue, with the issues it names for what is theirs: #179 (the task it extends), #219 (the epic), #549 (the
  lockstep match, the Join prompt, `match`, `play_match`, `sockets`), #309 (relay@1, the shipped relay, the relay suite)
  and #140 (the network seam). The Oracle page `doneright/oracles/issues/281.md`.
- The design: `docs/canvas-primitives.md` Net: relay protocol `relay@1`, Net: relay and Join; `docs/technical-design.md`
  Relay and Join, Relay protocol, Threats (a shared piece's network), Dogfooding, Tests written first.
  `docs/adr/0001-code-carries-no-comments.md`, `GLOSSARY.md`, `CONTRIBUTING.md`, AGENTS.md.
- The suites this one extends, and imports read-only: `549/` (README, `helpers.ts`: builds, the certificate, `deep-show
  run`, `Script`, the app's prompt, a copy's report, the door, `linkFrom`, `livePair`), `551/` (`fixtures.ts`: the paddle
  piece of 60 Hz, window 8 and delay 2, `rally`; `helpers.ts`: `sameHashes`), `552/` (`messageFailures`,
  `refusedNaming`: #552's criterion 1 is this suite's criterion 3 in form), `280/` (`timingProblem`; its README's
  form), `278/` (its taste test and `TASTE.json`), `309/` (README: `deep-relay`, `deep-relay-suite`, the planted log).
- At the base, only for surfaces: `crates/deep-relay/` (`wire.rs`, `relay.rs`, `suite.rs`, `src/bin/`), `crates/deep-net/`
  (`prompt.rs`, `card.rs`, `message.rs`, `kind.rs`, `play.rs`, `copy.rs`'s `tick`, `closed` and `report`,
  `copy/rollback.rs`'s lead rule), `crates/deep-show/src/net.rs` and `net/live.rs`, `crates/deep-canvas-input/src/text.rs`,
  `crates/deep-logic/src/piece/checks.rs` (a read that names no control), `scripts/lanes.mjs`, `scripts/lanes-lists.mjs`
  (`lane.json`), `scripts/wait-ratchet.mjs`, `scripts/taste.mjs`, `benchmarks/budgets.json`.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and `fixtures.ts`.

## What the base already does, and these tests don't credit

From the base's code, this job's run there (`BASE-FAILURE.txt`) and scratch runs of the base's `deep-relay` and
`deep-show` (not saved as tests):

- **The relay's half is there (#309)**, as the Scope says: `join.open`; the refusals `unknown`, `full` and `started`;
  the hello's `limits`, fixed at 240 and 65,536 with no flag to change them; `closed {reason: left | rate | size}`; a
  frame past 65,536 B and 3 seconds running past 240 frames each close a connection; and the relay suite's `joining`,
  `keeps_nothing` and `closing` checks, which play the refusals, the oversize frame and the flood. A test connection of
  this suite read each of them from the base's relay.
- **Part of the copies' half is there too**, more than the issue's first paragraph says. The Join prompt's `refused`
  already holds `unknown`, `full`, `started` and `{mismatch: {what, …}}`, with the relay's host in its text
  (`deep-net/src/prompt.rs`; a copy that joins through a link is refused from the link's card before it opens
  anything). The hello check refuses a hello with no usable limits ("names no usable limits", which names no need)
  and one whose `frames_per_s` is under the step rate, naming the host, the limit and the step rate. A copy's report
  carries `ended: {player, reason}`. A copy's `tick` sends its oldest messages first and stops a frame at the constant
  65,536 B, whatever the hello said. A logic item whose `reads` holds `match.lag` is refused as a read that "names no
  control or logic item of this piece", naming the item.
- **Not there**: `--frames-per-s` and `--frame-bytes` (not read: the hello names the defaults); the four planted
  relays and the two planted net modules (`no planted relay …`, exit 2; `{"ok": false}`); a copy that keeps to the
  hello's `frame_bytes`, moves an entry to the next step's message or refuses a relay whose frames are too small; the
  match overlay anywhere; `relay.limits` and `relay.closed` on the test relay; a prompt after the match that names the
  player and the reason (its text is "… The match ended: left."); a task of `benchmarks/budgets.json` naming the
  criterion; the pictures. The shipped relay keeps a connection that never joins once its handshake is done, holds a
  seat's outbox without bound, and counts no `signal` against its rate (`relay.rs`, `connection`).
- **Scratch runs of the base's `deep-show`**: every fixture is presented but the one that reads `match.lag`; three
  copies with `latency: [0, 80, 20]` over 900 steps give the harness's two readings of the lags as 76.7 ms and 40.0 ms,
  equal to each other; the chat match passes net.rollback with frames up to 9,447 B; both notes land on step 32 in a
  frame of 6,066 B; eight copies of the paddle piece in process send frames of at most 77 B.

- **One fault of the base no criterion names**, found by this job's first run: a copy that reads the relay's `start`
  and a `closed` in one read (`net/live.rs`, `wait_start`) drops the `closed`, plays on alone and ends as `timeout`.
  Criterion 4's oversize test therefore sends its 70,000 B frame once the other copy plays. A follow-up, not tested.

So the guards, each passing at the base, are: criterion 1's first test, criterion 2's first two, criterion 3's third
and criterion 4's third; criterion 7's second is one on a reference Mac at rest and INCONCLUSIVE elsewhere. Each is
named in the table with the wrong program it fails on. Of 27 tests, 20 fail at the base, 5 pass and 2 read
INCONCLUSIVE; `BASE-FAILURE.txt` is the run.

## Run them

Put Node 24 and the pinned Rust toolchain first on PATH. In a fresh worktree run `npm ci` once. Then run one file at a
time, each under the machine's throttle:

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci                                    # once, in a fresh worktree
for f in ac1-unknown ac2-full-started ac3-overlay ac4-floods ac5-frame-bytes ac6-limits-at-join ac7-budgets ac8-taste ac9-relay-bounds; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 30 -- \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/281 --no-file-parallelism $f.test.ts
done
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/281/tsconfig.json   # type check
rm -rf tests/acceptance/281/node_modules                                              # vitest's cache after a --root run
```

`helpers.ts` (through #549's) puts the pinned toolchain's folder first on PATH when it exists, sets
`CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` for its cargo calls when they are unset, and honors
`CARGO_TARGET_DIR`. Every `it` and every build hook passes #549's `TIMEOUT` (5,400,000 ms).

| File | Builds, in `beforeAll` | Starts |
|---|---|---|
| `ac1-unknown.test.ts` | `deep-show` (`full`), `deep-relay`, `deep-relay-suite` | a certificate; the shipped relay behind a door; four `deep-show run`s; test connections; the planted relay and the relay suite on it |
| `ac2-full-started.test.ts` | the same three | the shipped relay behind a door, twice; seven `deep-show run`s; test connections; the planted relay and the relay suite on it |
| `ac3-overlay.test.ts` | `deep-show` (`full`) | `match` in process six times (three copies, 900 and 300 steps); one `deep show` of two pieces |
| `ac4-floods.test.ts` | the same three | the shipped relay behind a door, three times; live copies (2, 2, then 9 `deep-show run`s, eight at once for 600 steps); the test's planted copies; the relay suite on the shipped relay and on the planted one |
| `ac5-frame-bytes.test.ts` | `deep-show` (`full`) | `match` in process five times (two copies, 300 steps with net.rollback, and 120 steps) |
| `ac6-limits-at-join.test.ts` | the same three | four relays, each behind a door; six `deep-show run`s for the refusals, four for the pair that plays 240 steps |
| `ac7-budgets.test.ts` | the same three | the shipped relay and 21 test joins; `match` in process (eight copies, 600 steps) |
| `ac8-taste.test.ts` | nothing | nothing: it reads the record |
| `ac9-relay-bounds.test.ts` | `deep-relay`, `deep-relay-suite` | four shipped relays; 2,000 test connections that never join; the stalled seat and the signal flood, twice each |

- **Builds.** #549's `useBuilds` (`cargo build --locked --bin deep-show --no-default-features --features full`) and this
  suite's `useRelayBins` (`cargo build --locked --bin deep-relay --bin deep-relay-suite`), each binary copied out of the
  target folder into a temporary one. That is why the files run one at a time.
- **The certificate.** #309's throwaway authority and relay certificate for IP 127.0.0.1, made with the `openssl` CLI
  in a temporary folder and deleted after the file. The app trusts the authority through the scenario's `relay_ca`.
- **Processes and hosts.** Every relay, relay suite and `deep-show` is stopped by its own PID after its test; doors and
  test connections live in the test process and are closed after each test. Everything listens on 127.0.0.1 at a port
  it picks. `https://relay.test/281` is declared only by pieces `match` plays in process, which never join.
- **Waits.** No fixed wait: a test waits for a message, a close or a process's end. The one timer, in `within`, bounds
  such a wait and is marked `// deadline:`. The test's planted copies pace their floods on the clock with
  `setImmediate`, which waits for nothing. (#549's helpers, imported, keep their own.)
- **Imports.** Node built-ins, vitest, and read-only `../549/helpers.ts`, `../549/fixtures.ts` (a type),
  `../551/fixtures.ts`, `../551/helpers.ts`, `../552/helpers.ts`, `../280/helpers.ts`; `scripts/benchmark.mjs`
  (criterion 7's lane check).

**Gates.** None is ever a pass. `BLOCKED:` when cargo or the `openssl` CLI can't run (#549's). `INCONCLUSIVE:` where a
bound the criterion names in seconds was missed by a relay that did close (criterion 4's 4 s; criterion 9's 11 s by at
most a tenth of the connections, its 5 s, and its signal flood's wait) while the 1-minute load is above the core count;
where a `deep-show run` didn't end in its time under such a load (#549's `gaveUp`); for criterion 7's readings off a
reference Mac or at a load at or above the cores; and for criterion 8 without the pictures or the call. A relay that
never closes what it must is a plain failure at any load.

## The lanes line

`tests/acceptance/281/lane.json` (this job wrote it; `scripts/lanes-lists.mjs` is not edited):

```json
{ "alone": true, "why": "binary: …", "timed": ["ac4-floods.test.ts", "ac7-budgets.test.ts", "ac9-relay-bounds.test.ts"], "slow": ["ac1-unknown.test.ts", "ac2-full-started.test.ts", "ac4-floods.test.ts", "ac6-limits-at-join.test.ts"] }
```

`timed`: the three files that bound a wait by a criterion's seconds or read a budget. `slow`: the files whose live
copies take minutes. No file is by hand.

## Criteria to tests

IDs are `#281.` and the first 8 hex digits of the SHA-256 of each criterion's text (`criterionId` in
`scripts/proof-change.mjs`), as given to this job. Each test's name starts `AC<n> #281.<h8>`. "Base": what the test
does at the merge base, by this job's run (`BASE-FAILURE.txt`) or, where a file wasn't run, by its reading of the
base's code; a guard holds a clause the base already satisfies, and the wrong program it fails on is named.

| AC | ID | File (tests) | Surface | What it asserts | Wrong programs it fails on | Base |
|---|---|---|---|---|---|---|
| 1 | `#281.2a2b3977` | `ac1-unknown.test.ts` (2) | `deep-relay`; the door; `docs.<id>.link`, `play_match`, `scope`, `sockets`; `deep-relay --planted`, `deep-relay-suite` | Through the shipped relay, an app copy's Join through a link to a random match ID, and to one a test connection opened and left: `play_match` `refused`, the prompt `refused: "unknown"` with the relay's host in its text, one connection at most; on the door one `join` with `open` false and one answer, `refused: unknown`, nothing else; two more such joins to each ID each refused `unknown`. The planted relay: this suite's judge fails naming the match ID and the joiner that waited alone, its own log shows the joins, and the relay suite fails naming a seated connection's match ID | `opens_for_closed_join`; a copy that joins with `open` true through a link; a prompt that doesn't say `unknown` or the host | test 1 passes, a guard; test 2 fails (the planted name) |
| 2 | `#281.4b0da60f` | `ac2-full-started.test.ts` (3) | the same | Two test connections seated in a two-seat match: an app copy's Join is refused `full` on the prompt; after one seat's frame reached the other, `started`; each with the relay's host, each connection on the door holding the hello, the `join` and its answer alone. A copy of the piece under another title, through the first copy's link: `refused.mismatch.what` `document`, "document" in the text, the prompt's `relay` the host, nothing but a hello and a join on the door. The planted relay: the judge the shipped relay passes fails naming the match and "not refused started"; the relay suite fails naming the match | `full_after_first_frame`; a prompt that says only "refused"; a refused copy that sends more than its join | tests 1 and 2 pass, guards; test 3 fails (the planted name) |
| 3 | `#281.48b09f4f` | `ac3-overlay.test.ts` (4) | `match` with `relay.latency`, `relay.log`, `render_back`; `copies[].overlay`, `renders[].overlay`; `deep show`; scenario `planted` | Three copies, 900 steps, `latency: [0, 80, 20]`: copy 1's `overlay` names players 2 and 3, each lag within 16.67 ms of the relay's delay less how far copy 1's clock runs behind that copy's (from `ran_at`), and of the median arrival of that player's messages after copy 1 ran step k − 2 (from the relay's log); the two readings agree and differ by more than a step between the peers; no record holds a lag. The layer's `sha256` at 10 s, the overlay showing both lags, equals the same step's in a match with no delay. `reads: ["match.lag"]`: refused, every error naming `rules`, one naming the read; the same piece without it presented. The relay's log: no message of the shipped module holds another member; the planted module's fails naming the field `lag` | the merge base (no overlay); an overlay that shows the relay's delay alone, or one number for every peer; an overlay drawn in the piece's layer; `net_sends_lag`; a logic item let read a peer's lag | tests 1, 2 and 4 fail (no `overlay`; the planted name); test 3 passes, a guard |
| 4 | `#281.3f8ad807` | `ac4-floods.test.ts` (4) | `deep-relay`; the door; `play_match`, a copy's `ended`, `scope`; the test's planted copy; `clock.refresh_hz`; `deep-relay-suite`, `deep-relay --planted` | A test connection seated as player 2 of an app copy's match sends 1,000 frames a second: its connection ends within 4 s of its first frame; the app copy ends `left`, `ended: {player: 2, reason: "rate"}`, its prompt `ended` with "player 2" and "rate" in its text, and the door shows `closed {player: 1, reason: "rate"}`. One frame of 70,000 B: closed, never forwarded, the app copy `left` on `{player: 2, reason: "size"}` with "player 2" and "size" in its text. Eight app copies at `refresh_hz` 120 for 600 steps with signaling dropped: each runs 540 steps or more, no `closed` but `left` on the door, 540 frames or more from each. The relay suite: `PASS` on the shipped relay with `closing` `PASS`; on the planted one `FAIL`, `closing` `FAIL`, a failure naming `rate` | a relay that never closes a flood or an oversize frame (`no_limits`); a copy whose notice doesn't say who and why; copies that send past the limits | tests 1 and 2 fail (the notice's text alone); test 3 passes, a guard; test 4 fails (the planted name) |
| 5 | `#281.1573c660` | `ac5-frame-bytes.test.ts` (3) | `match` with `relay.limits`, `relay.log`, `relay.closed`, `check: "net.rollback"`; a copy's `record.track`, `ended`; scenario `planted` | Two copies committing 900 B of text every step: at the default the log holds a frame past 4,096 B; at `frame_bytes` 4,096 no frame passes it, no frame leaves a gap after the steps carried, every step is carried, net.rollback `PASS`, both copies run 300 steps to equal hashes, the default run's too, and `relay.closed` is `[]`. Two 3,000 B entries at step 30: at the default both land on step 32 on each copy's track; at 4,096 `first` on 32 and `second` on 33 on each, no frame past 4,096, none closed. The planted copy: `relay.closed` is one row, player 1, `size`, more than 4,096 B, its steps holding 32; copy 2 `left` on `{player: 1, reason: "size"}` | the merge base (frames held to 65,536 only); a copy that drops its oldest messages, or the entry; `net_sends_entries_together` | all three fail (342 of 607 frames past 4,096 B; `second` on 32; the planted name) |
| 6 | `#281.5aeebe39` | `ac6-limits-at-join.test.ts` (4) | `deep-relay --planted hello_no_limits`, `--frames-per-s`, `--frame-bytes`; the door; `play_match`, `scope`, `sockets`; `livePair` | For each relay, its hello first read by a test connection (no limits; `frames_per_s` 30; `frame_bytes` 4,096): the app copy's Join is `refused`, the prompt's text holds the relay's host, the limit and what the piece needs (Criterion 6's words), and no frame crossed the door. Through `--frame-bytes 4096`, two app copies play the paddle piece 240 steps: each runs 210 or more, equal hashes, 240 frames or more on the door, none past 4,096 B, none closed for its limits | a copy that joins a relay with no limits, a rate under its step rate or frames too small for its largest entry; a prompt that doesn't say which limit; a copy that refuses the 4,096 B relay for a piece it can carry | all four fail (the planted name; the flags aren't read, so the hello names the defaults) |
| 7 | `#281.df2c2353` | `ac7-budgets.test.ts` (2) | `benchmarks/budgets.json`, `validateBudgets`; `deep-relay`; `match` with `relay.log` | Tasks naming `#281.df2c2353` run a node benchmark and record the refusal's round trip, the overlay's and the limits' per-frame costs, and the eight-copy match's highest frames a second and largest frame; the lane accepts the file against the merge base's. Here: 21 joins the shipped relay refuses `unknown` in its one answer, the median round trip recorded; the eight-copy paddle match in process, 600 steps: 60 to 240 frames a second from any copy and no frame past 65,536 B, both recorded; then INCONCLUSIVE off a reference Mac at rest | the merge base (no task names the criterion); copies whose honest match passes the defaults | test 1 fails (no task); test 2 INCONCLUSIVE at this run's load, a guard on a reference Mac at rest |
| 8 | `#281.7762b8b7` | `ac8-taste.test.ts` (1) | `docs/evidence/281/`, `TASTE.json` | The two pictures exist, and the recorded call names their SHA-256s and says `looks_right`. No picture is read | a run with no pictures; a call on other pictures; `looks_wrong` | INCONCLUSIVE (no pictures) |
| 9 | `#281.56bbf5ef` | `ac9-relay-bounds.test.ts` (4) | `deep-relay`; the test's planted connections; `ps -o rss=` | 1,000 connections that read the hello and never join each end within 11 s, after which the relay seats a join. In a three-seat match, one seat stops reading while another sends frames of `frame_bytes` at 85% of `frames_per_s`: within 5 s the sender and the third copy are each told `closed {player, reason: "left"}` for that seat, the sender is not closed, and the seat's connection is gone once it reads again. 10,000 `signal` messages a second: the other copy is told `closed {reason: "rate"}` and the flooder's connection ends. In each, and through all three on one relay, the relay's resident memory stays under 64 MiB | the relay on main (keeps every connection, an unbounded outbox, signals uncounted) | all four fail: 1,000 of 1,000 kept, the seat never closed, the signals uncounted, 202 to 253 MiB |

Test count: 2 + 3 + 4 + 4 + 3 + 4 + 2 + 1 + 4 = 27.

## The surface under test

The issue names a join's `open` and refusals, the Join prompt, a relay's log, socket logs, the match overlay, a
render-back, a check, the hello's limits, `closed`, a notice, net.rollback, a copy's track, the relay suite and planted
programs, but no call. As #549's to #280's suites do, everything in the app is driven through `deep-show run` (one JSON
scenario on stdin, one answer line `{"ok": true, "replies": [...]}`), every in-process match through `match`, every
relay through the `deep-relay` binary and the relay suite through `deep-relay-suite`. **Every flag, member, field and
name below is marked as the issue's or the design's own, an earlier suite's, or this job's choice, each the smallest
extension of the base's surface the criteria need. The implementer builds exactly these, or a dispute goes to a blind
redraft.** relay@1's shape doesn't change: its digest stays the committed one.

### `deep-relay`: the shipped relay

#309's binary and its `{"listening": "127.0.0.1:<port>"}` line, with:

| Flag or name | What | Whose | At the base |
|---|---|---|---|
| **`--frames-per-s <n>`** | its runner's setting: the hello's `limits.frames_per_s`, which the relay then enforces. Default 240 | the Scope's "settings of whoever runs it"; the flag this job's | not read: the hello names 240 |
| **`--frame-bytes <n>`** | the same for `limits.frame_bytes`. Default 65,536 | the same | not read: the hello names 65,536 |
| **`--planted opens_for_closed_join`** | a relay that opens a match for a join with `open` false to an ID it doesn't hold, and seats the joiner | criterion 1's program; the name this job's | `no planted relay`, exit 2 |
| **`--planted full_after_first_frame`** | a relay that answers a join to a full match `full` after it has forwarded the match's first frame | criterion 2's | the same |
| **`--planted hello_no_limits`** | a relay whose hello has no `limits` member | criterion 6's | the same |
| **`--planted no_limits`** | a relay whose hello names the default limits and which never closes a connection for them | criterion 4's | the same |
| the planted log | with any `--planted`, one stdout line a message received, `{"conn", "received", "bytes"}` | #309's | exists |

The shipped relay keeps no log and prints none (#309). What criterion 9 asks of it adds no flag these tests use: a
connection that hasn't joined within 10 s is closed; a seat whose outbox is full is closed as one that left, its peers
told `closed {reason: "left"}`; `join` and `signal` messages count against the rate as frames do; and its resident
memory stays under 64 MiB. A relay that holds at most a number of connections may refuse one past it at once: the
tests count a connection it never took as closed.

### `deep-relay-suite`: the relay suite

#309's binary, flags and report (`status`, `checks.<name>.{status, failures}`, `connections[].{match, join}`), as they
are. Read here:

- On the shipped relay: `status` `PASS`, exit 0, no failure, and `checks.closing` `PASS` (the oversize frame and the
  flood).
- On `no_limits`: `status` `FAIL`, a non-zero exit, `checks.closing` `FAIL` with a failure holding the word `rate`: the
  flood case (the base's failure text is "past its rate limit, a copy of match … wasn't closed").
- On `opens_for_closed_join`: `FAIL`, a failure holding `unknown` and the match ID (32 hex digits) of a connection the
  report lists as seated.
- On `full_after_first_frame`: `FAIL`, a failure holding `started` and a match ID the report lists.

### `deep-show run`: the scenario and the calls

#549's scenario (`evidence`, `sessions`, `processes`, `panels`, `docs.<id>.{panel, link}`, `relay_ca`, `clock`,
`planted`, `calls`) and calls (`deep show`, `scope`, `input`, `play_match` with `link_to`, `sockets`, `match`), as they
are at the base. `clock.refresh_hz` is 120 for criterion 4's eight copies ("drawn at 120 frames a second"). A
person's click is #549's: a press and a release at the centre of the prompt's button, read from a first run.

### The app's prompt (`scope` → `state.join`)

#549's `{state, relay, players, courtesy, refused, text, button}`, the design's `refused: unknown | full | started |
mismatch {what} | none`.

| What the tests read | When | Whose | At the base |
|---|---|---|---|
| `state: "refused"`, `refused: "unknown"`, `text` holding the relay's `host:port` | a Join through a link to a match the relay doesn't hold | the design's | exists |
| `refused: "full"`, then `refused: "started"` | a Join to a two-seat match, both seats taken, before and after the relay forwarded a frame | the design's | exists |
| `refused: {mismatch: {what: "document", …}}`, `text` holding "document", `relay` the relay's `host:port` | a Join through a link whose card names another document hash | the design's; the member #549's | exists |
| `state: "refused"`, `refused` anything but `"none"`, `text` holding the relay's host, the limit and what the piece needs | a relay whose hello can't carry the piece (criterion 6, below) | the issue's; the words this job's reading | the rate rule exists; the rest doesn't |
| **`state: "ended"`, `text` holding `player <n>` and the reason `rate` or `size`** | after a match the relay ended by closing a copy for its limits: the copy's notice | the Scope's "each copy's notice names the player and the reason"; where it shows this job's | the text is "The match ended: left." |

After a refusal `play_match` answers `{code: "refused", …}` (#549's) and `sockets` holds at most one row, the relay's
host: the Join "opens nothing more".

**Criterion 6's words.** With the relay's own `host:port` taken out of `text`, the numbers left in it (digits, with
grouping commas dropped) and its words must hold:

| The relay | The limit | What the piece needs |
|---|---|---|
| `hello_no_limits` | the word "limit" | 60 (frames a second, the piece's step rate) |
| `--frames-per-s 30` | 30, with "frames a second" or `frames_per_s` | 60 |
| `--frame-bytes 4096`, a piece with a text control of `max_bytes` 16,384 | 4096, with "bytes", `frame_bytes` or "B" | a number of 16,384 or more: the frame the piece's largest entry needs |

### `play_match` and a copy's report

#549's call and report. Read here: `code`; `ran`; `end`; `hashes`; and **`ended: {player, reason}`** (at the base
already: who the match ended on, counted from 1, and the relay's reason), which criterion 4 holds to `{player: 2,
reason: "rate"}` and `{player: 2, reason: "size"}` with `end: "left"`.

### `match`

#549's and #551's call (`doc`, `steps`, `plays`, `relay.{seed, log, latency}`, `check`, `render_back`, the reply's
`copies`, `relay.log`, `check`, `renders`), with:

| Member | What | Whose | At the base |
|---|---|---|---|
| **`relay.limits: {frames_per_s?, frame_bytes?}`** | the limits the test relay's hello names, which every copy keeps to and the test relay enforces as the shipped relay does; each defaults to the shipped relay's | the criterion's "a test relay whose hello names `frame_bytes` 4,096"; the member this job's | not read |
| **`copies[].overlay: [{player, lag}]`** | this copy's match overlay as the run ends: one row a peer, `lag` in ms, the median over the last second of how long after this copy ran step k − `delay` that peer's message for step k arrived | the Fields' `{player, lag: ms}`; the member this job's | absent |
| **`renders[].overlay`** | beside #549's `notice`: the app's overlay at that render's time, `[{player, lag}]`, or `null` where it shows none | this job's | absent |
| **`relay.closed: [{player, reason, first, count, bytes}]`** | always there: each copy the test relay closed for its limits, `reason` `rate` or `size`, and the frame it closed it for: its `first` step, its `count` of messages and its size in bytes. `[]` when it closed none | "closed for size, naming the frame"; the member this job's | absent |
| `relay.latency: [ms]` | #551's: each player's one-way latency to the relay; a frame from player i to player j takes both, and a copy starts when the relay's start reaches it | #551's | exists |
| `relay.log[]` | #550's rows `{player, to, first, count, confirmed, at, delivered, bytes, messages}`, `bytes` the frame as hex, `messages` each message's members by name | #550's, #552's | exists |

With `relay.limits`, a copy the test relay closes ends its match on the other copies as the shipped relay's `closed`
does: `end: "left"`, `ended: {player, reason}`.

### Check: a logic item that names a peer's lag

`deep show` of a piece whose logic item's `reads` holds **`match.lag`** (this job's name for a peer's lag in a read, in
`match.me`'s form; the design gives a peer's lag no name a piece could read) isn't presented, and every error issue
names the logic item in its `ids` or `path` (#552's `refusedNaming`), one of them holding `match.lag`.

### Planted twins

Each is one criterion's wrong program, reachable only through `deep-relay --planted` or the scenario's `planted`, and
changes nothing else. The names are this job's; the programs are the issue's.

| Name | Through | Criterion | The wrong program | The test fails it |
|---|---|---|---|---|
| `opens_for_closed_join` | `deep-relay --planted` | 1 | opens a match for a join with `open` false to an ID it doesn't hold | this suite's judge of two such joins fails naming the match ID, the first joiner having waited there alone until the second was seated; the relay suite fails naming a seated connection's match ID |
| `full_after_first_frame` | `deep-relay --planted` | 2 | answers `full` after the match's first frame | this suite's judge fails naming the match and "not refused started"; the relay suite fails naming the match |
| `net_sends_lag` | scenario `planted` | 3 | the net module adds the member `lag`, its lag readings, to the messages it sends | #552's judge of the relay's log fails naming the field `lag` |
| `no_limits` | `deep-relay --planted` | 4 | closes no connection for its limits | the relay suite's `closing` check fails, a failure naming `rate` |
| `net_sends_entries_together` | scenario `planted` | 5 | copy 1 puts two entries committed in one step into one message whatever `frame_bytes` says | `relay.closed` holds one row: player 1, `size`, a frame past 4,096 B carrying the step both entries were stamped on; copy 2 ends `left` on `{player: 1, reason: "size"}` |
| `hello_no_limits` | `deep-relay --planted` | 6 | a hello with no `limits` | the copy refuses it at Join (it is the criterion's relay, not a wrong copy) |

The planted copies and clients of criteria 4 and 9 (1,000 frames a second, one frame of 70,000 B, 1,000 connections
that never join, a seat that stops reading, 10,000 `signal` messages a second) are this suite's own relay@1 connections
(`client` in `helpers.ts`), as #549's third connection is: the wrong program they stand for is a copy, and what is
proved is the shipped relay's answer to it. Criterion 9's wrong program is the merge base's relay.

## Fixtures

All made at test time in `fixtures.ts`; no personal data; CC0.

- **The paddle piece** (`paddle`): #551's (`pieceDoc`: 640 × 360, the world `court`, the logic item `rules`, the net
  item `match` at 60 Hz, delay 2, window 8, a hash every 60 steps), with 2, 3 or 8 players, a `timeout` of 120 s where
  it is played live, and the relay it is given. `rally` is #551's script.
- **Text controls** (`withText`): `{kind: "text", class: "document", role: "textbox", text: {max_bytes, lines: "one"}}`:
  `chat` (1,024; criterion 5), `first` and `second` (3,000 each; criterion 5), `essay` (16,384; criterion 6). No logic
  item reads them: their entries travel and land on the track.
- **Scripts**: `chatter` (each of two players commits 900 B of text to `chat` at every step from 0 to 239);
  `bothNotes` (player 1 commits 3,000 B to `first` and 3,000 B to `second` at step 30, so both are stamped on step 32).
- **The delays** (criterion 3): `relay.latency: [0, 80, 20]`, so copy 1 gets player 2's messages 80 ms late and
  player 3's 20 ms late.
- **Match IDs** are drawn by `Math.random` for each test; documents' IDs are `01JB281D…`.

## The door and the test's own connections

Test-side tools. None stands in for the net module, a backend or the relay.

- **The door** is #549's: a listener on 127.0.0.1 between a copy and the shipped relay, which logs each connection's
  messages either way. It is the "socket log" of criterion 2 and the "relay's log" of criterion 1, since the shipped
  relay keeps none. `signals: false` drops the signaling a direct path needs, so every frame crosses the relay
  (criteria 4 and 6).
- **A test connection** (`client`) speaks relay@1 to the relay itself over TLS and a WebSocket it frames by hand: it
  reads the hello, sends control messages and frames, waits for a message or its own close, and can stop reading.
- **A link for a refused copy** (`firstLink`, `linkTo`): an app copy opens a match of the piece and writes its link
  (#549's `link_to`), then is stopped by its PID; the test puts another match ID in that link's fragment, so the joining
  copy holds the opener's card (one document, one track, one build) and a match ID of the test's choosing.

## Readings where the issue and the design leave a choice

- **"The relay's log shows no match opened for them"** (criterion 1): the shipped relay keeps no log. Taken: the door's
  log shows one `join` with `open` false and one answer, `refused: unknown`; and the relay's state shows none: two more
  joins with `open` false to that ID are each refused `unknown`, where a relay that had opened a match seats the
  second in it. **"Leaves the joiner waiting alone"**: the first joiner is seated and gets no `start` until that second
  join.
- **"A match that has ended"** (criterion 1): a match a test connection opened and left, the relay's close awaited, so
  no race decides the answer. **"A match ID the relay never opened"**: a random one.
- **"The Join prompt names the relay host and unknown"**: `state.join.relay` is the relay's `host:port`, `state.join.text`
  holds it, and `state.join.refused` is `"unknown"` (the design's field). The words of `text` are the implementer's. For
  a mismatch, which the criterion asks to name the document, the host is held to `state.join.relay` alone: the base's
  words there name the document and both hashes.
- **"While both seats are taken and no frame has passed"** (criterion 2): the two seats are test connections, so no
  frame passes until the test sends one; the third copy is the app. **"Once the relay has forwarded a frame"**: one
  seat sends a 27-byte frame and the test waits for it at the other.
- **"Each socket log holds nothing but the hello and the join"**: on the door, a refused copy's connection sent one
  `join` and nothing else, and was sent the hello and the join's answer and nothing else. A copy refused for its card
  (mismatch) opens nothing, as at the base, which holds less.
- **"A copy whose document hash differs"**: the same piece under another title, joining through the first copy's link.
- **"The relay's delay for that peer less how far copy 1's match clock runs behind that peer's under the lead rule,
  read in the test harness"** (criterion 3): the harness puts each copy's `ran_at` on the relay's clock by adding the
  copy's `latency` (a copy starts when the relay's start reaches it, #551) and takes, over the last 60 steps both ran,
  the median of copy 1's time less the peer's for the same step; the lag it expects is the peer's delay (80 or 20 ms)
  less that. Copy 1 starts first, so it leads until the lead rule holds its clock. **"Within one step length"**: 16.67
  ms. The test also needs the two expected lags more than two steps apart, so one peer's lag can't pass for the
  other's.
- **"A render-back of the piece's own layer shows no overlay"**: #549's reading of its notice. The layer's `sha256` at
  10 s, while `renders[].overlay` shows both peers' lags, equals the layer at the same step of a match with no delay,
  whose lags are other numbers. Entries stop at step 120, so both runs hold one state at that step.
- **"A logic item that names a peer's lag"**: `reads: ["match.lag"]` (above).
- **"Closed … within 4 s of its first frame"** (criterion 4): the planted copy's own connection ends within 4 s of its
  first send. **"Closed at once"**: it sends one small frame, waits for the other copy's first frame, then sends one of
  70,000 B and nothing after it, and its connection ends; no time is held to "at once", and the relay forwards no such
  frame. The small frame takes the other copy out of its wait for a direct path, as any copy's first frame does, and
  the wait for its first frame puts the oversize frame inside the match.
- **"The match's other copies"** (criterion 4): one app copy, the match's first player; the planted copy is player 2.
  **"A notice naming the player and rate"**: the report's `ended` and the prompt's `text` (above).
- **"An eight-copy match of the paddle piece drawn at 120 frames a second is never closed"**: eight app copies,
  `clock.refresh_hz` 120, 600 steps through the shipped relay with signaling dropped. Each copy runs at least 540 steps
  (the first to finish leaves, which ends the match as `left` on the others), no `closed` but `left` crosses the door,
  and each copy sent the relay at least 540 frames.
- **"Sends at the frame limit"** (criterion 9): frames of exactly the hello's `frame_bytes`, at 85% of its
  `frames_per_s`, so the sender itself stays inside the limits and must not be closed. The match has three seats: the
  sender, the seat that stops reading and a third, so "the match's other copies" are two.
- **"1,000 planted connections that never join are all closed within 11 s"**: opened 50 at a time; each must end
  within 11 s of the relay's hello to it. One the relay never took counts as closed. After them the relay must still
  seat a join.
- **"Closed as `rate`"** (criterion 9's signal flood): the other copy is told `closed {reason: "rate"}`; the wait is
  bounded at 6 s, a hang guard and not the criterion's.
- **"Through all three the relay's resident memory stays under 64 MiB"**: `ps -o rss=` of the relay's PID, read at
  each wave of connections and every 100 ms of a flood, in each case on its own relay and in a fourth test that plays
  the three on one relay.
- **"Each copy sends its oldest messages first and the rest in its next frame"** (criterion 5): in the relay's log no
  frame passes 4,096 B, no frame of a copy starts past the steps its frames have carried so far, and its frames carry
  every step it ran; the same match at the default `frame_bytes` does send frames past 4,096 B. **"net.rollback passes
  with equal full-state hashes"**: `check.verdict` `PASS`, the two copies' hashes equal, and equal to the default run's.
- **"The second entry"** (criterion 5): the one later in the player's script for that step, `second`.
  **"By the size rule alone"**: at the default `frame_bytes` both entries land on step 32 on every copy's track; at
  4,096 `first` lands on 32 and `second` on 33.
- **"Naming the relay host, the limit and what the piece needs"** (criterion 6): the prompt's words (above).
  **"Before any entry is sent"**: no frame from the copy crosses the door.
- **"The same 4,096 B relay carries a piece with no text control"**: two app copies play the paddle piece for 240
  steps through `deep-relay --frame-bytes 4096` with signaling dropped, to equal hashes, every frame at most 4,096 B.
- **"A refusal reaches the Join prompt within one round trip to the relay"** (criterion 7): one exchange after the
  hello, which criteria 1 and 2 hold on the door (one `join`, one answer); criterion 7 records the time of that round
  trip to the shipped relay, a test connection's join to its answer, the median of 21.
- **"The overlay's and the shipped relay's limits' per-frame costs"** (criterion 7): no surface outside the programs
  shows them, so they are the budget window's: tasks of `benchmarks/budgets.json` naming the criterion.
  **"That match's highest frames a second and largest frame beside the limits' defaults"**: read from the test relay's
  log of the eight-copy paddle match in process, on its own clock, and held at or under 240 and 65,536.
- **Player numbers.** Reports and prompts count players from 1; relay@1's `joined.player` and `closed.player` count
  seats from 0.

## The taste call (criterion 8)

The check run takes two pictures from the app at the reference window and keeps them as
`docs/evidence/281/join-refused.png` (the Join prompt showing a refusal with its reason) and
`docs/evidence/281/match-overlay.png` (the match overlay showing each peer's lag). The call on them is recorded in
`tests/acceptance/281/TASTE.json`, in #278's form: `{issue: 281, criterion: "#281.7762b8b7", verdict: "looks_right" |
"looks_wrong", who, when (ISO 8601), screenshots: {"join-refused.png": "<sha256>", "match-overlay.png": "<sha256>"},
note?, maker}` (`maker` is `scripts/taste.mjs`'s). The test judges no picture: without the pictures or the call, or
with a call made on other bytes, it reads INCONCLUSIVE; `looks_wrong` fails.

## Not tested, because no criterion reaches it here

The web player's prompt and overlay (the criteria name the app; the Scope's "the app or the web player" is a follow-up
for the implementer's own tests); a refusal on a room's Join (#278); a mismatch of the module set or the runtime digest
(#549's criterion 7); the number of connections a runner sets, and a connection that "waits on its socket instead of
waking every 2 ms" (no criterion names either; criterion 9's memory and closes are what a person sees of them); the
copies' `frames_per_s` under a relay whose limit is at the step rate; the per-frame costs (the budget window's); any
pixel of the prompt or the overlay (criterion 8 is a person's call).

## What the implementer adds outside this folder

- In `deep-relay`: `--frames-per-s` and `--frame-bytes`; the four planted names; and what criterion 9 asks of the
  shipped relay.
- In the net module, `deep-play` and `deep-show`: a copy that keeps to the hello's limits (frames split oldest first,
  an entry moved to the next step's message, a relay refused at Join for its limits with the words above); the match
  overlay (`copies[].overlay`, `renders[].overlay`) and the app's own drawing of it; the ended prompt's player and
  reason; `relay.limits` and `relay.closed` on the test relay; the planted `net_sends_lag` and
  `net_sends_entries_together`; and a refusal of `match.lag` that names the item (the base's already does).
- `benchmarks/budgets.json` tasks naming `#281.df2c2353`; `docs/evidence/281/` and `TASTE.json`.
