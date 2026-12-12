# Blind redraft of two clauses of #326 for #3149

Two clauses of #326 met later criteria. This folder judges them again under those criteria. The first drafts' other
tests stand.

- AC2 `#326.47455776`, only its last clause: "only one device plays a sound". #994 now says when a sound plays.
- AC4 `#326.2ba76db1`, only its app half: "after each frame Needs you and a session's page reflect the same
  `log_pos`". #1172, #1459 and #1461 now say what Needs you draws. The guard half,
  `tests/acceptance/326/panels/guard.test.mjs`, stands.

This is AC4 app half's second redraft. #1172's was the first. `../326-panels-redraft-4382/` ports both onto
`deep_shell::ui` and isn't a redraft.

## What was read

- Issues #326, #994, #1172, #1459 and #1461, bodies only.
- `docs/technical-design.md`: "One hub per user, a tiny hook client, and extensions in-process", "First-party
  extensions that ship on by default" with "States people see", and "How we know version 0 works".
- `AGENTS.md` and `GLOSSARY.md`.
- `../326/surfaces/`: `README.md`, `surfaces.rs` and `fixtures/`.
- `../326/panels/`: `README.md`, `panels.rs`, `planted.rs`, `hub.rs`, `common.rs`, and `redraft/` (`README.md`,
  `panels_redraft.rs`).
- `../326-panels-redraft-4382/`: `README.md`, `common.rs`, `panels.rs` and `panels_redraft.rs`.
- `../959-redraft-3442/twins/` and `scripts/proof-runs.mjs` (`twinOverlay`), for the twins' shape.
- At the base, origin/main `850a2d2bf1`: `crates/deep-replica/src/{lib,replica,shell,snapshot}.rs`,
  `crates/deep-app/src/{notify,record,list,rows,open,text,states}.rs`, `views.rs`, and `views/{layout,read,regions}.rs`.

