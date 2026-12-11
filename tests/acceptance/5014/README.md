# Blind acceptance tests for #5014: hub push for the Agents page and the Terminal tab

#5014 asks for hub subscriptions that push agent-model changes and a terminal session's grid changes, and for the app's
Agents page and Terminal tab to redraw on those pushes and drop `AGENTS_TICK` (2 s) and `TERMINAL_TICK` (250 ms). This
folder judges its four criteria. It was written by a blind job that saw only the issue, the issues it names, the design
and the base commit (origin/main `8afde86fe0ee661fd9f15e0b74368cc97b6df0d7`). No implementation of #5014 was read. The
implementer doesn't edit these files; a dispute goes to a blind redraft.

## What was read

- #5014's issue body; #4431, #4424 and #2661 as #5014 names them.
- `tests/acceptance/2661/` (`README.md`, `app/hub.rs`, `app/window.rs`) and `tests/acceptance/2661-redraft-4382/`
  (`README.md`, `main.rs`, `window.rs`, `ac2_agents.rs`, `ac3_terminal.rs`, `lane.json`).
- Base code: `crates/deep-app/src/views.rs` (`Shipped::{read_agents, open_terminal, poll_agents, poll_terminal,
  read_terminal}`, `AGENTS_TICK`, `TERMINAL_TICK`), `views/terminal.rs` (`terminal-poll-outlives-view`, `terminal_view`),
  `cells.rs` (`Screen::from_reply`, `cells`), `record.rs` (`CALLS`, `RecordReader::{poll, connect, handle}`, `call`,
  `read`, `sync`), `hub.rs` (`NEEDS`, `HubClient::{call, next, read_within}`), `plain.rs` (`planted`), `agents.rs`
  (the `agents-server` rows), `main.rs`'s idle tick (`record::read(Duration::ZERO)` then `record::sync(cx)`) and
  `crates/deep-app/Cargo.toml`.
- The hub's stream frames in `packages/hub/src/server.ts` (`stream.subscribe`'s reply and each frame
  `{"v":1,"id":<the subscribe call's id>,"event":…}`), which the new pushes copy.

## Criterion → test

All tests are in the deep-app test target `acceptance_5014` (`main.rs`). The window is the app's own `Shell` drawn in
`deep_shell::ui`'s test window through `../2661-redraft-4382/window.rs`, on a stand-in hub (`hub.rs`) that speaks #16's
line protocol, logs every call and writes a push frame on the connection a `*.subscribe` call came on. Time is the test
window's virtual clock: `idle_for` advances it 250 ms at a time and runs the app's idle tick and one frame at each step.

| Criterion | Test | Fails at the base because |
|---|---|---|
| 1. Agents page shown, no agent changing: 0 hub reads over 10 s | `ac1_agents::ac1_the_agents_page_shown_with_no_agent_changing_makes_0_hub_reads_over_10_s` | `poll_agents` calls `agents.read` every 2 s |
| 1. An agent change reaches the page within one frame of the push | `ac1_agents::ac1_an_agent_change_the_hub_pushes_reaches_the_agents_page_within_one_frame` | no `agents.subscribe`; the stand-in's `agents.read` never gives the pushed server |
| 2. Terminal tab shown, idle shell: 0 grid reads over 10 s | `ac2_terminal::ac2_a_terminal_tab_shown_on_an_idle_shell_makes_0_grid_reads_over_10_s` | `poll_terminal` calls `canvas.user` `cells` every 250 ms |
| 2. Typed output reaches the tab within one frame of the push | `ac2_terminal::ac2_output_typed_into_the_shell_and_pushed_by_the_hub_reaches_the_terminal_tab_within_one_frame` | no `terminal.subscribe`; the stand-in's `cells` never gives the typed rows |
| 3. A planted 250 ms poll fails the zero-reads counter (criterion 1's twin) | `ac3_plants::ac3_a_planted_250_ms_agents_poll_fails_the_zero_hub_reads_counter` | the plant `agents-poll-250ms` selects nothing yet |
| 3. The same, criterion 2's twin | `ac3_plants::ac3_a_planted_250_ms_terminal_poll_fails_the_zero_grid_reads_counter` | the plant `terminal-poll-250ms` selects nothing yet |
| 4. The #2661 suite passes unchanged | no new file: run `tests/acceptance/2661-redraft-4382/` (`cargo test -p deep-app --test acceptance_2661`) and `tests/acceptance/2661/` (its `.mjs` files) unchanged | — |

Counting: a "hub read" is every call the stand-in receives except the four reports the app sends without reading
(`views.shown`, `views.hidden`, `app.focus`, `notifications.report`); a "grid read" is a `canvas.user` call whose
`call.call` is `cells`, or a `terminal.subscribe` call. Each window starts after the page has been shown for 1 s, so the
page's first read or subscription is outside it.

"Within one frame of the push": the stand-in writes the push frame, then the test runs the app's idle tick once (as
`main.rs` runs it: `deep_app::record::read(Duration::ZERO)`, then `deep_app::record::sync(cx)`) and draws one frame, with
no clock moved. The page must draw the push's value then. The values the pushes carry are ones the stand-in's reads
never give, so only the push can bring them.

