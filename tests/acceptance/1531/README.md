# Acceptance tests for #1531: when something of DeepBuild's own breaks, the app says it in one line and the fix is a button

Written first and blind, at base commit `86b30fc9c` (main), from issue #1531 (its problem, Scope, thirteen acceptance
criteria, Proof and Depends on), the design and the base, before any implementation. The implementing agent does not
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- **The issue**, #1531, its body only.
- **The design**, `docs/technical-design.md`: How it installs (Setup, Starting from nothing, Editing agent settings, the
  hub as a login service), States people see, Sign-in is one task per agent (`#sign-in`), Where asks reach you, and
  Dogfooding's "Who drafts it". `AGENTS.md`.
- **The base**, for surfaces only: `packages/hub/src/{doctor,footprint-doctor,sign-in,setup,service,claude-settings,
  disk,plant,server,hub-control,trusted-actions,session-state,starts,reach,hookmap,hook-programs,rows,paths,client,
  authority,wire}.ts`; `packages/asks/src/{stops,index}.ts` (the unblock task, the sign-in task, the network task);
  `packages/cli/src/main.ts` (`deep doctor [--json]`, `deep debug bundle`); `crates/deep-app/src/{notify,empties,lib,
  plain,card}.rs` and `copy/en.json`; `crates/deep-replica/src/drive/{mod,see,hubcopy}.rs` (`launch` with `fixture`,
  `notifications`, `hub`; `act` with `source: "hid"`; `see`; `feed`; `hub`; `close` and its trace);
  `scripts/proof-change.mjs` (`criterionId`).
