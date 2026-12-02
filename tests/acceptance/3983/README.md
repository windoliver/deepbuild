# Acceptance tests for #3983: the headless authoritative server `net.server@1`

Written first, blind, from issue #3983 (its Scope, Fields, Design line, four acceptance criteria, Proof and Oracle
lines), the design sections `node scripts/design-section.mjs --issue 3983` prints, and the base commit `762da65bf`
("Merge pull request #4126"), by a job that never saw an implementation. No other worktree, branch, pull request or
stash was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue (`gh issue view 3983 --repo windoliver/deepbuild`). Parent #3948 and siblings #3984 and #3985 were not
  opened; nothing here tests their behaviour.
- The Oracle page `doneright/oracles/issues/3983.md` (branch `doneright`, DeepBuildAI/deepbuild): Godot's
  `test_scene_multiplayer.h` for criterion 1 and `test_multiplayer_spawner.h` for criterion 2, both marked `port`.
  Their vendor files were not read.
- The design: technical-design.md, The net module (Match to Relay protocol); canvas-primitives.md, Net `net@1` and
  Net: relay protocol `relay@1`.
- At the base, for surfaces only: AGENTS.md; `tests/acceptance/549` and `550` (READMEs, helpers, fixtures, a test,
  BASE-FAILURE.txt); lane.json files in other folders; `crates/deep-show/src/net.rs` (the `match`, `play_match`,
  `lobby`, `sockets` and `replay` calls) and `main.rs` (the call dispatch, `planted`); `crates/deep-net/src/kind.rs`
  (`net@1`'s fields and rules) and `play.rs` (the test relay); `scripts/proof-change.mjs` (`criterionId`).

## What the base already does, and these tests don't credit

The base has `net@1`, a peer-to-peer match of 2 to 8 copies with no authority, its `match` call over the in-process
test relay, live `play_match`, and a `replay` call that plays a document alone on a given merged track. On the merge
base `net@1` caps matches at 8 peers and forbids join-in-progress (the issue's Proof line). It has no `net.server@1`
kind, no `serve` or `server_replay` call, no authentication and no planted `server_trusts_client_positions`. The
base's `replay` takes a peer match's merged track, not a server record with joins and leaves, so it isn't credited.
Every test here fails at the base and none is a guard.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci                                      # once, in a fresh worktree
for f in ac1-auth ac2-join-in-progress ac3-replay-budget ac4-planted-teleport; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/3983 $f.test.ts
done
node node_modules/typescript/bin/tsc -p tests/acceptance/3983/tsconfig.json
rm -rf tests/acceptance/3983/node_modules
```

Each file builds `deep-show` (`full`) with #549's `useBuilds`; `ac3-replay-budget.test.ts` also builds a release
`deep-show` for its timed test. Everything runs in process through `deep-show run`: no socket, relay, browser or
other host. Each `it` has a 5,400,000 ms timeout.

**Gates.** None of these is a pass. `BLOCKED:` when cargo can't run. `INCONCLUSIVE:` when criterion 3's p95 reading
is over 6 ms and the 1-minute load, read before or after the timed run, is above the core count. Over 6 ms at or
under the cores fails. The reading and the load are always printed (`AC3 reading: …`).

## Criteria to tests

IDs are `#3983.` plus the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, with white space
collapsed (`criterionId`), computed from the live issue.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#3983.5636ed03` | `ac1-auth.test.ts` (1) | Two honest players and three intruders over 480 steps at 60 Hz. Peer 3 (wrong token) closes `net.auth_failed`, and peers 4 (never authenticates) and 5 (authenticates at 6 s) close `net.auth_timeout`, by step 300 (301 for the timeout). None of them receives any message or is seated. Peer 4's input while unauthenticated, peer 2's input naming `player_id` 1, and peer 1's `position` packet each show in `rejected`, and the server's step hashes and `end_state_hash` equal those of the run with only the honest peers |
| 2 | `#3983.636c2143` | `ac2-join-in-progress.test.ts` (1) | 16 players from step 0 and peer 17 joining at step 600, 720 steps. Peer 17 is seated as player 17. Its first message is a `baseline`, at step 600, whose `visible_hash` is the server's visible state at step 600. Each of clients 1 to 16 spawns player 17 exactly once, between steps 600 and 660, and stays open. At step 660 the visible state of all 17 clients equals the server's |
| 3 | `#3983.20e503ed` | `ac3-replay-budget.test.ts` (2) | A 3,600-step match of 6 players, with joins at 1,200 and 2,400 and leaves at 1,800 and 3,000. The record holds 3,600 steps, every join, at least 2 leaves and the server's `end_state_hash`. `server_replay` of that record gives the same hash, and the record without its last join gives another (so the join/leave track is replayed). Timed: 32 players for 600 steps on a release build, one `tick_ms` per step, p95 ≤ 6 ms, recorded with the load (Gates) |
| 4 | `#3983.b9cc6bd9` | `ac4-planted-teleport.test.ts` (1) | Peer 1 sends a `position` packet that teleports `army.pos[0]` to 100,000 at step 100. The shipped server passes criterion 1's judgement: the packet is in `rejected`, and the hashes equal those of the run without it. Under the planted `server_trusts_client_positions` the same judgement fails |

Test count: 5. No Oracle lane was written. Criteria 1 and 2's upstream ports (Godot's SceneMultiplayer and
MultiplayerSpawner tests) are BLOCKED until a runner exists, never PASS. Unblock: port the two Godot files against
`serve` in a `3983-oracle/` folder.

## The surface under test

Every row is marked as the issue's own, the design's own, the base's, or this job's choice. The implementer builds
these exactly, or takes a dispute to a blind redraft. All calls go through `deep-show run` (#393's scenario, built by
#549's `scenario`). Steps are server steps at `step_rate`.

### The kind (`fixtures.ts`'s `serverDoc`)

#549's lockstep piece (`army` logic reading the slider `push`) with its `net@1` item replaced by the item `server`:

| Field | As written | Whose |
|---|---|---|
| `kind` | `net.server@1` | the issue's |
| `host` | `https://server.test/3983` | the issue's field; the value is this job's |
| `max_players` | 32 (u8, at most 64) | the issue's |
| `step_rate` | 60 | the issue's (default 60) |
| `snapshot_rate` | 20 | the issue's (default 20) |
| `auth` | `token` | the issue's |
| `auth_timeout` | 5 | the issue's (default 5 s) |
| `join_in_progress` | true | the issue's |
| `army`'s `step_rate` | 60, to match the server's | this job's |

`requires.modules` keeps #549's `net: "^1"`. Which module registers `net.server@1` is the implementer's choice. The
piece must be `presented` with no error.

### The call `serve` (this job's)

```json
{"call": "serve", "doc", "steps", "tokens": [string], "peers": [peer], "packets": [packet], "visible_at": [step]}
```

The authoritative server for `doc`'s `net.server@1` item, in this process on a test clock, runs the piece's
sandboxed logic for `steps` steps. Each peer is a client in the same process, so it needs no socket. `planted` is
read from the scenario (#549's key).

- `tokens` (this job's): the tokens the host accepts under `auth: token`, as an array of strings. A peer authenticates
  only by sending one of them. `helpers.ts`'s `serve` always sends `["deep3983-server-token"]` (`TOKEN`). Peers 1, 2,
  5 and every honest peer send it, and peer 3's `deep3983-not-the-token` is not in it. The host holds no other
  token. `server_replay` takes no `tokens`.
- `peer` (this job's): `{peer: n, token: string | null, auth_at?: s, join_step?: step, leave_step?: step, plays?:
  [{step, control, value}]}`.
  - `peer` is the connection's number. It connects at `join_step` (default 0).
  - It sends `token` `auth_at` seconds after connecting. With `token: null` or no `auth_at`, it never sends one.
  - It leaves at `leave_step`.
  - `plays` holds the entries it sends as its own player's inputs, each at its step.
  - An honest peer `n`, authenticated, is seated as player `n` (the issue's player 17 is peer 17).
- `packet` (this job's): `{peer, step, packet}`, a raw client packet that peer sends at that step. The tests send two
  shapes:
  - `{type: "input", player_id, entries: [{control, value}]}`: an input packet. Its `player_id` is the issue's
    field.
  - `{type: "position", player_id, item, array, index, value}`: a client-supplied entity position, here
    `army.pos[index] = value`. This is the issue's "forged position" and "teleport packet".

The reply (field names this job's; refusal codes the issue's):

| Field | What |
|---|---|
| `peers` | One view per peer: `{peer, player: n \| null, code: null \| "net.auth_failed" \| "net.auth_timeout" \| "net.server_full" \| "net.digest_mismatch", closed_at: step \| null, received: [{type, step}], baseline: {step, visible_hash} \| null, spawns: [{player, step}], visible: [{step, hash}]}` |
| `rejected` | `[{peer, step, type, …}]`: every packet the server refused, with the step it was sent at |
| `hashes` | `[{step, hash}]`: the server's full-state hash, at every step or at a fixed interval. A run's two sets are compared at the steps both give |
| `visible` | `[{step, hash}]`: the hash of the visible state the server sends clients, at each step in `visible_at` |
| `record` | `{steps, track, joins: [{step, player, …}], leaves: [{step, player, …}], end_state_hash, …}`: the issue's authoritative input and join/leave track. `server_replay` takes the whole record as `serve` gives it |
| `end_state_hash` | lower-case hex (16 to 64 digits): the full state after the last step |
| `tick_ms` | `[ms]`: wall time the server took for each step, one per step |

How the fields read:

- `received` lists every message the server sent that peer, in order: `baseline`, snapshots, spawns, anything else.
  A refused peer's list is empty.
- `visible` on a peer is that client's own view of the visible state. On the server it is the authoritative visible
  state.
- `spawns` lists each other player as this client spawned them.
- `closed_at` is the step the server closed the peer.

### The call `server_replay` (this job's)

`{"call": "server_replay", "doc", "record"}` replays `record` offline: no peers, the same piece. It answers
`{end_state_hash}`, and a refusal carries `code`. It must use `record.joins` and `record.leaves`, since a record
without its last join must replay to another hash.

### Planted twin

| Name | Criterion | The wrong program | Whose |
|---|---|---|---|
| `server_trusts_client_positions` | 4 | a server that writes a client's `position` packet straight into its state | name this job's, program the issue's |

It is reached only through the scenario's `planted` and changes nothing else.

## Readings these tests take

- **"Before receiving any state."** The peer's `received` is empty, and `player` is null.
- **"Exceeding `auth_timeout`."** Covered by two peers: one that never sends a token, and one that sends the right
  token at 6 s. Both must close `net.auth_timeout` by step 301, 5 s at 60 Hz plus one step.
- **"Zero server state change."** Every step hash and the `end_state_hash` equal those of the same run without the
  bad packets.
- **"Spawns cleanly."** Each existing client spawns player 17 once, within 60 steps of 600, stays open, and its view at
  660 is the server's.
- **"Any 64-player match."** Tested on 6 players with joins and leaves over 3,600 steps. The issue fixes only the step
  count, and this keeps the run small. 64 players and `net.server_full` and `net.digest_mismatch` are not tested.
- **"Reference Mac."** This machine, under whatever load it carries, read once (AGENTS.md, Delivery).

## Not tested

`snapshot_rate` timing, `auth: none`, `net.server_full`, `net.digest_mismatch`, `max_players` above 64 refused at
check, live sockets, the web player, #3984's and #3985's behaviour.

## What the implementer adds outside this folder

The `net.server@1` kind, the calls `serve` and `server_replay`, and the planted name. `lane.json` is here already.