No other issue, PR, comment, branch or worktree was read.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `../326/surfaces/surfaces.rs` › `ac2_only_one_device_plays_a_sound` | `surfaces.rs` › `ac2_only_one_of_two_devices_plays_the_sound_of_asks_coming_due_together_and_of_a_later_one` | AC2 `#326.47455776`, "only one device plays a sound" |
| `../326-panels-redraft-4382/panels.rs` › `needs_you_and_session_page_share_each_log_pos` | `panels.rs` › `needs_you_and_a_sessions_page_reflect_the_same_log_pos_after_each_frame` | AC4 `#326.2ba76db1`, the app half |
| `../326-panels-redraft-4382/panels_redraft.rs` › `needs_you_and_session_page_share_each_log_pos` (#1172's redraft) | the same new test | AC4, the app half |
| `../326/panels/planted.rs` › `a_view_with_its_own_subscription_disagrees` | twin `session-page-off-the-readers-log-pos` | AC4's wrong program |

The old AC2 test raises its second ask 1.5 s after the first. Under #994's Scope, "Asks that come due within 2 s of
each other play one sound", that ask plays none. The new test raises asks that come due together, then one 4.5 s
later.

The old AC4 tests count every Needs you row, or find rows by an `ask:` name. Under #1461 a row that leaves Needs you
keeps its slot, drawn answered, and #1172 takes the handle out of what a row reads. The new test reads the count from
Needs you's heading and each row's state from its `value` (#1459).

## The surface

Both files use what the base already has. Nothing new is asked of the implementation.

- **AC2.** `deep_replica::Replica::open_devices(fixture, 2)`: two paired devices of one hub on one virtual clock.
  `append`, `advance` and `notifications()`, whose `Posted` carries `device`, `ask` and `sound`. The record is
  `../326/surfaces/fixtures/notify.events.jsonl`, two sessions and nothing asked. Asks are `fixtures/live.json`'s
  `ask.created`, with their own `id`, `ts`, `deadline` and `unblocks`, as the first draft sets them.
- **AC4.** The app's one record reader, `deep_app::record::{RecordReader::open, install, poll, sync}`, on
  `../326/panels/hub.rs`'s test hub. One window, `deep_replica::shell::open_shell(&Layout::shipped("session"))`,
  draws the list and a session's page side by side. Each frame is one `render_frame` read as one
  `deep_replica::snapshot::from_observed` snapshot.
  - Needs you is read inside the list's region, named `Tasks` (#1461).
  - Its count is the value of the node named `Needs you`, the heading (#1461: "the heading Needs you with the one
    count"). At the base its role is `label`, so the test finds it by name alone.
  - A row is a node whose `id` is an ask's handle, `ask:<id>` (#1459). A row is open unless its `value` is `answered`.
    An open ask's row reads `needs_you`, or `folded` once more than five are open.
  - The session's page count is its `session-readout` canvas item, the count of the session's asks with a deadline,
    as the first drafts read it. Every frame's ask has a deadline.
- The harness is `../326-panels-redraft-4382/common.rs`'s `run`, by `#[path]`. `panels.rs` also takes
  `../326/panels/hub.rs` by `#[path]`, and that takes `common.rs`'s `Scratch`.

## How to run

```sh
DEEP_LEASE_WAIT=600 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-replica --test acceptance_326_redraft_3149_surfaces --no-run
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 600 -- cargo test --locked -p deep-replica --test acceptance_326_redraft_3149_surfaces
DEEP_LEASE_WAIT=600 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-replica --test acceptance_326_redraft_3149_panels --no-run
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 600 -- cargo test --locked -p deep-replica --test acceptance_326_redraft_3149_panels
```

The `[[test]]` entries in `crates/deep-replica/Cargo.toml` have `harness = false`, as the first drafts' do: AppKit
needs the main thread. Each prints libtest's result lines and exits 1 on a failure. Off macOS each prints
INCONCLUSIVE and exits 1. `lane.json` says the folder runs alone.

## The base run

Both tests pass at origin/main `850a2d2bf1`. `BASE-RUN.txt` holds the commands and output.

| Test | Base |
|---|---|
| `acceptance_326_redraft_3149_surfaces` › `ac2_only_one_of_two_devices_plays_the_sound_of_asks_coming_due_together_and_of_a_later_one` | PASS |
| `acceptance_326_redraft_3149_panels` › `needs_you_and_a_sessions_page_reflect_the_same_log_pos_after_each_frame` | PASS |

The first version of `panels.rs` failed at the base on its own reading. It looked for the heading by role `heading`, and
at the base the role is `label`. `BASE-RUN.txt` keeps that run too.

## Twins

`twins.json` maps each criterion to its twins. Each twin is `twins/<twin>/lines.json`, wrong lines over one app source
line, laid with the base's other files as they are.

Each twin fails its test. `TWINS-RUN.txt` holds the commands and output.

| Twin | Criterion | Wrong line | How the test fails |
|---|---|---|---|
| `every-device-sounds` | AC2 `#326.47455776` | `notify.rs`: an ask's first notification sounds on every device, `quiet.then_some(Sound::Question)` | "three asks in two sessions coming due in one tick: 2 sounds played, on devices [0, 1] of two" |
| `no-device-sounds` | AC2 `#326.47455776` | `notify.rs`: no notification sounds, `first.sound = None` | "three asks in two sessions coming due in one tick: 0 sounds played, on devices [] of two" |
| `session-page-off-the-readers-log-pos` | AC4 `#326.2ba76db1` | `views.rs`: a session's page keys its reading of the record on the start ID alone | "after the frame at log_pos 1, Needs you counts Some(1) and draws 1 open asks' rows, and the session's page counts None" |

## Readings where the criteria leave a choice

- **When a sound plays.** #994 says asks due within 2 s of each other play one sound. So the test requires one sound
  each time asks come due: three asks in two sessions in one tick, then one ask 4.5 s later. It leaves out asks
  spaced under 2 s.
- **Which device sounds.** Neither #326 nor #994 says which device. The test requires only that exactly one sound plays,
  and that it's the question's. The base sounds on the device you used last.
- **Two devices are enough.** Every device sounding and none sounding both fail with two.
- **Notifications per device.** #994's "each session keeps one notification" isn't this clause. The test counts
  sounds, not notifications.
- **One window, one frame.** Since #1461 the window is one list and one page. So Needs you, the list's first section,
  and a session's page are drawn in one frame. The first drafts drew them in two windows of one app. Here, "after each
  frame" is each drawn frame of that window.
- **"Reflect the same `log_pos`"** is read through the asks both views count. At every poll after a frame, Needs you's
  count and its open rows must equal the session's page count. A view that shows no count counts 0. The frame is
  drawn once the open rows are the record's open asks, oldest first, and the heading counts them. The hub then has
  one subscription, as in the first drafts.
- **Folded rows are open.** The sixth open ask's row reads `folded`, not `needs_you`. It is still an open ask in Needs
  you, so the test counts it.
- **A row that left keeps its slot.** After the first ask is answered, its row may stay in Needs you drawn answered
  (#1461). The test's clock doesn't move, so it stays. The test requires only that the row's `value` reads `answered`
  and that the count drops at once ("its mark, its word and the count never wait").
- **The list's region by name.** Needs you is read inside the node named `Tasks`. A session's page that drew its own
  ask rows wouldn't count as Needs you.
- **The twin for AC4** keys the session page's reading of the record on the hub's start ID alone. So the page keeps
  the reading it took, while the list follows the one reader. That is the first drafts' planted wrong program, a view
  that holds the record apart from the one reader, built into the app.
