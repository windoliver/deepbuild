# #3985's oracle lane: the upstream session library's p2p session tests held to our server

Written by a blind job from issue #3985 (`gh issue view 3985 --repo windoliver/deepbuild`), its oracle page
(`doneright/oracles/issues/3985.md` on the `doneright` branch of DeepBuildAI/deepbuild), the one upstream file the page
maps to criterion 2, AGENTS.md, the parent suite `tests/acceptance/3985/` and the commit `621f1a1a0` (the base
`c228d141b` plus that parent suite). No implementation of #3985 was seen: no other worktree, branch, stash or pull
request. The shape follows `tests/acceptance/3983/oracle/`.

These tests reuse the parent suite's proof surface unchanged (`../README.md`, The surface under test; `../helpers.ts`;
`../fixtures.ts`): the arena piece, `deep-show run` with the call `serve` and its peers' `link`, `drop_snapshots` and
`plays`, `watch`, and the reply's `wire` (with `lost` and `header`), `up` and `client` rows, and the planted
`client_replays_acked_inputs`. They add no call, option, field or planted value, and change no parent file. The
judgements are the parent's own (`connectedFailures`, `headerFailures`, `convergenceFailures`, `immediacyFailures`),
plus one reading of this lane's for the dropped run (below).

`vendor/` holds the upstream file unchanged (`vendor/NOTICE.md`: gschup/ggrs at
`d8e2cf1e16abe5c761ee6b01bab2888084c5e74c`, MIT OR Apache-2.0, SHA-256 `71d29a51…bc425`). The tests don't read it.
Each test feeds our binary a match built from an upstream test case and checks the server's answer against the
upstream expectation read in our terms. The oracle page's rule: a linked test counts only when it runs against our
output and rejects a wrong program, so each test also runs a twin, the parent's planted
`client_replays_acked_inputs` on the same match, and asserts that the same judgement fails it on position.

