# Acceptance tests for #554: matches with device bridges, ports, readings from one player's copy, and world pages

Written first, blind, from issue #554 (live: its Scope, its five acceptance criteria, its Proof line and its Oracle
line), the design sections it links and those they lean on, and the base commit `8499761b0` (main), by a job that never
saw an implementation. No other worktree, branch, pull request, stash or plan was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Lean: one file per criterion, two tests each (the criterion, then its planted twin), each test's name carrying its
criterion's ID. The Oracle line's lane is `tests/acceptance/554-oracle/`.

## What was read

- The issue (`gh issue view 554 --repo windoliver/deepbuild`); for scope only, its epic #310, its parent #179 and its
  dependencies #551, #207, #210 and #211 (closed).
- The Oracle page `doneright/oracles/issues/554.md` on branch `doneright` of `DeepBuildAI/deepbuild`, and the upstream
  sync-test file it pins (its vendor copy), for the Oracle lane alone.
- `docs/technical-design.md`: The net module (Match, Rollback, Lockstep, Relay and Join). `docs/canvas-primitives.md`:
  Shared play over a relay (Net `net@1`, Net: rollback, Net: relay and Join), Input track, Control: device bridges, Port,
  Logic: readings, Logic: world pages. AGENTS.md, CONTRIBUTING.md.
