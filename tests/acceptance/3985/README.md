# Acceptance tests for #3985: delta snapshots, client prediction and server reconciliation on `net.server@1`

Written first, blind, from issue #3985 (its Scope, Fields, Design line, four acceptance criteria, Proof and Oracle
lines), the design sections `node scripts/design-section.mjs --issue 3985` prints, and the base commit `c228d141b`
("Merge pull request #4886"), by a job that never saw an implementation. No other worktree, branch, pull request or
stash was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue (`gh issue view 3985 --repo windoliver/deepbuild`). Parent #3948, epic #3952 and the siblings were not
  opened beyond their suites at the base.
- The design: technical-design.md, The net module (Match to Authoritative server); canvas-primitives.md, Net:
  rollback.
- At the base, for surfaces only: AGENTS.md; `tests/acceptance/3983` and `tests/acceptance/3984` (README, helpers,
  fixtures, tests, lane.json, BASE-FAILURE.txt); `tests/acceptance/549` (fixtures, helpers);
  `crates/deep-show/src/net/server.rs` (the `serve` call and its reply); `crates/deep-net/src/server.rs` and
  `crates/deep-net/src/server/masks.rs` (params, snapshot timing, the frame layout); `scripts/proof-change.mjs`
  (`criterionId`).
- The Oracle lane for criterion 2 is another job's, written later; nothing here stands in for it.

## What the base already does, and these tests don't credit

The base's `net.server@1` (#3983, #3984) sends each seated client a full frame at every snapshot: `Out::Snapshot`
carries the whole (masked) state, and `serve`'s peers are ideal in-process connections with no latency, loss or client
logic. It has no `delta_window` param, no snapshot header, no `link` or `drop_snapshots` on a peer, no `watch`, no
per-client rows and no planted `client_replays_acked_inputs`. That is the issue's Proof line. Every test here fails at
the base and none is a guard.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci --ignore-scripts                     # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3985
node node_modules/typescript/bin/tsc -p tests/acceptance/3985/tsconfig.json
```

Each file builds `deep-show` (`full`) with #549's `useBuilds`. Everything runs in process through `deep-show run` on
the test clock: no socket, relay, browser or other host. Each `it` has a 5,400,000 ms timeout. `lane.json` marks
ac2 and ac4 slow: each serves 3,600 steps (ac4 twice).

**Gates.** None of these is a pass. `BLOCKED:` when cargo can't run. There is no timed reading.

## Criteria to tests

IDs are `#3985.` plus the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, with white space
collapsed (`criterionId`), computed from the live issue.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#3985.93a1226f` | `ac1-delta-bytes.test.ts` (1) | The 16-player arena, 360 steps, every peer on an ideal link. Over the idle steps 60–179 (no input) and the low-change steps 180–299 (player 2 walks 1 to 8 m a step), each of the 16 sockets' frame bytes are at most 30% of as many full snapshots, a full snapshot being that socket's baseline frame (`base_step` null), which must carry every player's `tag`. Every frame has a header; each client's rebuilt snapshots of steps 177 and 297 hash to the server's visible state |
| 2 | `#3985.a04f59b2` | `ac2-predict-reconcile.test.ts` (1) | Players 1 and 2 walk (an input every 2nd step) for 3,600 steps, each on its own link of 80 ms RTT and 5% seeded loss (seeds 3985, 3986). Each link drops 3–7% of packets each way, with 30 or more drops followed by 11 quiet steps. At every step 11 or more steps after the last dropped packet (either way), the client's shown position equals the server's exactly; at 200 or more input steps there, the input moves the shown position by its value on the input step itself. Snapshots are never applied backward; every frame has a header and no delta's base is past the window |
| 3 | `#3985.f247f4d7` | `ac3-baseline-resync.test.ts` (1) | Players 1 and 2 walk for 1,200 steps on 80 ms RTT links with no loss; the 20 frames the server sends player 1 from step 600 are dropped. Exactly those 20 are lost; the first frame to reach player 1 after them has `base_step` null; no delta's base is past the window; player 1 stays seated with no code and no `closed_at`; from 11 steps after the last drop its position equals the server's at every step and 50 or more of its rebuilt snapshots hash to the server's visible state; its unacknowledged inputs never pass 64, its and the server's held snapshots never pass `delta_window` (16), and each ends no higher than the most the same match without the drop ever holds |
| 4 | `#3985.2d3d3683` | `ac4-planted-replays-acked.test.ts` (1) | Criterion 2's judgement (`predictionFailures`) passes the shipped program on criterion 2's match, and fails the planted `client_replays_acked_inputs` with a position-convergence failure: a settled step whose shown position is not the server's |