## Run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci --ignore-scripts                     # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3985/oracle
node node_modules/typescript/bin/tsc -p tests/acceptance/3985/tsconfig.json
rm -rf tests/acceptance/3985/oracle/node_modules
```

The file builds `deep-show` (`full`) once with #549's `useBuilds` and runs everything in process through
`deep-show run` on the test clock, with no socket, relay or browser. Each `it` has the parent's 5,400,000 ms timeout.
The parent `tsconfig.json` includes `./**/*.ts`, so this file type-checks with it, and no `tsconfig.json` is added
here. Vitest's default include also picks it up in the parent's own `--root tests/acceptance/3985` run. A run leaves
Vitest's cache in `oracle/node_modules/.vite`; delete it.

## Criterion to upstream tests to tests

The ID is the parent's (`../helpers.ts`'s `AC[2]`). Steps are server steps at 60 Hz; a snapshot interval is 3 steps.
Every link is 80 ms RTT (criterion 2's), with no seeded loss: the upstream cases drop nothing at random, and the
parent's `ac2-predict-reconcile.test.ts` already serves criterion 2's 5% loss over 3,600 steps.

| Upstream (file › test) | Test (`p2p-session.test.ts`) | What it asserts | Wrong program shown failing |
|---|---|---|---|
| test_p2p_session.rs › `test_advance_frame_p2p_sessions`; `test_game_state_converges` | 1 | 240 steps. Player 1 sends a changing `move` (1 to 8) at every step 1–238 (upstream `inp: i` each frame); player 2 sends a constant 3 at every step (upstream's constant input, "no mispredictions"). Both stay seated with no code; every frame has a header and no delta's base is past the window; each client has a row at every step 1–239 (upstream: the frame advances each call); each client's shown position equals the server's at every step (upstream: both states equal); its snapshots never go backward; at 200 or more input steps the input moves the shown position by its value on the input step itself | Twin: the same match under `client_replays_acked_inputs`; the same judgement must fail it with a shown position that is not the server's |
| test_p2p_session.rs › `test_lockstep_recovers_after_repeated_stalls` | 2 | 360 steps, both players walking (an input every 2nd step). The server's next 6 frames to player 1 at or after step 120 are dropped (`drop_snapshots`, 6 snapshots, within the 16-snapshot window; upstream spins both sessions without delivering packets). Exactly those 6 frames are lost, in a row; player 1's client has a row at every step (it never stalls); at 4 or more of its input steps from 120 to the last dropped frame's step, where no new snapshot arrives between the step before and the input step, the input moves its shown position by its value (prediction carries it through the outage); it later applies a snapshot newer than the dropped run; and at every step 11 or more steps after the last dropped frame its shown position equals the server's (upstream: both sessions advance again). Player 2, on an undisturbed link, passes test 1's judgement, as does player 1 outside the settle window, with 150 or more shown input steps each | Twin: the same match under `client_replays_acked_inputs`; the same judgement must fail it with a shown position that is not the server's |

Test count: 2, both for criterion 2. Criteria 1, 3 and 4 have no upstream test (the oracle page); they are the
parent's.

## Readings where the inputs leave a choice

1. **A p2p session is a predicting client.** The upstream library is peer-to-peer rollback: each session predicts the
   remote's input and rolls back. Ours is server-authoritative: the client predicts only its own input and the
   server's snapshot is the truth. So upstream's "both sessions agree on the game state" is read as "each client's
   shown position equals the server's", the parent's `convergenceFailures`.
2. **Upstream's `inp: i` per frame** is an input at every step, values from the parent's `walking(…, 1)`
   (`moveValue`, 1 to 8, never 0 so that every input moves the player). Upstream's constant `inp: 0` is a constant 3:
   in our fixture 0 moves nothing, so a constant 0 would show nothing on the input step.
3. **A lockstep stall is a run of dropped snapshots.** Upstream withholds every packet both ways, then lets them
   through. The parent's surface drops in a row only server-to-client frames (`drop_snapshots`); 6 is below the
   parent's criterion 3 run of 20, so the run stays within the delta window and tests recovery, not resync.
   Our client must not stall at all, which is the issue's prediction; that is the outage check.
4. **No new snapshot between two steps** is two client rows with the same `snapshot.step`. Only there can the shown
   move be credited to prediction alone, since a reconcile in between may move the position too.
5. **Settled** is the parent's: 11 or more steps after the last dropped packet (5 steps of RTT and 2 snapshot
   intervals).

## What doesn't port, and why

From `tests/test_p2p_session.rs`:

- **`test_add_more_players`, `test_start_session`, `test_disconnect_player`** and every **`test_builder_*`**: the
  session builder's API (player handles, spectators, `fps`, `max_frames_behind`, `catchup_speed`, desync interval).
  Our seats come from the server's `max_players` and the peers' tokens (#3983), and a leaving player is #3983's.
- **`test_synchronize_p2p_sessions`, `test_synchronizing_events_emitted`**: the p2p handshake states and events.
  Our client is seated by authentication (#3983); there is no synchronizing state in the reply.
- **`test_network_stats_invalid_handles`, `test_network_stats_spectator_handle_does_not_panic`**: a stats API with
  no counterpart in `serve`'s reply.
- **`test_desyncs_detected`, `test_desyncs_and_input_delay_no_panic`,
  `test_desync_detection_with_sparse_saving_no_panic`, `test_desync_detection_off_by_default`**: peers exchanging
  checksums to detect a divergence they can't repair. A server-authoritative client can't stay diverged: each
  snapshot replaces its state. The checksum agreement they rest on is the parent's rebuilt-state hashes (criteria 1
  and 3).
- **`test_set_input_delay_mid_session`, `test_increase_input_delay_does_not_freeze`,
  `test_input_delay_change_with_multiple_local_players`**: a configured input delay changed mid-session. `net.server@1`
  has no input-delay field, a peer's `link` is fixed for the match, and a client has one local player.
- **`test_lockstep_stalls_without_remote_input`, `test_lockstep_wait_helper_stalls_without_remote_input`,
  `test_lockstep_advances_with_zero_latency_zero_delay`, `test_lockstep_advances_with_input_delay`,
  `test_lockstep_stalls_with_input_delay_and_no_remote_input`**: lockstep waits for confirmed input before it
  advances, the opposite of the prediction criterion 2 asks for. Only the recovery case ports (test 2), and it is
  read as "never stalls, then reconciles".

## Base failure

`BASE-FAILURE.txt`.
