# #3983's oracle lane, redrafted with behavior names (#5544)

A blind redraft, as `docs/technical-design.md` "Dogfooding" describes, of the two files of `tests/acceptance/3983/oracle/`
for issue #5544's case "#3983 authentication deadlines, admission, spawn order and spawn limits". Every test of each
first-draft file is carried with the same inputs, expected values, tolerances, negative cases, twins in the test and
surface. Only the names change: describe and test titles, run labels and failure-message labels now say what is
checked, and no title, label, variable or message names the upstream product or its classes. The base is main at
`d4164943b0`.

## Criteria

From #3983's "Acceptance criteria" list; the IDs are `scripts/proof-change.mjs` `criterionId` of each line.

- `#3983.5636ed03` (AC1): An unauthenticated peer or one exceeding `auth_timeout` disconnects with `net.auth_failed`/`net.auth_timeout` before receiving any state; a peer spoofing another player's `player_id` or sending a forged position is rejected with zero server state change.
- `#3983.636c2143` (AC2): Player 17 joining a 16-player match at step 600 receives a baseline snapshot matching step 600's visible state and spawns cleanly on existing clients.

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`, the "Wrong programs" bullet and the
"Dogfooding" section of `docs/technical-design.md`, issue #5544's body and issue #3983's body (no comments of either),
the first-draft files `tests/acceptance/3983/oracle/scene-multiplayer.test.ts` and
`tests/acceptance/3983/oracle/multiplayer-spawner.test.ts`, the oracle folder's `README.md`, `lane.json`,
`BASE-FAILURE.txt` and `vendor/NOTICE.md`, the parent suite's `helpers.ts`, `fixtures.ts`, `lane.json` and
`tsconfig.json`, and the shipped source at the base: `crates/deep-net/src/server.rs` and
`crates/deep-show/src/net/server.rs`. `node scripts/design-section.mjs --issue 3983` was not printed: the first draft
fixes every input, so the redraft needed none. Nothing else was read: no PR, no branch for #5544, no other
`*-redraft-5544` folder, no notes folder.

## Files

| First draft | Redraft |
|---|---|
| `tests/acceptance/3983/oracle/scene-multiplayer.test.ts` | `authentication.test.ts` |
| `tests/acceptance/3983/oracle/multiplayer-spawner.test.ts` | `spawning.test.ts` |

Both import the parent suite's `../3983/helpers.ts` and `../3983/fixtures.ts` read-only, as the first draft imported
`../helpers.ts` and `../fixtures.ts`: `serve` through `deep-show run`, `FULL`, `TIMEOUT`, `none`, `failsNaming`,
`hashChangeFailures`, `rejectedFailures`, `RATE` (60), `AUTH_TIMEOUT` (5), `TOKEN`, `honestPeer` and `inputPacket`. The
check helpers in each file (`viewOf`, `getsNoStateFailures`, `admittedFromFailures`, `closedWithFailures`, `joinsOf`,
`spawnedOnceFailures`, `seatedFailures`) are the first draft's, unchanged.

## Titles, inputs and expected values

Describe titles. First draft: `${AC[1]} Godot SceneMultiplayer: Send Authentication and Complete Authentication` and
`${AC[2]} Godot MultiplayerSpawner: Spawn`. Redraft: `AC1 #3983.5636ed03 a peer gets no state until it authenticates,
and a peer that leaves unauthenticated, runs past auth_timeout or authenticates twice changes nothing` and
`AC2 #3983.636c2143 a player joining a match in progress spawns once on every existing client, in join order, up to
max_players`. The tags are written literally, no longer through `AC`.

| First-draft test | Redraft test | Shared inputs | Expected |
|---|---|---|---|
| `AC1 #3983.5636ed03 Is properly sent / Is properly completed: a connected peer is pending and gets no state until its token at 2 s admits it, and its twin that never sends one stays pending with nothing` | `AC1 #3983.5636ed03 a peer whose token arrives at 2 s is seated then and gets state only from then, while a peer that never sends one waits inside auth_timeout with no state, no seat and no code, and the waiting peer judged as admitted fails` | 240 steps; honest peers 1, 2; peer 3 `TOKEN`, `auth_at: 2`, `join_step: 0`; peer 4 `token: null`, `join_step: 0` | peer 3 player 3, no code, state received, none before step 120; peer 4 nothing received, no seat, no code; peer 4 judged as admitted fails naming `peer 4 (is seated as player null\|received no state)` |
| `AC1 #3983.5636ed03 peer_authentication_failed when a peer is deleted before authentication is completed: a peer leaving at step 60 unauthenticated closes net.auth_failed with no state, no seat and no server state change, where its twin that authenticated first was seated` | `AC1 #3983.5636ed03 a peer leaving at step 60 before it authenticates closes net.auth_failed with no state, no seat, no join and no server state change, where a peer that authenticated before leaving fails the same judgement` | 240 steps; control honest 1, 2; peer 3 `token: null`, `join_step: 0`, `leave_step: 60`; twin peer 3 `TOKEN`, `auth_at: 0`, `leave_step: 60` | `net.auth_failed` closed between steps 0 and 60, nothing received, no seat, no join of 3, hashes and `end_state_hash` equal the control's; the twin fails naming `peer 3 (closed with\|received\|was seated)` |
| `AC1 #3983.5636ed03 peer_authentication_failed when authentication times out: two peers connecting at steps 0 and 30 that never authenticate under auth_timeout 1 s both close net.auth_timeout at 1 s, in that order, with no state, while one authenticating at 0.5 s is seated` | `AC1 #3983.5636ed03 under auth_timeout 1 s two peers connecting at steps 0 and 30 that never authenticate both close net.auth_timeout 1 s after connecting, in that order, with no state, while a peer authenticating at 0.5 s is seated and fails the timeout judgement` | 240 steps; `auth_timeout: 1`; honest 1, 2; peer 3 `token: null` at 0; peer 4 `token: null` at 30; peer 5 `TOKEN`, `auth_at: 0.5` at 0 | peer 3 `net.auth_timeout` at steps 59–61, peer 4 at 89–91, 3 before 4, neither receives state; peer 5 seated from step 30; peer 5 judged as timed out fails naming `peer 5 closed with null, not net.auth_timeout` |
| `AC1 #3983.5636ed03 Fails to send auth or complete for a second time: an authenticated peer's second token packet is rejected, re-seats nobody and changes no server state` | `AC1 #3983.5636ed03 an authenticated peer sending its token again at step 120 is rejected, re-seats nobody and changes no server state, while its own input at that step does change the state` | 240 steps; honest 1, 2; packet `{peer: 1, step: 120, packet: {type: 'auth', token: TOKEN}}`; twin `inputPacket(1, 120, 1, 8)` | packet in `rejected`; hashes equal the control's; peer 1 player 1, open; joins of 1 and client 2's spawns of 1 unchanged; the own-input twin fails `hashChangeFailures` naming `state at step\|end_state_hash` |
| `AC2 #3983.636c2143 Spawns a node, track it and add it to spawn node: player 3 joining a 2-player match at step 120 is seated as player 3 and spawned exactly once on both existing clients, and its twin that connects without a token spawns on neither` | `AC2 #3983.636c2143 player 3 joining a 2-player match at step 120 is seated as player 3 and spawned exactly once on both existing clients within 60 steps, while a peer connecting at step 120 without a token spawns on neither and fails the same judgement` | 300 steps; honest 1, 2; `honestPeer(3, 300, {joinStep: 120})`; twin peer 3 `token: null`, `join_step: 120` | peer 3 player 3, open; one spawn of 3 on clients 1 and 2 at steps 120–180; twin: no client spawns 3, and the judgement fails naming `client 1 spawned player 3 []` |
| `AC2 #3983.636c2143 Spawns multiple nodes properly if there is no spawn limit: players 3, 4 and 5 joining at steps 60, 120 and 180 each spawn once on every client there before them, and the record lists their joins in that order` | `AC2 #3983.636c2143 players 3, 4 and 5 joining at steps 60, 120 and 180 below the player limit each spawn once on every client there before them, and the record lists their joins in that order` | 300 steps; honest 1, 2; honest 3, 4, 5 joining at 60, 120, 180 | each seated as its number; one spawn within 60 steps on every lower-numbered client; `record.joins` of 3–5 is `[3,4,5]` |
| `AC2 #3983.636c2143 Fails if spawn limit is reached: with max_players 2, peer 3 joining at step 60 closes net.server_full with no state and spawns on no client, where the twin with max_players 3 seats and spawns it` | `AC2 #3983.636c2143 with max_players 2 peer 3 joining at step 60 closes net.server_full with no state and spawns on no client, where with max_players 3 it is seated and fails the same judgement` | 300 steps; honest 1, 2; honest 3 joining at 60; `max_players: 2`; twin `max_players: 3` | peer 3 `net.server_full`, no seat, nothing received, no spawn on 1 or 2, no join; 1 and 2 stay seated; the twin fails naming `peer 3 closed with null, not net.server_full` |