- The suites `549/`, `551/` and `551-oracle/` (the `match` call, a copy's report, net.rollback's report, the Join prompt
  through `scope`), `207/` (the bridge, `install`, the tilt class), `210/` (a port, its Connect, what its plug-in
  received, the drum pad's `hits` program), `211/` (the walker over world pages and the assembler it uses); this suite
  imports their helpers, fixtures and programs read only.
- At the base, only for surfaces: `crates/deep-show/src/net.rs` (`match`'s members), `crates/deep-net/src/prompt.rs`
  (the Join prompt's fields), `crates/deep-show/src/export/sources.rs` (a document's `sources`), and
  `scripts/proof-change.mjs` (`criterionId`).

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and `fixtures.ts`.

## What the base already does, and these tests don't credit

`match` plays every copy in one process over the test relay, with `relay.back`, `relay.deliver`, `check:
"net.rollback"`, each copy's `rolled_back`, `occurrences`, `hashes` and `record`, and net.desync on a hash that parts
(#549, #550, #551). It has no `connect`, `feeds` or `bridge` member, no `ports` in a copy's report, no `hub_calls` in
its reply, and none of this suite's five planted names (each is refused, `{"ok": false, "code": "bad_input"}`). A
Join prompt carries `courtesy` (#552) but no `readings`. A document's `sources` don't reach its logic items in
`deep-show` (the logic module's piece is built without them), so a piece whose logic item reads `reading:<source>` is
refused at check, naming the read; criteria 2 and 3 stop there at the base. A paged logic item plays in a match, but a
rollback over it parts from the on-time run within the first steps (net.rollback FAIL at step 3), so criterion 4's
honest test fails on its verdict. Every test fails at the base; none is a guard. `BASE-FAILURE.txt` is the run.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci && npm run build --workspaces      # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/554 --no-file-parallelism \
  ac1-port-confirmed.test.ts ac2-readings-from.test.ts ac3-port-readings.test.ts ac4-page-map.test.ts ac5-bridge-stamp.test.ts \
  --testTimeout=600000 --hookTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/554/tsconfig.json   # type check
rm -rf tests/acceptance/554/node_modules                                      # vitest's cache after a --root run
```

Each file builds `deep-show` (`full`) in `beforeAll` (#549's `useBuilds`, the binary copied out of the target) and the
#544 assembler (#211's `assemble`), then runs `deep-show run` with one `deep show`, a `scope`, and one `match` per run.
Every `deep-show` is stopped by its PID after its test; temporary folders are deleted. `https://relay.test/554` is
declared only by pieces that never join. Gates: none is ever a pass; `BLOCKED:` when cargo can't run.

`lane.json` runs the folder alone (it builds a binary and copies it out of `target/`); `ac4-page-map.test.ts` is slow
(four matches of 600 steps, two with net.rollback). Nothing is timed.

## Criteria to tests

IDs are `#554.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`), from the live issue.

| AC | ID | File (tests) | Surface | What it asserts | Plant |
|---|---|---|---|---|---|
| 1 | `#554.239c2af1` | `ac1-port-confirmed.test.ts` (2) | `install`, `match` with `connect`, `relay.deliver` (four late messages), window 8 | Each copy's port `gear` is open; each copy rolled back; each Out's step is at or before the copy's `confirmed`, each step once, ascending; for each step the `notes` entries and `hit` rows sent equal those the copy's confirmed record and occurrences hold; the two plug-ins received the same entries by canonical hash. The twin fails that judge, a failure naming a step one of its rollbacks replaced | `net_port_sends_predicted` |
| 2 | `#554.8570eb5f` | `ac2-readings-from.test.ts` (2) | `match` with `feeds`, net `readings_from: 2`, `scope` | The hub's call log holds calls of `wind` by player 2 alone, all answered; copy 2 recorded one reading per fed value; every wind reading on either track is player 2's and the two tracks' readings are equal line for line; full-state hashes equal at every step; the Join prompt's `readings` is "Readings in this piece come from player 2's copy." and its text says it. The twin's first call by player 1 is refused, its `why` naming copy or player 1, no call of player 1's is answered and no reading of player 1's is recorded | `net_copy1_fetches_too` |
| 3 | `#554.c4c4be26` | `ac3-port-readings.test.ts` (2) | `install`, `match` with `connect`, `feeds`, a port with `in: ["gauge"]`, `readings_from: 2` | Copy 1's port took in nothing and copy 2's took in every value; every gauge reading on either track is player 2's, the two tracks equal line for line; hashes equal at every step. The twin's copies' hashes part first at the step of the first reading (as the honest run's copy 2 records it), and net.desync names that step | `net_port_readings_every_copy` |
| 4 | `#554.144b88ca` | `ac4-page-map.test.ts` (2) | `match` with `relay.back: {up_to: 8}`, `check: "net.rollback"`, a logic item with `pages` | net.rollback passes; both copies rolled back; each copy's hash equals the on-time run's at every confirmed step, and the two copies' equal each other's. The twin fails net.rollback, a failure naming `step` (the first its copies part from the on-time run) and an integer `page` | `net_keeps_replaced_map_entry` |
| 5 | `#554.45fb3a34` | `ac5-bridge-stamp.test.ts` (2) | `install` (the tilt class), `match` with `bridge` | Each of five bridge entries reaching copy 2 after it ran step `at` is stamped at `at + 1 + delay` with writer `plugin` and the plug-in's ID, copy 1 holds it at that step, copy 1 never rolls back over it; hashes equal. The twin fails that judge, naming for every entry the step `at + 1` player 1 rolled back over | `net_bridge_at_next_step` |

Test count: 10 (and 2 in the Oracle lane).

## The surface under test

Everything runs through `deep-show run` (#393) in #549's world, a `deep show` of the piece from your shell, a `scope`
of panel `main`, and one `match`. **Every member, field and name below is marked as the issue's or the design's own, an
earlier suite's, or this job's choice. The implementer builds exactly these, or a dispute goes to a blind redraft.**

### `match`'s members

| Member | What | Whose |
|---|---|---|
| `doc`, `steps`, `plays`, `relay.seed`, `relay.back`, `relay.deliver`, `check` | as #549's and #551's suites give them | theirs |
| **`connect`** | `[port name]`: on every copy, a person's Connect click opened that port before step 0, to the plug-in an earlier `install` (#210's, with its manifest's `ports`) installed | this job's |
| **`feeds`** | `{<source>: [{step, value}]}`: the test hub's values for a source. A copy that fetches the source through the hub (a document `sources` entry, Logic: readings) gets each value once it has run step `step`; a port whose `in` names the source gets each value from its plug-in on every copy whose port is open, once that copy has run step `step` | this job's |
| **`bridge`** | `[{player, at, plugin, payload: {class, bytes}}]`: the plug-in's bridge (#207's `bridge` payload) streams one entry that reaches copy `player`'s core after that copy has run match step `at` and before it runs `at + 1` | this job's |

### The reply

- **`hub_calls`** (this job's; the issue's "hub's call log"): every call a copy made to the hub for a source, in order,
  each `{player, source, step, outcome: "answered" | "refused", why}`: `step` the last match step that copy had run,
  `why` a refusal's sentence.
- A copy's report (#549's and #551's), with **`ports`** (this job's): `{<port>: {state, received, in}}`: `state` as
  #210's; `received` what the plug-in received, `[{at, message}]` as #210's, an Out being `{port, step, t, entries,
  rows}` (Port); **`in`** the readings the port took in on this copy, `[{step, reading, value}]`.
- A track entry for a reading carries **`reading`** (the source's name) in place of `control` (Input track: `control |
  physics input | reading`), with its `player`; on every copy the named player's readings carry that player.
- net.rollback's failures for world pages name **`page`** (the issue's "naming the step and the page") beside `step`.
- The Join prompt (`scope`'s `state.join`, #549's) has **`readings`** (Net: relay and Join's field): the line "Readings
  in this piece come from player n's copy." for a piece that names `readings_from`, else null, and its `text` says it.

### Planted twins

Each is reachable only through the scenario's `planted` and changes nothing else.

| Name | Criterion | The wrong program |
|---|---|---|
| `net_port_sends_predicted` | 1 | a port sends each step as the copy first runs it, confirmed or not |
| `net_copy1_fetches_too` | 2 | player 1's copy fetches the piece's sources too, as player 2's does |
| `net_port_readings_every_copy` | 3 | every copy's port takes in its plug-in's readings, as its own player's entries |
| `net_keeps_replaced_map_entry` | 4 | a rollback keeps the page-map entries the replaced steps wrote |
| `net_bridge_at_next_step` | 5 | the core stamps a bridge entry at the first step not yet run, with no `delay` |

## Fixtures

All made at test time in `fixtures.ts`; CC0; no personal data. Each piece is a 3D scene of 640 × 360 in the showpiece
class with a camera and a table, and the net item `match`: 2 players, 60 Hz, delay 2, window 8, a hash every step.

- **The drum pad for two** (criterion 1): the slider `notes` (0 to 127), #210's `hits` (a `hit` row per `notes` entry
  it reads), the port `gear` to `test.gear` with `out: ["notes", "hits.occurrences"]`. Player 1 plays a note every 10
  steps from step 0, player 2 from step 5; the messages for steps 107 and 307 (player 2's, to copy 1) and 202 and 402
  (player 1's, to copy 2) are held 6 or 7 steps.
- **The sail race** (criterion 2): the source `wind` (scalar, `latest`), the item `sail` that folds its first 512 read
  bytes into an i64 each step (`foldProgram`), reading `reading:wind` and the slider `trim`; `readings_from: 2`; 21
  values fed every 15 steps from step 20.
- **The gauge for two** (criterion 3): the source `gauge` (scalar, `each`, 4 a step), the port `gear` with `in:
  ["gauge"]`, the item `dial` (the same fold); `readings_from: 2`; 26 values every 12 steps from step 20.
- **The paged walk** (criterion 4 and the Oracle lane): #211's walker (8 slots, 8 moves, lead 4, a 32 × 32 torus of
  pages, `visit`: it writes into the page it is in every step and moves every 8 steps, steered by `steer`). Both
  players steer every 3 steps.
- **The tilt table** (criterion 5): #207's device control `tilt` (`ext.test.tilt@1` from the plug-in `test`, fallback
  `lean`) read by the fold item `table`; five bridge entries to copy 2 after steps 60, 130, 200, 270 and 340.

## Readings where the issue and the design leave a choice

- **"Sends only confirmed steps"**: every Out's step is at or before the copy's final `confirmed`, each once in order,
  and holds exactly what the confirmed run holds at that step. **"An entry a rollback later replaced"**: the twin's
  first failing step lies in a span one of its copy's rollbacks stepped again.
- **"The same entries by hash"**: the entries the two plug-ins received, in order, by the SHA-256 of canonical JSON.
- **"Refused at its first call, naming the copy"**: the hub's log row for player 1's earliest call is `refused` with a
  `why` naming copy 1 or player 1.
- **"Arrive only on player 2's copy"**: copy 1's port `in` is empty; **"reach player 1 as its entries at the same
  steps"**: copy 1's track holds the same reading lines (step, player 2, value) as copy 2's.
- **"Makes the copies' hashes differ at the first reading and fails, naming the step"**: the first step the twin's two
  copies' hashes part is the step the honest run records its first reading at, and net.desync names it.
- **"The step the input track's rule gives"**: a bridge's stamp is the first step not yet run (Control: device bridges),
  `at + 1`; **"delay match steps after"**: `at + 1 + 2`. **"With no rollback"**: copy 1 has no rollback whose span holds
  that step.

## Not tested, because no criterion reaches it here

The web player's refused ports, Connect by gesture serial, the device gate's mute in a match, `each` overflow in a match,
a paged world's `net.budget`, and saves of a paged world in a match. They are the sibling parts' or follow-ups.