Test count: 4. Criterion 2's Oracle lane is another job's.

## The surface under test

Every row is marked as the issue's own, the design's own, the base's, or this job's choice. The implementer builds
these exactly, or takes a dispute to a blind redraft. All calls go through `deep-show run` (#393's scenario, built by
#549's `scenario`). Steps are server steps at `step_rate`.

### The kind (`fixtures.ts`'s `arenaPiece`)

A 3D scene with a camera, a box, the logic item `walk` reading the slider `move` (−8 to 8, whole numbers), and the
item `server`:

| Field | As written | Whose |
|---|---|---|
| `kind` | `net.server@1` | the base's (#3983) |
| `host`, `max_players`, `step_rate`, `auth`, `auth_timeout`, `join_in_progress` | `https://server.test/3985`, 32, 60, `token`, 5, true | the base's fields; the values this job's |
| `snapshot_rate` | 20, so a snapshot every 3 steps (one snapshot interval = 3 steps) | the base's field; the value this job's |
| `delta_window` | 16: how many snapshots back the server may encode a delta against; a client whose last acknowledged snapshot is older gets a fresh baseline | the issue's ("the delta window"); name and value this job's |
| `visibility` | none: every array is `all` | the base's default |

`requires.modules` is `{scene3d, input, logic, net}` at `^1`. The piece must be `presented` with no error.

### The fixture (`fixtures.ts`)

`walk` is WebAssembly written as bytes, laying its writes in declaration order (also alphabetical) at `writes_at`
4096: `hp` f64 × 16 (100 each), `owner` i32 × 16 (element `i` is player `i + 1`'s), `pos` vec3 × 16 (player `p` starts
at `(0, 0, 10·(p − 1))`), `tag` f64 × 16 (player `p`'s is 8·10¹² + p·10⁶, a 13-digit value that can't occur by
chance). Each step it adds each `move` entry's value to its player's `pos.x`, in read order; nothing else changes. So
with no input the state is idle, and a walking player changes one element a step. Each walking player sends
`move = 1 + ⌊k / 2⌋ mod 8` (always 1 to 8, never 0) at its input steps `k`.

### The call `serve`, extended (this job's)

```json
{"call": "serve", "doc", "steps", "tokens", "peers", "packets": [], "visible_at": [], "watch": "walk.pos"}
```

The base's call and its peers (`{peer, token, auth_at, join_step, plays}`, peer `n` seated as player `n`), with these
additions:

| Field | What | Whose |
|---|---|---|
| `peers[].link` | `{rtt_ms, loss, seed}`: the connection's round trip, split evenly each way, and the chance that each packet in either direction is dropped, drawn from a generator seeded by `seed` so a run repeats. With no `link` the connection is ideal: no delay, no loss | the issue's (RTT, seeded loss); the shape this job's |
| `peers[].drop_snapshots` | `{from, count}`: the server's next `count` frames to this peer at or after step `from` are dropped on the link, in a row | the issue's (dropped snapshots); the shape this job's |
| `watch` | the logic array, `<item>.<array>`, whose element a client's own player owns (`<item>.owner[i] == player`, #3984's rule) is the player's position that each client row reports | this job's |

Every client in `serve` predicts: it runs the piece's own sandboxed logic over its rebuilt state, applies its own
inputs at their steps at once, and reconciles on each authoritative snapshot by restarting from it and re-applying
the inputs after the snapshot's `acked_input_step` in step order (the issue's Scope). The server applies a client's
input at the step it is stamped with when it arrives in time (the design's: entries enter at their step, never by
arrival), so a client runs ahead of the server by its link's latency.