Run labels, first draft to redraft: `Godot auth sent and completed` → `token at 2 s and a peer with none`;
`Godot completed` → `admitted at 2 s`; `Godot pending` → `waiting without a token`; `Godot twin` (test 1) →
`waiting peer judged as admitted`; `Godot honest peers only` → `two honest peers only`; `Godot leaves before auth` →
`leaves before authenticating`; `Godot authenticates then leaves` → `authenticates then leaves`; `Godot twin` (test 2)
→ `authenticated before leaving`; `Godot auth timeout` → `auth_timeout 1 s`; `Godot first timeout` → `first peer past
the deadline`; `Godot second timeout` → `second peer past the deadline`; `Godot inside the timeout` → `authenticated
inside the deadline`; `Godot timeouts` → `deadline order`; `Godot twin` (test 3) → `peer inside the deadline judged as
timed out`; `Godot one auth` → `one authentication`; `Godot second auth` → `second token packet`; `Godot own input
instead` and `Godot twin` (test 4) → `own input instead`; `Godot one spawn` → `one join at step 120`; `Godot
unauthenticated join` and `Godot twin` (spawner test 1) → `join without a token`; `Godot many spawns` → `three joins
at steps 60, 120 and 180` (the serve call) and `three joins` (its failures); `Godot spawn limit` → `join past
max_players 2`; `Godot under the limit` and `Godot twin` (spawner test 3) → `join under max_players 3`. A `serve`
call's label starts that call's own failure messages, and a judgement's label starts its failures, so where a run and
its judgement share a label the messages agree. No fixture or document ID changed: the server document stays the
parent's `DOC.server`.