The planted twins run this test binary again as a child (`--exact <zero-reads test>`) with `DEEP_HUB_PLANT` set and
pass only when the child fails with its zero-reads counter's finding ("hub reads, not 0" / "grid reads, not 0").

## How it runs

`acceptance.test.mjs` (node:test) runs
`cargo test --locked -p deep-app --features env-plants --test acceptance_5014 --no-fail-fast` from the repo root and
passes when all six tests pass. `env-plants` is needed: without it `plain::planted` is always false and the two twins
fail. By hand on the Spark, under the machine rules (`scripts/lease`, `node scripts/throttle.mjs test --wait <min> --`),
the same cargo line. No real hub is started, so no deep-hook build is needed. `lane.json`: alone (the binary sets the
process's HOME and builds deep-app with a feature set no other lane run uses), `acceptance.test.mjs` slow.

`BASE-FAILURE.txt` holds the run at the base.

## The surface the implementer provides

The issue names none, so these are this job's choices, in the shapes the code already has.

1. **Hub method `agents.subscribe`**, params `{}`. Its reply is `{"subscribed": true, "agents": <the agent model as
   agents.read gives it>}`. Afterwards the hub pushes, on the same connection, one frame per change:
   `{"v": 1, "id": <the agents.subscribe call's id>, "agents": {<only the changed top-level keys of the model>}}`, where
   the keys are `agents.read`'s (`agents`, `servers`, `skills`, `syncs`, …) and each key present replaces the model's
   key whole. The tests push `{"agents": {"servers": [<one server>]}}`.
2. **Hub method `terminal.subscribe`**, params `{"session": <session id>, "tab": "terminal"}`. Its reply is
   `{"subscribed": true, "cells": <the whole grid, as canvas.user's cells call gives it: revision, cols, fg, bg, cursor
   {x, y}, text[], runs[], glyphs[]>}`. Afterwards the hub pushes one frame per change:
   `{"v": 1, "id": <the terminal.subscribe call's id>, "cells": {"revision": <n>, "cursor": {"x", "y"}, "rows": [{"y":
   <row index>, "text": <row text>, "runs": [[from, to, fg, bg], …], "glyphs": [{"col", "g"}, …]}, …]}}`, with only
   the rows that changed; rows not named keep what they held, and `cols`, `fg` and `bg` keep the reply's.
3. Both methods are in the app's hello check (`deep_app::hub::NEEDS`) and the hub's hello `features`. The stand-in lists
   them whatever `NEEDS` says.
4. **The app takes pushes in its idle tick**: `deep_app::record::read(Duration::ZERO)` takes the push frames off the
   reader's connection (they arrive like stream frames, by the subscribe call's `id`), and `deep_app::record::sync(cx)`
   gets them to the Agents page and the Terminal tab, whose next frame draws them. Both functions exist at the base with
   these signatures.
5. **The Agents page subscribes** (`agents.subscribe` on the reader's connection, through `deep_app::record::call` or
   alike) while it is shown and makes no hub read while no agent changes: `AGENTS_TICK`'s poll is gone. A pushed change
   redraws its rows: the first server's row keeps the element ID `("agents-server", 0)` and a label holding the server's
   name, as at the base.
6. **The Terminal tab subscribes** (`terminal.subscribe` for its session) once it is open and shown, and makes no
   `canvas.user` `cells` call while the shell is idle: `TERMINAL_TICK`'s poll is gone. Opening it still goes through the
   session page's `session-terminal` control and `canvas.user` `session_page` and `tab` calls, as at the base.
7. **New app function `deep_app::views::drawn_terminal() -> Vec<String>`**: the text of each row of the grid the open
   Terminal tab drew in the last frame, top row first; empty when no grid was drawn. The tests compare rows with their
   trailing spaces trimmed.
8. **Plants**, read through `crate::plain::planted` (`DEEP_HUB_PLANT`, `env-plants` builds only):
   - `agents-poll-250ms`: the Agents page also calls `agents.read` every 250 ms while it is shown.
   - `terminal-poll-250ms`: the Terminal tab also calls `canvas.user` `cells` every 250 ms while it is shown.
9. **`crates/deep-app/Cargo.toml`**: the `[[test]]` entry `acceptance_5014` at `../../tests/acceptance/5014/main.rs`
   (this job added it).

Out of these criteria: the real hub's side (`packages/hub`) of the two subscriptions. The tests judge the app on a
stand-in hub; the issue's scope line "each sending only what changed" binds the push frame shapes above.