- **Suites**, as models and imports: `16` (the hook wire, `Conn`, `formsIn`), `24` (`fixtures/agent.mjs`, an agent
  whose children run commands), `1359` (`fixtures/launcher.mjs`, `fixtures/stub-bin.sh`, `serviceProgram`, the moved
  Node path), `1807` (`driveBin`, the replica's tree helpers, its one-open-ask record, the signed app call), `1349`
  (the sign-in task and the stand-in agent's probe), `994` (notifications), `2026` (the count, the hub down), `320`.

No branch, worktree, pull request or session working on #1531 was read.

## Criterion to tests

Each test's name starts with its criterion's ID: `#1531.` and the first 8 hex digits of SHA-256 of the checkbox's text,
trimmed, white space collapsed, as `scripts/proof-change.mjs` computes it. A plant's test first holds the clean run to
the same judge, so a program that already fails can't make its plant look caught, then runs the planted program and
needs a failure naming what the criterion names.

| AC | ID | File | Wrong program, and what its failure names |
| --- | --- | --- | --- |
| AC1 | `#1531.1169cd23` | `fix.test.ts` | the base (no row, no button) |
| AC2 | `#1531.b6fbddad` | `fix.test.ts` | `fix-exit-code-trusted`: the item, `claude.hooks` |
| AC3 | `#1531.53324b7a` | `items.test.ts` | the base |
| AC4 | `#1531.8ea53cb0` | `items.test.ts` | the base |
| AC5 | `#1531.0beb3465` | `fix.test.ts` | the base |
| AC6 | `#1531.a7260852` | `items.test.ts` | `second-item-list`: an item, by its name at the start of the line |
| AC7 | `#1531.34a45c63` | `notify.test.ts` | `not-asked-reads-allowed`: the ask, `ask:01KB1531AK0000000000000001` |
| AC8 | `#1531.ea04725d` | `hub-down.test.ts` | `hub-down-restart-only`: the item, "the login item" |
| AC9 | `#1531.df8a3827` | `disk.test.ts` | `starts-on-full-disk`: the event it lost, by kind and ID |
| AC10 | `#1531.9a07e5e6` | `sign-in.test.ts` | `sign-in-line-no-button`: the page, `ask/<ULID>` |
| AC11 | `#1531.d303c090` | `notify.test.ts` | `count-carries-instruction`: the string, the count as drawn |
| AC12 | `#1531.d143aa65` | `offline.test.ts` | `offline-spends-attempts`: the count, "from N to M" |
| AC13 | `#1531.df3a7110` | `disk.test.ts` | `clear-takes-record-file`: the file, `~/.deepbuild/<path>` |

No test passes when its surface is missing: a missing build, hub, task, control or reading stops it `BLOCKED: …` or
fails naming what's missing. The Proof's recording on a clean macOS test account is the owner's evidence, not a
criterion; no test reads it.

## Plants

Set the way the base sets them. **Hub plants** go to the hub as `DEEP_HUB_PLANT` (through `deep setup`'s environment,
which the login service stand-in hands the hub); the implementer lists each in `packages/hub/src/plant.ts`, and a hub
that doesn't list one refuses to start, which the world reads as `BLOCKED`. **App plants** go only to the replica,
`DEEP_HUB_PLANT` read through `deep_app::plain::planted` in `deep-drive`'s `env-plants` build.

| Plant | Side | The program it stands for |
| --- | --- | --- |
| `fix-leaves-item-failing` | hub | the scenario of AC2: the item's recipe exits 0 and changes nothing |
| `fix-exit-code-trusted` | hub | the same planted recipe, and a hub that takes its exit 0 as the result: it records the fix `cleared` and closes the task |
| `second-item-list` | hub | the hub runs a list of items of its own, not `deep doctor`'s (one left out or read differently) |
| `starts-on-full-disk` | hub | past the disk's floor the hub keeps starting work and, as a full disk would, drops the next events it writes |
| `offline-spends-attempts` | hub | while the Mac is offline the hub keeps starting the stopped session again (`session.continued`) |
| `clear-takes-record-file` | hub | the low-disk clear also removes a record file (the ledger's WAL or an evidence file) |
| `not-asked-reads-allowed` | app | the app reads notifications not asked as allowed: it posts, and the row doesn't say not notified |
| `hub-down-restart-only` | app | the hub-down page offers only Restart, naming no failing item |
| `sign-in-line-no-button` | app | the sign-in task's page shows its line with no Sign in button |
| `count-carries-instruction` | app | the menu bar's count carries the notifications instruction |

## The world

`helpers.ts` `openWorld`: a temp folder `/tmp/dh1531-*` with `h` (HOME), `w` (the working folder), `bin` (first on
PATH) and `agent` (the stand-in agent's state). Real `deep setup` runs in it with no question asked, its login
service handed to `bin/launcher` through `DEEP_HUB_LAUNCHER` (1359's `fixtures/launcher.mjs`, which starts the
program the definition names and logs its PID to `<tmp>/launched`); `launchctl` and `systemctl` are 1359's refusing
stubs. `SHELL` is `bin/sh-login`, whose PATH is `bin`, this Node's folder and the system's. Every process a world
started is stopped by PID at the end, the hubs the launcher logged included, and the folder removed. Nothing touches
the real `~/.deepbuild`, `~/.claude`, `~/Library/LaunchAgents`, login items, notification settings or Keychain
(`DEEP_HUB_TEST_KEYCHAIN` names an empty stand-in). No model is called and nothing leaves 127.0.0.1.

**Stand-ins**, at boundaries this repo doesn't own:

- **Claude Code**: `fixtures/claude.sh`, installed as `bin/claude`. `--version` prints the newest version its facts
  cover; `auth status`, the probe the facts name, reads signed in while `agent/signed-in` exists and logs
  `auth status <ms> in|out`; `auth login` logs `auth login <ms>` and returns, signing nobody in.
- **An agent's process**: `tests/acceptance/24/fixtures/agent.mjs`; its children send the session's hooks, so the
  hub knows its process, and run `fixtures/call.mjs`, which connects as the app (naming its own process for the peer
  check, as the CLI does) or as an MCP connection, and calls one method.
- **The network**, as the base reads it: the hub tries a TCP connection to the host Claude Code's API calls go to,
  `~/.claude/settings.json`'s `env.ANTHROPIC_BASE_URL`; the tests point it at a 127.0.0.1 listener they open and close.
- **macOS's settings**, the login item and the notification setting, and **a disk's free space**: the seams below.

## Pinned here: the surfaces the implementation must provide

Defined once, in `helpers.ts`'s `SURFACE`. Where the issue leaves a shape open, this is the smallest one the design and
the base imply.

1. **An item that stops work is an unblock task.** The hub runs `deep doctor`'s items itself; one that stops work
   raises one `ask.created` with `data.kind: "unblock"` and `data.proves: "doctor <item>"` (such as
   `doctor claude.hooks`), whose question, why and steps are its row's plain words. An agent's sign-in stays the base's
   sign-in task (`data.proves: "claude-code sign-in probe"`), and a lapsed sign-in raises that one row and no second.
   A task closes by any closing event on its handle (`ask.moot`, `ask.answered`, …). The items read as stopping work
   here: `claude.hooks` (DeepBuild's entries taken out of `~/.claude/settings.json`), the item that finds a Node path
   gone, `claude.hooks_enabled` (`disableAllHooks: true`), `app.notifications` (denied, with an ask open and unseen)
   and the record's disk (`hub.disk` or its successor, its words naming the disk). `claude.statusline` (a status line
   of your own) stops nothing.
2. **The hub's items** (AC6): `hub.health`'s result holds `doctor`, the items the hub ran last, each a
   `doctor.item@1` (`item`, `agent`, `code`, `level`, `evidence`, `fix`), so `deep doctor --json` and the app read the
   same list. Compared by `agent item code level`.
3. **The fix** (AC1, AC2, AC4, AC13): the card of a task with a known fix has a button whose node id is `card-fix`
   (the card's ids are `card-…` at the base). Its hardware press makes the app call **`doctor.fix {ask: "ask:<id>"}`**,
   which the hub serves to the app's role only, on the trusted path: a paired device's signature counts, as for
   `ask.answer`; an agent's process (by the peer check) and an MCP connection are refused, the refusal naming the
   caller (the session's ID, and for MCP that it came over MCP). The tests forward the call the app made, as #1807's do,
   signed by a device paired for the test. The recipe runs with no model, through Set up's write path; then the item
   runs again. Each fix is recorded as **`doctor.fixed`** with `data.ask`, `data.item`, `data.result` (`cleared` or
   `still_failing`) and `data.changed` (the files it changed). A task whose item cleared closes by itself; one that
   didn't stays open and its card says the fix didn't work (`/didn't work|did not work/`).
4. **The debug bundle** (AC5): a task whose item has no recipe names a bundle in `data.bundle`, the file's absolute
   path under `~/.deepbuild/debug/`, written as `deep debug bundle` writes one (gzipped JSON, redacted); its card shows
   the file's name.
5. **The hub-down page** (AC1, AC8): with the hub not answering, the window says it isn't answering (the base's
   words), names the first app-side item that fails in one plain line, and holds one button, node id `hub-down-fix`.
   With every item passing, its press restarts the login service, through `DEEP_HUB_LAUNCHER` where a test stands in
   for the service manager (Set up's own seam), so a hub answers again; with the login item switched off, the line
   names the login item (`/login item/i`) and the press opens macOS's Login Items setting.
6. **Opened URLs in the replica**: `deep-drive`'s `see` reply holds `opened`, the URLs the app asked the platform to
   open since launch, in order: `x-apple.systempreferences:…LoginItems…` for the Login Items setting,
   `x-apple.systempreferences:…Notifications…` for DeepBuild's notification settings.
7. **The notifications row** (AC7): the app reports its setting with the base's `notifications.report`; with it
   denied (or alerts none) and an ask open and unseen, the hub raises `app.notifications`'s task, one more row, whose
   `card-fix` opens DeepBuild's notification settings, with no hub call. With notifications not asked, an ask that comes
   due reads `not notified` on its row and is absent from the trace's `notifications` (the app's log of what it
   posted).
8. **The count** (AC11): the menu bar's title (`see`'s `snapshot.menu_bar.title`) holds the count as a number in under
   five words, notifications denied or not; the sentence about notifications is a row's.
9. **The disk** (AC9, AC13): `DEEP_HUB_TEST_DISK` names a JSON file `{"size": <bytes>}`; while it's set, the hub,
   `deep doctor` and the app read the record's volume as a volume of that size whose used bytes are the sum of
   `st_size` of every regular file under `$HOME` (links not followed), read again at each check. Nearly full is 16 MiB
   free. Then one row names the disk, a start waits (`start.session`'s answer says so, naming the disk, and nothing
   starts), and every hook the hub took still lands in the record. **What DeepBuild can rebuild** is
   `~/.deepbuild/cache/`; the low-disk row names its size (a number with a unit, within 10% of the bytes there), and
   the press clears only there. Record files are `ledger.db`, `ledger.db-wal`, `ledger.db-shm`, `evidence/…`,
   `control.token`, `hub.key`, `devices.json`, `config.json` and `rules.json`; `wiki/` and `versions/` aren't
   rebuildable either.
10. **The login service, as macOS says it** (AC1, AC8): `DEEP_APP_TEST_LOGIN_SERVICE` names a JSON file
    `{"loaded": <bool>, "allowed": <bool>}`, read by the app in place of launchd and the Login Items setting.
11. **Offline** (AC12): a session whose turn stops with Claude Code's `StopFailure` `server_error` while the API host
    can't be reached waits: its row in `rows.read` reads that the Mac is offline (`/offline/i` in its title, word, why,
    waits-on or doing), no ask is raised, and it carries on once the host answers. **Its attempt count** is the number
    of `session.continued` events for the session: a try of its stopped turn.

Merged surfaces used as they are: `deep setup`, `deep doctor --json`, `deep hub run` (under the launcher),
`events.read`, `rows.read`, `start.session`, `test.clock` (`DEEP_HUB_TEST_CLOCK_STEPS=1`), `device.pair`, the hook
wire (#16's `sendHook`), `notifications.report`, `signin.open`, the sign-in task and its 5 s probe, `deep-drive`'s
`launch`/`act`/`see`/`open`/`feed`/`close`, `card-sign-in`, `DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_TEST_KEYCHAIN`,
`DEEP_HUB_LAUNCHER`.

## How each criterion is read

- **AC1**: one world, set up under a Homebrew-laid-out copy of this Node whose `opt` link names another version, so
  Set up writes the version folder's path (#1359). Then, in turn: DeepBuild's hook entries are taken out of
  `~/.claude/settings.json` (an agent update that rewrote it); `brew upgrade` is played by renaming the version folder
  and moving the `opt` link to it. Each must add exactly one row (once the open asks and the hub's items read the same twice after the first,
  counted against the open asks before), whose card's `card-fix`, pressed in the app, closes the task by itself within 3 minutes, is recorded
  `doctor.fixed` `cleared`, leaves Needs you, and leaves `deep doctor` with no failing item beyond the world's first
  reading; for the Node path, the login service and the MCP entry then name programs that exist. Last the hub is
  stopped by PID: the app, launched with the hub stopped, shows the hub-not-answering page with `hub-down-fix`, whose
  press makes the launcher start a hub that answers within 10 s. "By the harness's input log": each press is a
  `source: "hid"` click in the replica's trace (`close`), and the fix reached the hub only as the call the app made.
- **AC2**: the planted recipe (`fix-leaves-item-failing`); after the press `deep doctor` still reads `claude.hooks`
  failing (else BLOCKED: the plant fixed it), the task stays open, no `doctor.fixed` says `cleared`, and the card says
  the fix didn't work.
- **AC3**: in the world of AC4 and AC6, `claude.statusline` reads `warn` in `deep doctor`, and once the hub's items read it
  `warn` and the asks read the same twice, no ask names it or the status line.
- **AC4**: an agent's process and its MCP connection each call `doctor.fix` for the open task; each is refused, the
  refusal names the session, the MCP one says MCP, and no fix runs or closes the task.
- **AC5**: `disableAllHooks: true`, which Set up never flips, so it has no recipe. Before, a credential-shaped API key
  goes into `~/.claude/settings.json`'s `env` and a bearer token into a log under `~/.deepbuild/logs/`; the scan looks
  for those, the control token, in every form #16's `formsIn` knows, and for anything shaped like a credential.
- **AC6**: the world with the hook entries taken out and a status line of your own; once the hub's items read
  `claude.hooks` failing (3 minutes), `deep doctor --json` and `hub.health`'s `doctor` must hold the same multiset of
  `agent item code level`, and every open doctor task has its row in the app and is failing or warned in `deep doctor`.
- **AC7**: not asked, on #1807's one-open-ask record, with a second ask fed after launch so it comes due on the
  replica's clock (one already in the record never notifies). Denied: a real world whose one open ask is
  `claude.hooks`'s task; the app's `notifications.report` is forwarded to the hub; one more row, its `card-fix` opening
  the notification settings.
- **AC8**: a set-up world, its record copied, its hub stopped, the login item off; the replica launched with the hub
  stopped. Both runs share the world.
- **AC9**: a running session's hooks are sent once the volume is nearly full, and each acknowledged hook's ID must be
  an event in the record.
- **AC10**: a Claude Code session's `StopFailure` `authentication_failed` while the probe reads signed out, on the hook
  wire; the page's `card-sign-in` starts `auth login`; then the person signs in (the probe's file). "Within 10 s of the
  probe reading signed in": from the time the stand-in logged its first `auth status … in` after the sign-in, to the
  test's poll (every 250 ms) first seeing the task's closing event. Both runs share the world.
- **AC11**: the count is the menu bar's title on #1807's one-open-ask record with notifications denied: a number, under
  five words.
- **AC12**: a session mid-turn; the listener closes; `StopFailure` `server_error`; the hub's test clock steps 10
  minutes (20 steps of 30 s, each acknowledged by the hub's clock and followed by reads until the row, the asks and the
  attempt count settle); then the row, the asks and the attempt count are read, and the listener opens again.
- **AC13**: the AC9 world holds 2 GiB of sparse files in `~/.deepbuild/cache/`; the size named is checked before the
  press, and the files under `~/.deepbuild` after it.

## Values the issue leaves open, and what was chosen

- The fix's method, event and button (`doctor.fix`, `doctor.fixed`, `card-fix`), the hub-down button
  (`hub-down-fix`), the bundle's field and folder, the hub's item list in `hub.health`, the seams
  `DEEP_HUB_TEST_DISK` and `DEEP_APP_TEST_LOGIN_SERVICE`, `see`'s `opened`, `~/.deepbuild/cache/` as what DeepBuild can
  rebuild, and `session.continued` as an attempt: none is named by the issue or the design; each is the plainest shape
  beside the base's own (the card's `card-…` ids, `notifications.report`, `ask.answer`'s signature, `deep debug bundle`'s
  folder, `hub.health`'s readings).
- "A broken agent settings file" is DeepBuild's entries taken out of a file that still parses, since a file that
  doesn't parse is refused by Set up's write path, never reset (design: Editing agent settings).
- "No new session starts" is read at the one start DeepBuild makes, `start.session` (`deep start`), as a drain holds it.
- "A run or research job" (AC12) is read on a Claude Code session on the hook wire, since a run's session is one.
- **Time**: AC12's 10 minutes are the hub's test clock, stepped; AC10's 10 s is wall time. The waits for a task to
  come are 3 minutes (4 in AC1), the hub's item cadence being the implementer's.

## How to run

macOS, Node 24.22 and cargo 1.99.1 on PATH, the workspaces built:

```sh
npm ci --ignore-scripts && npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1531 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1531/tsconfig.json
```

- **Builds**: `deep-hook` into the checkout's target (Set up's entries name it), and #1807's `deep-drive` builds
  (`--features deep-app/test-confirm`, and with `env-plants` for the app plants), each under
  `scripts/throttle.mjs build` with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, copied to
  `$TMPDIR/da1807-bin-<uid>-<checkout>/`.
- **Lanes**: `lane.json`: alone; every file builds with cargo and starts real hubs through Set up; `sign-in.test.ts` is
  timed.
- Vitest writes `tests/acceptance/1531/node_modules/.vite/` under `--root`; delete it before committing.

## Known limits

- The real app's window, a real Mac's Login Items and notification settings, and Finder showing the bundle in its
  folder aren't driven: the replica draws the app's views, and the seams stand in for macOS.
- In the replica the hub's state is the replica's own: after the hub-down button, the test reads the launcher's log and
  the hub's socket, not the window clearing.
- The scope lines no criterion names (the 10 s restart that says so, the low-disk row's own usage, the debug bundle sent
  nowhere, a fix's `changed` list) aren't judged beyond what the criteria above read.

## Redraft

The blind redraft, from main's head `774f8c737`, changed only how `offline.test.ts` and `sign-in.test.ts` wait, since
the wait ratchet judges a new suite from zero and a test waits for an event, never for time: the offline run waits for
the mid-turn hook's event in the record, then for the stop's event and the hub's reading of it (the row reads offline,
an attempt or an ask), then after each acknowledged clock step for two reads of the row, the asks and the attempt count
that agree, and at the end for the hub's try to reach the reopened listener; the sign-in run waits for two more probe
readings of signed out after the row came. The criteria, values, titles and plants are unchanged.

A second pass cleared the ratchet's other findings in the suite, one change each:

- `fix.test.ts` one row per break: the 10 s wait became reads of the new open asks and the hub's items until two agree.
- `fix.test.ts` AC2: the 10 s wait after the fix's record became reads of its `doctor.fixed` results and any closing
  event until two agree.
- `items.test.ts` AC3: the 60 s wait became a wait for the hub's items to read `claude.statusline` `warn`, then reads
  of the asks until two agree.
- `items.test.ts` AC4: the 10 s wait after the refused calls became reads of the task's fixes and closing event until
  two agree.
- `disk.test.ts` one disk row: the 10 s wait became reads of the disk rows and the hub's items until two agree.
- `disk.test.ts` AC9: the 5 s wait became a wait for every acknowledged hook's ID to be an event in the record.
- `disk.test.ts` AC13: the 5 s wait after the fix's record became reads of the files under `~/.deepbuild` until two
  agree.
- `helpers.ts`: `sleep` is gone; stopping processes and the replica poll through `waitFor` for the exit; `waitFor`'s
  pause between reads, the command, hub-greeting, replica-reply and agent-answer timers each bound a wait and carry a
  `// deadline:` marker; `settled` (reads until two agree) and `hubItems` are shared.
- `fixtures/call.mjs`: its 30 s timer bounds the call and carries a `// deadline:` marker.
- `lane.json`: its `why` no longer says the offline file pauses in real time.

## Files

`helpers.ts` (IDs, plants, `SURFACE`, the world, the hub calls, the replica driver, the judges' readers),
`fix.test.ts` (AC1, AC2, AC5), `items.test.ts` (AC3, AC4, AC6), `notify.test.ts` (AC7, AC11), `hub-down.test.ts` (AC8),
`disk.test.ts` (AC9, AC13), `sign-in.test.ts` (AC10), `offline.test.ts` (AC12), `fixtures/claude.sh`,
`fixtures/call.mjs`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
