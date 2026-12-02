# #3983's oracle lane: Godot's multiplayer tests held to our server

Written by a blind job from issue #3983 (`.oracle-input/issue-3983.md`), its oracle map (`.oracle-input/oracle-3983.md`),
the two upstream files the map vendors for criteria 1 and 2, AGENTS.md, the design sections
`node scripts/design-section.mjs --issue 3983` prints, and the base commit `762da65bf`. No implementation of #3983
was seen: no other worktree, no `feat/3983*` branch, no PR #4286. The shape follows `tests/acceptance/160/oracle/`.

These tests reuse the parent suite's proof surface unchanged (`../README.md`, The surface under test; `../helpers.ts`;
`../fixtures.ts`): `deep-show run` with the call `serve` and its `peers`, `packets` and `fields`, and the reply's
`peers`, `rejected`, `hashes`, `record` and `end_state_hash`. They add no call, option, field or planted value, and
change no parent file. The tests read no vendored file. `vendor/` holds `test_scene_multiplayer.h` unchanged.
`test_multiplayer_spawner.h` is not vendored: its scene-file lines name a product this project only studied, so the
public-text lane (`scripts/public-text.mjs`, #1329) refuses it. It is named by its pinned upstream URL,
https://github.com/godotengine/godot/blob/ed1daf0bf001b61586d9930840f2f1394092c079/modules/multiplayer/tests/test_multiplayer_spawner.h,
SHA-256 `e69894ec8c07c502463a25e6491cde64cf054f7fd807f940476b7d9c0560dee3` (`vendor/NOTICE.md`). Each test feeds our binary a match built from an upstream SUBCASE and checks the server's
answer against the upstream expectation, read in our terms below. The map's rule: a linked test counts only when it
runs against our output and rejects a wrong program, so each test also runs a twin, a scripted input that should
change the answer, and asserts that the same judgement fails it.

## Run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci                                      # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 20 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3983/oracle
node node_modules/typescript/bin/tsc -p tests/acceptance/3983/tsconfig.json
rm -rf tests/acceptance/3983/oracle/node_modules
```

Each file builds `deep-show` (`full`) once with #549's `useBuilds` and runs everything in process through
`deep-show run`, with no socket, relay or browser. Each `it` has the parent's 5,400,000 ms timeout. The parent
`tsconfig.json` includes `./**/*.ts`, so these files type-check with it, and no `tsconfig.json` is added here. Vitest's
default include also picks them up in the parent's own `--root tests/acceptance/3983` run. A run leaves Vitest's
cache in `oracle/node_modules/.vite`; delete it.

## Criteria to upstream subcases to tests

IDs are the parent's (`../helpers.ts`'s `AC`). Steps are server steps at 60 Hz. Peers 1 and 2 are honest
(`honestPeer`) in every test.

| AC | Upstream (file › TEST_CASE › SUBCASE) | Test | What it asserts | Wrong program shown failing |
|---|---|---|---|---|
| 1 | scene_multiplayer › Send Authentication › Is properly sent; Complete Authentication › Is properly completed | `scene-multiplayer.test.ts` 1 | Peer 3 connects at 0 and sends the token at 2 s: it is seated as player 3, receives state, and nothing before step 120. Peer 4 connects and never authenticates: it is still pending at step 240 (inside the 5 s timeout), with no code, no seat and nothing received | Twin: peer 4, judged as peer 3 is (`admittedFromFailures`), must fail. A server that sends state to every connected peer gives peer 4 messages and fails the pending check |
| 1 | scene_multiplayer › Send Authentication › peer_authentication_failed is emitted when a peer is deleted before authentication is completed | `scene-multiplayer.test.ts` 2 | Peer 3 connects at 0 and leaves at step 60 without authenticating: it closes `net.auth_failed` by step 60, receives nothing, isn't seated or in `record.joins`, and the server's hashes equal the honest-only run's | Twin: the same peer sends the token at 0 before leaving, so it is seated and receives state, and the same judgement must fail it. "Failed" is read as `net.auth_failed`, the issue's code for an unauthenticated peer |
| 1 | scene_multiplayer › Send Authentication › peer_authentication_failed is emitted when authentication timeout (two peers) | `scene-multiplayer.test.ts` 3 | With `auth_timeout: 1`, peers 3 and 4 connect at steps 0 and 30 and never authenticate: both close `net.auth_timeout` at 1 s after connecting (±1 step), 3 before 4, neither receiving state. Peer 5, authenticating at 0.5 s, is seated | Twin: peer 5, judged as the timed-out peers are, must fail (`closed with null`). A server that ignores `auth_timeout` (the default 5 s) fails steps 59–61 |
| 1 | scene_multiplayer › Complete Authentication › Fails to send auth or completed for a second time | `scene-multiplayer.test.ts` 4 | Authenticated peer 1 sends a second `{type: "auth", token}` packet at step 120: it is in `rejected`, peer 1 stays player 1 and open, `record.joins` and client 2's spawns of player 1 don't change, and the server's hashes equal the run without it | Twin: peer 1 sends its own input at step 120 instead; it is legal and changes the state, so `hashChangeFailures` must fail it (the state comparison sees a packet's effect) |
| 2 | multiplayer_spawner › Spawn › Spawns a node, track it and add it to spawn node; Instantiate custom › Instantiates a node properly | `multiplayer-spawner.test.ts` 1 | Peer 3 joins a 2-player match at step 120: seated as player 3, spawned once on clients 1 and 2 within 60 steps, both open | Twin: peer 3 connects with no token, and no client may spawn it; the same judgement must fail it (`client 1 spawned player 3 []`) |
| 2 | multiplayer_spawner › Spawn › Spawns multiple nodes properly if there is no spawn limit; Instantiate custom › Instantiates multiple nodes properly if there is no spawn limit | `multiplayer-spawner.test.ts` 2 | Players 3, 4 and 5 join at steps 60, 120 and 180: each is seated as its number and spawned once, within 60 steps, on every client with a lower number, and `record.joins` lists 3, 4, 5 in that order (Godot's child order) | No twin of its own: the base (no `serve`) fails it, and test 1's twin shows the spawn check rejects a missing spawn |
| 2 | multiplayer_spawner › Spawn › Fails if spawn limit is reached; Instantiate custom › Fails if spawn limit is reached | `multiplayer-spawner.test.ts` 3 | With `max_players: 2`, peer 3 joining at step 60 closes `net.server_full`, isn't seated, receives nothing, spawns on neither client and isn't in `record.joins`; peers 1 and 2 stay seated | Twin: `max_players: 3`, where peer 3 is seated, and the same judgement must fail it (`closed with null, not net.server_full`) |

Test count: 7 (4 for criterion 1, 3 for criterion 2). The planted `server_trusts_client_positions` is not used: it
reaches only `position` packets, which these subcases don't send. The parent's `ac4-planted-teleport.test.ts` uses it.

Criterion 2's player 17 at step 600 in a 16-player match, its baseline snapshot and the visible state at 660 are the
parent's `ac2-join-in-progress.test.ts`. Godot's spawner tests have no snapshot, so this lane ports only
"spawns cleanly on existing clients". Criterion 1's spoofed `player_id` and forged position are the parent's
`ac1-auth.test.ts`. Godot's auth tests carry neither.

## What doesn't port, and why

From `test_scene_multiplayer.h`:

- **Defaults**, and **SceneTree has a OfflineMultiplayerPeer by default**: Godot's API defaults (offline peer,
  unique ID 1, root path, relay flag, packet size limits). `net.server@1`'s defaults (`step_rate` 60,
  `snapshot_rate` 20, `auth_timeout` 5, `join_in_progress` true) are the issue's fields. The parent's fixture
  writes them explicitly, and no test here reads a default.
- **Object configuration add/remove** (invalid parameter, root path set/unset, add/remove a spawner or synchronizer)
  and **Root Path** (set, empty, relative): Godot node-path and scene-tree registration. A piece has no node paths,
  and its document, not a runtime call, declares the server.
- **Send Authentication › Fails when there is no MultiplayerPeer configured** and **Complete Authentication › Fails
  when there is no MultiplayerPeer configured**: the server is the transport, so `serve` with no server can't happen.
  A document without a `net.server@1` item isn't served, and that is a check, not a criterion.
- **Send Authentication › Fails when the peer to send the auth is not pending** and **Complete Authentication ›
  Fails when the peer to complete the auth is not pending**: in Godot, the server calls `send_auth`/`complete_auth`
  on a peer ID that never connected. In ours, auth packets come only from a connection, so a "peer that isn't
  pending" is either not connected (nothing to send from) or already authenticated (test 4).
- **Complete Authentication's auth callback**: Godot's custom callback is replaced by `auth: token` and the host's
  `tokens`. `auth: none` is out of the parent's scope (`../README.md`, Not tested) and isn't ported here.

From `test_multiplayer_spawner.h`:

- **Defaults**, **Spawn Path warning**, **Spawn node** (four subcases) and **Spawnable scene** (Add one, Add one with
  a valid spawn path, Add multiple, Clear): spawn paths, scene lists and `child_entered_tree` signal wiring. Our
  server spawns players, not scenes chosen from a list, and the piece's document fixes what a player is.
- **Instantiate custom › Fails if spawn function is not set**, **Fails when spawn function fails**, **Fails when
  spawn function not returns a node**, and **Spawn › Fails if spawn function is not set**, **Fails if spawn node
  cannot be found**, **Fails when instantiate_custom not returns a node**: a user spawn function's errors. The
  piece's sandboxed logic has no spawn function; a trap in it is #549's faulted match, not this issue's.
- **Spawn › Fails because is not inside tree**: a scene-tree precondition with no counterpart.
- The map's "despawning": the upstream file has no despawn subcase. A player leaving is the parent's
  `ac3-replay-budget.test.ts`'s `record.leaves`.

## Readings where the inputs leave a choice

1. **"Authenticating" is pending**: connected, not seated, nothing received, no code. Godot's
   `get_authenticating_peer_ids` has no counterpart in the reply, so pending is read from the peer's view.
2. **"Deleted before authentication" is `leave_step`** with no token. Its code is `net.auth_failed`, the issue's code
   for an unauthenticated peer, closed by its leave step.
3. **Godot's 0.01 s timeout is 1 s here**, a whole number of steps, set through the issue's `auth_timeout` field. A
   peer closes at its connect step plus 60, within one step either way.
4. **A second authentication is a raw `{type: "auth", token}` packet** through `serve`'s `packets`, the parent's raw
   client-packet surface. Its `type` is this job's, since the parent names only `input` and `position`. A server
   that refuses the packet shape outright still puts it in `rejected`, which is what the test reads.
5. **Spawn limit is `max_players`**; Godot's `spawn_limit` of 1 is `max_players: 2` beside the two honest peers.
6. **"Spawned once"** is the parent's reading: exactly one entry for the player in a client's `spawns`, within 60
   steps of its join.

## Base failure

`BASE-FAILURE.txt`.
