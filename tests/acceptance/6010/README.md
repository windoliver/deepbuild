# Acceptance tests for #6010: `net.server@1` played live, a host process you run and its clients in the app and the web player

Written first, blind, from issue #6010 (its Scope, Fields, Design line, eight acceptance criteria and Proof line), the
design sections `node scripts/design-section.mjs --issue 6010` prints (Authoritative server; Net: authoritative server
`net.server@1`; Net: relay and Join; Seam and backend; Export: web player), and the base commit `5ab7da9d3b`, by a job
that never saw an implementation. No other worktree, branch, pull request or session was read. The implementer doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue, and at the base for surfaces only: AGENTS.md; `tests/acceptance/3983`, `3984`, `3985` (the `serve` and
  `server_replay` calls, the arena and the 4-player secret-hand fixtures, the frame and its header,
  `client_replays_acked_inputs`); `549` (`useBuilds`, `scenario`, `Script`, `play_match`, `state.join`, `sockets`,
  `exportBundle`, `serve(root)`, `Chrome`, `pinOf`, `startDoor`, `strayFailures`, `socketsReached`,
  `credentialFailures`); `277`, `278` (several web copies in Chrome); `281` (`joinButton`, `overLoad`, `inconclusive`,
  `ac8-taste.test.ts`); `309`, `4374` (the throwaway certificate, `startRelay`'s `{"listening"}` line, processes stopped
  by PID); `crates/deep-net/src/server.rs` and `server/delta.rs` (the frame layout, `replay`'s order);
  `crates/deep-show/src/net/server.rs` (`serve`, `server_replay`, `visible`); `scripts/proof-change.mjs` (`criterionId`).

## What the base already does, and these tests don't credit

The base's `net.server@1` (#3948, #3983–#3985) is stepped only by deep-show's in-process `serve` over a simulated link,
and `server_replay` steps a record offline. There is no `deep-net-host` binary, no process that listens for a client,
no `host_clients` call, and neither the app nor the web player joins a host: a `net.server@1` piece shows no Join
prompt. Every test here fails at the base (most at their first step, the `deep-net-host` build); none is a guard.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci --ignore-scripts                      # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6010 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6010/tsconfig.json
```

Each file but `ac8-taste.test.ts` builds a release `deep-net-host` (`cargo build --locked --release --bin
deep-net-host`, copied out of `target/release`) and `deep-show` (`full`, debug) with #549's `useBuilds`. Every
host, door, shaper, `deep-show` and Chrome a test starts runs on 127.0.0.1 and is stopped by its own PID (Chrome by its
process group). Each `it` has a 5,400,000 ms timeout. `lane.json` runs the folder alone.

**Gates.** None of these is a pass. `BLOCKED:` when cargo, openssl or a Chrome with WebGPU can't run. `INCONCLUSIVE:`
when criterion 5's clock reading misses while the 1-minute load is above the core count (#281's `overLoad`), or a live
phase doesn't end within its time on such a machine (#549's `gaveUp`); a refused or crossed frame, a leak, a hash that
differs or a missing line is a failure whatever the load. Criterion 5's reading always prints with its load
(`AC5 reading: …`). Criterion 8 is INCONCLUSIVE until a taste call on the attached pictures is recorded.

## Criteria to tests

IDs are `#6010.` plus the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#6010.6b67030d` | `ac1-sixteen-copies.test.ts` (2) | One host, 16 tokens. One app copy, three web copies (one headless Chrome each) and twelve scripted clients (three `deep-show run`s of four) join over loopback, each plays 3,600 steps from its seat and leaves. The record has 16 joins (16 players) and at least 3,600 steps; `server_replay` of it ends at its `end_state_hash`, and its `visible` equals the host's at every step; each copy's last snapshot `{step, hash}` equals the host's `visible` at that step, at least 3,600 − 3 steps after its seat. Twin: with the twelve scripted clients for 600 steps, the shipped host passes the replay judgement and `--planted host_orders_by_arrival` fails it, naming the first step |
| 2 | `#6010.e2f889bd` | `ac2-token.test.ts` (2) | Two app copies through a recording door, one with no token and one with a token the host doesn't hold: each `play_match` answers `refused` `net.auth_failed`, the prompt after it is `refused` and its text names `net.auth_failed`, and the host sent no binary message on either connection. A web copy behind the door: the token is in no request the page's server or the browser logged and no request head at the door, and on the copy's host connection it is in the first message after Join and in no other. Twin: the bundle exported under `planted: page_puts_token_in_query` fails that judgement, naming the request |
| 3 | `#6010.7598d168` | `ac3-captured-leaks.test.ts` (2) | #3984's 4-player secret-hand piece, four scripted clients through a recording door for 1,000 steps. `visibility_leak` on the frames the door captured on each connection gives `PASS` with 0 failures, and #3984's `secretHandFailures` reads the same bytes: no other player's card on player 1's socket, its own there. Twin: `--planted host_strips_after_serializing` fails, naming the player, `hand.cards` and the index |
| 4 | `#6010.d446769e` | `ac4-shaped-link.test.ts` (2) | The app's copy alone behind the shaper (80 ms round trip, 5% seeded loss each way, seed 6010), walking every 2nd step for 3,600 steps. The shaper drops 3–7% of each way's data messages, 30 or more each way. At every settled step (11 or more steps after the last drop's step), 1,000 or more of them, the copy's `visible` equals the host's, and at 200 or more of its entry steps there, `pos.x` moves by the entry's value on the entry's step. Twin: the same with the base's `planted: client_replays_acked_inputs` (#3985) fails, naming a settled step |
| 5 | `#6010.9d8ab2d8` | `ac5-clock.test.ts` (2) | 16 scripted clients (four `deep-show run`s of four), 3,600 steps each. Every step line's `start_us` is within 16,700 µs of (k − k₀) × 1,000,000 / 60 after the first line's, printed with the 1-minute load. Twin: `--planted host_sleeps_fixed_16ms` under the same clients fails, naming the first step out of time |
| 6 | `#6010.bfa1d665` | `ac6-join-in-progress.test.ts` (1) | Through a recording door: three scripted clients from the start, a fourth with `join_step: 600`, and one web copy. The fourth's first message from the host is a baseline (`base_step` −1) at its admission step k, 600 ≤ k ≤ 606, its `first_snapshot` equals the host's `visible` at k, and the record's joins hold it at k. On every other connection no frame before k seats it and every frame after k does. The web copy's tab is closed once it has a snapshot past step 900: the record's leaves hold its player at a step L with s ≤ L ≤ s + 6, s the last frame step the door carried to it |
| 7 | `#6010.58cf475d` | `ac7-clean-profile.test.ts` (2) | A fresh Chrome profile: before Join (ready, then 5 s more) the page reached no socket and no host but the bundle's origin, by the browser's and the page-side logs; after a person's click on Join it reached only the host the document names, with no cookie or credential, and was seated. Twin: the bundle exported under `planted: player_connects_at_load` fails the before-Join judgement, naming the host |
| 8 | `#6010.59d8518f` | `ac8-taste.test.ts` (1) | `docs/evidence/6010/media.json` lists `join-prompt.png`, `join-refused.png` and `four-copies.png`, and `TASTE.json` here records one call on exactly those hashes; with no call, or one on other pictures, INCONCLUSIVE, never PASS |

Test count: 14.

## Surfaces it reads

Each row is marked as the issue's, the design's, the base's, or this job's choice. The implementer builds these
exactly, or takes a dispute to a blind redraft.

### The host

| Surface | As fixed | Whose |
|---|---|---|
| Binary | `deep-net-host`, a release binary in the workspace beside `deep-relay`, built by `cargo build --locked --release --bin deep-net-host` | the issue's name; the command this job's |
| Command line | `deep-net-host --bundle <dir> --listen 127.0.0.1:<port> --cert <pem> --key <pem> --tokens <file>` | the issue's |
| `--planted <name>` | reaches a planted host (Planted programs), as `deep-relay --planted` does; nothing else changes | the base's flag form; the names this job's |
| `--bundle` | a directory `deep-show`'s web export wrote (#549's `exportBundle`: `export` with `video.codec: web`) | the issue's |
| `--listen` | the test picks a free port first, since the document names the host before the bundle exists | the issue's flag |
| `--cert`, `--key` | #309's throwaway P-256 certificate for IP 127.0.0.1 and its key | the base's |
| `--tokens <file>` | one token per line, `\n` after each, no blank line. The tests' tokens are `deep6010-token-<nn>` | the format and tokens this job's |
| stdout, first line | `{"listening": "127.0.0.1:<port>"}`, as `deep-relay` prints | the base's |
| stdout, one line per token | `{"link": "<url>"}`, in the tokens file's order, before the first step. The tests read only that `token=<t>` is in the part after `#` and `<t>` nowhere before it | the issue's link; the line this job's |
| stdout, one line per step | `{"step": k, "start_us": t, "visible": h}`: `t` the host's own monotonic clock in µs when step k began (only differences are read), `h` the SHA-256 (64 hex) of the masks body of its full state after step k, as the base's `serve` hashes `visible` | this job's |
| stdout, last line | `{"record": {steps, track, joins, leaves, end_state_hash}}` once the match has ended, then exit 0 | the design's record; the base's shape (`serve`'s `record`); the line this job's |
| When the match ends | when every client it admitted has left, after at least one was admitted. When it starts stepping is the implementer's | this job's |
| Transport | WebSocket over https with the relay's handshake and framer (#4374). Each snapshot is one binary message holding one frame in the base's layout (`delta::frame`): `step` i64 LE at 0, `base_step` i64 at 8 (−1 for a baseline), `acked_input_step` i64 at 16, `delta_bytes` u32 at 24, then a u8 count and that many seated players, then the payload. The host sends a client no binary message but snapshots | the issue's (frames as #3984 and #3985 frame them); one frame a message this job's |
| A client's first message | one text message, a JSON object with `token` (a string, or null for none) and `runtime_digest` | the issue's |
| Seats | the record's `joins` and `leaves` are `[{player, step}]`; `track` entries are the base's `{t, player, control, value, …}` | the design's |

### `deep-show` calls and members (all through `deep-show run`, #549's `scenario`)

| Surface | As fixed | Whose |
|---|---|---|
| `relay_ca` | the scenario key naming the PEM authority a copy trusts beside the platform's; every app copy and scripted client gets the throwaway authority | the base's |
| `docs.<id>.link` | the link an app copy opened the piece through: `<origin>/index.html#token=<t>`. An app copy with no token is given no link | the base's key (#549); the value the issue's link |
| `scope` → `state.join` | #549's prompt `{state, relay, text, button}` for a `net.server@1` piece: `relay` the host's `host:port` as the item names it, `text` naming it, `state` `open` or `refused`; after a refusal `text` names the code | the base's shape; the issue's (names the host, the code) |
| `play_match` | `{call, panel, steps, plays, watch?}` after a person's click on Join: the copy joins the host the item names with the link's token, plays `steps` steps from its seat, sending each of `plays` (`{step, control, value}`, match steps) at its step, then leaves | the base's call (#549); its meaning for a host this job's |
| `play_match` reply | refused: `{code: "refused", refused: <code>}`. Played: `player`, `snapshot: {step, hash}` (its last applied snapshot and the SHA-256 of its rebuilt state as the host hashes `visible`), and with `watch` (`<item>.<array>`, #3985's) `client: [{step, pos, visible}]`, one row per step it showed from its seat: `pos` its own player's element as shown, `visible` the hash of its shown state | the codes the issue's; the fields this job's |
| `host_clients` | `{call, doc, steps, clients: [{token, plays?, join_step?}]}`: scripted clients of the presented doc's host, each its own connection and its own predicting client (`server::client`), over real sockets, in Rust. Each plays `steps` steps from its seat as `play_match` does. A client with `join_step` opens its connection once the call's first client has applied a snapshot of that step or later | this job's |
| `host_clients` reply | `{clients: [{token, player, code, first_snapshot, snapshot}]}` in the asked order: `player` its seat or null, `code` a refusal code or null, `first_snapshot` and `snapshot` `{step, hash}` as `play_match`'s | this job's |
| `server_replay` | the base's call, `{doc, record}`, its reply adding `visible: [{step, hash}]`, one per step replayed, hashed as the host's step lines | the base's call; `visible` this job's |
| `visibility_leak` | `{call, doc, captures: [{player, frames: [<base64>]}]}`: `net.visibility_leak` on the frames as a test captured them on each connection, in order; reply `{check: {kind, verdict, failures: [{player, array_path, index, …}]}}` | the design's check and failure; the call this job's |
| `export` | #549's `exportBundle`, and the same with the scenario's `planted` for a planted page or player | the base's |

### The web player

| Surface | As fixed | Whose |
|---|---|---|
| Its page | the served bundle's `<origin>/index.html#token=<t>`, served by #549's `serve(root)` | the issue's link |
| Prompt and Join | #549's: the element `[data-deep-join]`, state `open` or `refused`, its text naming the host's `host:port`; Join is its first `button`, clicked as the browser's own input | the base's |
| `probe().match` | after Join: `{player, snapshot: {step, hash}}`, as `play_match`'s | the base's member; the fields this job's |
| A tab that leaves | the test closes its page (`Page.close`) or its Chrome | this job's |

### The door and the shaper (test-side, in this folder or #549's)

- **The door** is #549's `startDoor`: it ends TLS with the throwaway certificate, opens its own to the host, and logs
  each connection's request head and every WebSocket message each way. A test that uses it names the door's address
  as the piece's `host`.
- **The shaper** (`helpers.ts`'s `startShaper`) is the same kind of listener for criterion 4: every WebSocket message
  waits 40 ms each way, in order; each data message (text or binary) after the first one each way is dropped with
  probability 0.05, drawn from #549's `rng` seeded 6010 down and 6011 up; control frames pass. A drop's step is the
  newest frame step the shaper has seen from the host, plus 5 (`⌈80 ms × 60 Hz⌉`), so a settled step is 11 or more
  steps after it: 5 + two snapshot intervals of 3, #3985's reading.

### Fixtures (`fixtures.ts`)

- **The arena**: #3985's 16-player walking arena (`walk` reading `move`, `snapshot_rate` 20, `delta_window` 16,
  `auth: token`, `max_players` 32) whose program also keeps `walk.lead` (one f64): each entry, in read order, sets
  `lead = lead × 0.5 + player`. So the state depends on the order entries are applied in, as the criterion 1 twin needs.
  Every scripted client and the app's copy walk every 2nd step with #3985's `moveValue`.
- **The secret hands**: #3984's `cardsPiece()` with its `host` replaced.

## Planted programs

| Name | Reached by | Criterion | The wrong program | Whose |
|---|---|---|---|---|
| `host_orders_by_arrival` | `deep-net-host --planted` | 1 | a host that applies each step's entries in the order they arrived rather than by step, player and seq | name this job's, program the issue's |
| `page_puts_token_in_query` | `export` under the scenario's `planted` | 2 | a bundle whose page puts the link's token in the page's query | name this job's, program the issue's |
| `host_strips_after_serializing` | `deep-net-host --planted` | 3 | a host that serializes each frame first and strips the elements a player may not see afterwards, from what it keeps, not from what it sends | name this job's, program the issue's |
| `client_replays_acked_inputs` | the app's copy, under the scenario's `planted` | 4 | #3985's: a client that re-applies inputs the snapshot already includes | the base's |
| `host_sleeps_fixed_16ms` | `deep-net-host --planted` | 5 | a host that sleeps a fixed 16 ms between steps | name this job's, program the issue's |
| `player_connects_at_load` | `export` under the scenario's `planted` | 7 | a bundle whose player opens its connection to the host at load | name this job's, program the issue's |

Each changes nothing else.

## Readings these tests take

- **"Over real sockets on loopback."** Every copy reaches the host at 127.0.0.1 over TCP and TLS; the scripted clients
  are Rust in `deep-show`, spread over several processes so one doesn't fall behind.
- **"Each client's state after its last snapshot equals the host's at that step."** Its last applied snapshot's hash
  equals the host's `visible` line at that step. For a web copy it is read just before its tab closes.
- **"Fails the replay, naming the first step."** The replay's `visible` and the host's step lines are compared from
  step 0; the first that differs is named.
- **"Before its socket carries one byte of state."** State travels only in binary messages; the door logs none from
  the host on a refused connection.
- **"Admitted at step 600."** The fourth client asks to join once the match reaches step 600; the host admits it at the
  step k its first message arrives, read as 600 ≤ k ≤ 606. The baseline must be of step k exactly.
- **"Within one step length."** 16.7 ms as written, read as 16,700 µs either side.

## Not tested

`--bundle`'s hash refusal, `auth: none` links, `net.auth_timeout`, `net.server_full` and `net.digest_mismatch` live,
the match overlay's host lag, an entry for another player over the network, more than 16 clients.

## What the implementer adds outside this folder

The `deep-net-host` binary and its planted names; the app's and the web player's host client and prompt;
`play_match`'s host meaning, `watch` and `client` rows; the `host_clients` and `visibility_leak` calls; `server_replay`'s
`visible`; the two planted exports; the pictures and `TASTE.json` for criterion 8.