## Attribution

The cases are ported from godotengine/godot at commit `ed1daf0bf001b61586d9930840f2f1394092c079`, MIT license, as the
first draft records in `tests/acceptance/3983/oracle/README.md` and `tests/acceptance/3983/oracle/vendor/NOTICE.md`.
The vendored file stays where it is, unchanged; this folder vendors nothing and reads no vendored file.

- `modules/multiplayer/tests/test_scene_multiplayer.h`
  (https://github.com/godotengine/godot/blob/ed1daf0bf001b61586d9930840f2f1394092c079/modules/multiplayer/tests/test_scene_multiplayer.h),
  vendored by the first draft at
  `tests/acceptance/3983/oracle/vendor/godot-ed1daf0bf0/modules/multiplayer/tests/test_scene_multiplayer.h`, MIT
  license header kept upstream's. Ported into `authentication.test.ts`:
  - test 1: TEST_CASE Send Authentication › SUBCASE "Is properly sent"; Complete Authentication › "Is properly completed".
  - test 2: Send Authentication › "peer_authentication_failed is emitted when a peer is deleted before authentication is completed".
  - test 3: Send Authentication › "peer_authentication_failed is emitted when authentication timeout (two peers)".
  - test 4: Complete Authentication › "Fails to send auth or completed for a second time".
- `modules/multiplayer/tests/test_multiplayer_spawner.h`
  (https://github.com/godotengine/godot/blob/ed1daf0bf001b61586d9930840f2f1394092c079/modules/multiplayer/tests/test_multiplayer_spawner.h,
  SHA-256 `e69894ec8c07c502463a25e6491cde64cf054f7fd807f940476b7d9c0560dee3`), not vendored (the public-text lane,
  `scripts/public-text.mjs`, #1329, refuses its scene-file lines), MIT. Ported into `spawning.test.ts`:
  - test 1: Spawn › "Spawns a node, track it and add it to spawn node"; Instantiate custom › "Instantiates a node properly".
  - test 2: Spawn › "Spawns multiple nodes properly if there is no spawn limit"; Instantiate custom › "Instantiates multiple nodes properly if there is no spawn limit".
  - test 3: Spawn › "Fails if spawn limit is reached"; Instantiate custom › "Fails if spawn limit is reached".

The first draft's readings of those subcases in our terms (pending, `leave_step` as deletion, 1 s for the upstream
0.01 s timeout, a raw `{type: "auth", token}` packet as a second authentication, `max_players` as the spawn limit,
"spawned once") are its README's, "Readings where the inputs leave a choice", and are kept unchanged.

## Required literals

None in the test files. Every literal a test feeds or matches (`net.auth_failed`, `net.auth_timeout`,
`net.server_full`, `auth_timeout`, `max_players`, the `{type: 'auth', token}` packet, the `failsNaming` patterns) is
the first draft's and names a behavior, not a product. The upstream repository, commit, file paths, test names,
SHA-256 and vendor path above are attribution records, kept exactly, and are not test inputs.

## Twins

`twins.json` maps each criterion to its twins; each `twins/<twin>/lines.json` edits `crates/deep-net/src/server.rs`
at one place on the base.

| Twin | Change | Fails (redraft) | Why | Should also fail (first draft) |
|---|---|---|---|---|
| `auth-deadline-halved` | `auth_timeout` becomes half the field's seconds | `authentication.test.ts` tests 1 and 3 | default 5 s becomes 150 steps, so peer 4 closes `net.auth_timeout` at step 150 inside its 5 s; `auth_timeout: 1` becomes 30 steps, so peers 3 and 4 close at steps 30 and 60, outside 59–61 and 89–91 | `scene-multiplayer.test.ts` tests 1 and 3 |
| `unauthenticated-leave-closes-quietly` | a waiting connection that leaves closes with no code | `authentication.test.ts` test 2 | peer 3 closes with `null`, not `net.auth_failed`, and no close step | `scene-multiplayer.test.ts` test 2 |
| `second-token-ignored` | a seated connection's packet carrying `token` is dropped without a refusal | `authentication.test.ts` test 4 | the second token packet is not in `rejected` | `scene-multiplayer.test.ts` test 4 |
| `no-join-in-progress` | a hello after step 0 is refused whatever `join_in_progress` says | `spawning.test.ts` tests 1 and 2 | players joining at 60, 120 and 180 close `net.server_full`, unseated and spawned nowhere | `multiplayer-spawner.test.ts` tests 1 and 2 |
| `player-limit-off-by-one` | the seat check admits one player past `max_players` | `spawning.test.ts` test 3 | with `max_players: 2` peer 3 is seated, so it closes with `null`, not `net.server_full` | `multiplayer-spawner.test.ts` test 3 |

The twins written in the tests themselves (peer 4 judged as admitted, the peer that authenticated before leaving, peer
5 judged as timed out, the own-input packet, the join without a token, `max_players: 3`) are the first draft's, kept
exactly.

## How to run

As the parent oracle lane runs, on a machine with the Rust toolchain:

```sh
npm ci --no-audit --no-fund --ignore-scripts
node node_modules/typescript/bin/tsc -p tests/acceptance/3983-redraft-5544/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 20 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3983-redraft-5544
rm -rf tests/acceptance/3983-redraft-5544/node_modules
```

Each file builds `deep-show` (`full`) once through #549's `useBuilds` and serves every match in process through
`deep-show run`; each test has the parent's 5,400,000 ms timeout. A twin runs the same command in a checkout with its
`lines.json` laid over the base, as the proof lane's `scripts/proof-runs.mjs` does. `lane.json` runs the folder alone
(binary: a cargo build).

## Not run

Here only `tsc` on this folder (clean), `scripts/twins-lint.mjs`, `scripts/comment-ratchet.mjs`,
`scripts/glossary-lint.mjs` and `scripts/wait-ratchet.mjs` (none names this folder), and a check that each twin's
`find` lines match once in the base, ran. The tests themselves, their cargo build and every twin run were not run:
the parent session runs them under the machine's queue.
