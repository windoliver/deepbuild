# 0045: DeepBuild repairs itself by a button

Status: accepted (#1531). What #1531's change decides beyond its issue and the design, and where each lives.

- **The hub runs `deep doctor`'s own list once a minute.** `packages/hub/src/doctor-tasks.ts`, `DoctorTasks.tick`, started from the core's `doctor` job, on the installed hub only. It calls the same `doctorItems` and the same telemetry items the CLI prints, and `hub.health` carries the last run as `doctor`, so the app and `deep doctor` read one list.
- **Which items stop work.** `WORDS` in `doctor-tasks.ts`: `claude.hooks`, `codex.hooks`, `claude.hooks_enabled`, `codex.hooks_enabled`, `claude.mcp`, `hub.program`, `hub.disk`, and `app.notifications` while another ask is open. Each failing one raises one unblock task proved by `doctor <item>`, through the `doctor.item` ask source. An agent's sign-in stays its own sign-in task. Every other item raises nothing.
- **A task carries its fix or its bundle.** `ask.created@7` adds `fix` (`recipe`, `changes`) and `bundle` to an unblock task. A recipe is fixed and runs with no model: `setup` runs `deep setup` with the Node installed now and points a login service whose program is gone at it; `clear` empties `~/.deepbuild/cache`; `notifications` is the app's alone, which opens DeepBuild's notification settings. An item with no recipe gets `deep debug bundle`'s file when its task is raised.
- **A fix is judged by the item, never by its exit.** `doctor.fix`, the app's alone and on the trusted path, runs the recipe, reads the items again, and records `doctor.fixed@1` with what changed and the item's reading. A cleared item closes its task as `ask.moot@3`'s `item_cleared`; one still failing keeps it open, and the card says the fix didn't work.
- **The record's floor is 1 GiB.** `packages/hub/src/disk.ts`, `RECORD_FLOOR` and `recordRoom`. Below it `hub.disk` fails and `start.session` waits, naming the disk.
- **An offline Mac raises no task.** `packages/asks/src/index.ts`, `stopsSettled` and `readNetwork`. A stop whose network try failed waits, with no ask and no continue, until a try of the same host made since the stop succeeds, and then continues once. Its row reads the `offline` cause (`code-words.json`). This replaces #85's shared network task.
- **The hub-down page runs the app's own items.** `crates/deep-app/src/hub_down.rs`: the login service loaded and allowed, its program there, the record's disk, a network, in that order, off the UI thread. The first that fails is the page's one line, and the one button opens Login Items for a login item switched off, else restarts the login service.

The owner chose this over #85's shared network task on 2026-11-30. `packages/asks/test/block.test.ts` holds the new rule: no task, and one continue on a try made since the stop.

Open: #85's blind network test (`tests/acceptance/85/hub/network.test.ts`) still expects the shared task, and needs a blind redraft against this rule.