Each peer view in the reply keeps the base's fields (`player`, `code`, `closed_at`, `received`, `baseline`, `spawns`,
`visible`) and gains or changes:

| Field | What | Whose |
|---|---|---|
| `wire: [{step, bytes, lost, header}]` | every frame the server serialized onto this peer's connection, in order, `bytes` as base64 (the base's), `lost: true` when the link dropped it (this job's) | the base's (#3984) and this job's |
| `wire[].header` | `{step, base_step, acked_input_step, delta_bytes}` as the frame's own header reads: `base_step` the snapshot step the delta is against, `null` for a full baseline; `acked_input_step` the client's last input step the frame's state includes, `null` before any; `delta_bytes` the frame's payload size in bytes | the issue's fields; reported per frame this job's |
| `up: [{step, lost}]` | every packet this client sent the server, by the client step it was sent at, `lost: true` when the link dropped it | this job's |
| `client: [{step, pos, server_pos, snapshot, unacked, held, server_held}]` | one row for each step from the client's seating to the last step: `pos` its player's `watch` element as the client shows it at its step `step` (predicted); `server_pos` the same element in the server's state after running step `step`; `snapshot` `{step, hash}` the newest snapshot the client has applied by then, and the SHA-256 of its rebuilt state as the server's `visible` hashes it (the masks body, #3984); `unacked` its unacknowledged-input buffer's length; `held` how many past snapshots it keeps to decode deltas; `server_held` how many of this peer's past snapshots the server keeps as delta bases | this job's |

The reply's top-level `visible` (the base's) gives the server's visible-state hash at each `visible_at` step.

### Planted twin

| Name | Criterion | The wrong program | Whose |
|---|---|---|---|
| `client_replays_acked_inputs` | 4 | a client that ignores `acked_input_step` when it reconciles, re-applying inputs the snapshot already includes | name this job's, program the issue's |

It is reached only through the scenario's `planted` and changes nothing else.

## Readings these tests take

- **"Delta-compressed outbound bytes per client … at least 70% smaller than full snapshots."** Per socket and per
  interval: the bytes of the frames whose step falls in it, over (their count × the bytes of that socket's baseline
  frame). At most 0.30. The baseline must carry all 16 `tag` values, so it is the full state; the rebuilt-state
  hashes at 177 and 297 make sure the deltas carry the change (an empty frame fails them).
- **"Show immediately on the input step via prediction."** Where the client has settled (below), an input at step k
  moves the shown `pos.x` from step k − 1 to step k by exactly its value.
- **"Reconcile to exact server positions within 2 snapshot intervals after every dropped packet."** A client can see
  a loss no sooner than one round trip after it, so the clock starts then: settled means 11 or more steps after the
  last dropped packet in either direction, 11 = ⌈80 ms × 60 Hz⌉ (5 steps of RTT) + 2 snapshot intervals (6 steps).
  At every settled step the shown position equals the server's exactly, with `===`. The loss must really be about 5%
  each way (3–7%), with 30 or more isolated drops, so a link that drops nothing fails.
- **"Automatic baseline resync."** The first frame to reach the client after the 20 dropped ones has `base_step`
  null; 20 snapshots exceed the 16-snapshot window, and no frame ever encodes against a base older than 16 × 3 steps.
- **"Without disconnecting or leaking memory."** No `code`, no `closed_at`, rows to the end; the unacknowledged-input
  buffer stays at most 64 (30 inputs fall in the 60 dropped steps); held snapshots on either side stay within the
  window; each ends no higher than the match without the drop ever holds.
- **Fields' "never apply out-of-order snapshots backward."** A client's `snapshot.step` never decreases across its
  rows (checked in criterion 2's judgement).

## Not tested

Reordered or jittered packets (the link here only delays and drops, so "backward" is checked only as stated above),
deltas under #3984's visibility masks, a client joining in progress under deltas, `server_replay` of a lossy match,
snapshot rates other than 20, compression of the full baseline itself, live sockets, the web player.

## What the implementer adds outside this folder

The `delta_window` param, delta encoding with the header, the per-peer `link` and `drop_snapshots`, the in-process
predicting client with `watch` and its `client` rows, `lost` on `wire`, `up`, and the planted name.
