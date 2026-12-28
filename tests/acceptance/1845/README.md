# #1845: no notification for an ask from the session whose page you're looking at, in the real app

Written blind from issue #1845, its dependency #326, `docs/technical-design.md` (Dogfooding, Criteria to tests, Wrong
programs, First-party extensions that ship on by default) and the base commit's tree (a815755bc) for names and
surfaces only. Nothing here was read from the fix.

## What was read at the base, for surfaces

- `crates/deep-app/src/main.rs`: `--notification-center` prints one JSON line `{"tag","title","body"}` per
  notification Notification Center holds from the app's bundle; a notification's tag is its session's ID; the
  notifier logs `deep-app: notified <session> <ask>` for each post and `deep-app: not notified <session> <ask>: <setting>`
  for one macOS wouldn't show; the window prints `first-frame-ms N` once drawn.
- `crates/deep-app/src/open.rs` and `packages/cli/src/main.ts`: `deep open session/<id>` sends the address to the
  running app's `app.sock`; the app opens that session's page in its window, brings it forward, and replies
  `opened <address>`, which `deep open` prints and exits 0 on.
- `scripts/app-bundle`: macOS shows the app's notifications only from `target/DeepBuild.app` (or
  `$CARGO_TARGET_DIR/DeepBuild.app`).
- `tests/proof/883/notification-center.live.test.ts` and `tests/acceptance/667/helpers.ts`: the real hub in a temp
  home, agent stand-ins that ask through `deep_ask`, `deep inbox answer`, PID-only cleanup. Reused by import.
- `tests/acceptance/1806/probe.swift`: how a suite reads the real window from outside through the Accessibility API.
- `packages/hub/src/mcp-operations.ts` and `packages/hub/src/tools.ts`: a `deep_ask` taste call with a recommendation
  goes on at once with it, provisional, and returns before the hub's record can be read for it; with `recommended: null`
  it waits for you, its first option the default. Each test raises its asks that way (`waiting(…)`), so they are open
  asks the notifier reads and the agent's call stays waiting until the end answers it.

Amended 2026-12-10 at the owner's word ("#4440 wins"): #1845's first criterion was `#1845.da1644fb` ("… one from B
posts one"), which conflicts with #4440 on main (nothing posts while the window is key). Its text and this test now
say B's ask posts none too.

## The tests

`notifier.test.ts`, two tests, each in its own temp home with its own hub, agent stand-ins and app process:

1. **`#1845.8dd6a578`**, sessions A and B. Notification Center's list is read (before). `deep open session/<A>` opens
   A's page (asked again every 0.5 s for up to 20 s while the app answers `No match`, since it may not have read the
   session from the record yet); `probe.swift front` brings the window forward and the test waits until it reads key: the app is the
   frontmost one (`NSWorkspace`), its Accessibility element says it is frontmost and it has a focused window. A raises
   an ask through `deep_ask` with no recommendation, then B does. The test waits up to 30 s for Notification Center to hold A's notification
   (B's came due by then too), checks the window is still key and still on A's page, and reads the list again (after).
   It passes only when the list holds nothing tagged A and nothing tagged B: while the window is key no ask posts
   (#4440). A notification for A fails first, naming A's ask, with what the list holds and what the app logged about it.
2. **`#1845.e254a496`**, session A. Before; `deep open session/<A>`; `open -a Finder`, then the test waits until the
   app isn't the frontmost one. A raises an ask the same way; the test waits up to 30 s for Notification Center to hold one tagged
   A, then reads after. It passes only with exactly one; none fails, naming A's ask.

The verdict reads only Notification Center's list from `deep-app --notification-center`. The app's own
`notified`/`not notified` lines are written to the proof and decide only which BLOCKED reason to give.

### BLOCKED, never a pass

Each throws `BLOCKED: <why>`: not macOS; no app bundle or no built CLI; no display, screen locked, or no Accessibility
permission for the process running the tests; the app exited or drew no first frame in 120 s; `--notification-center`
exits non-zero; `deep open` didn't reply `opened session/<id>`; the window never became key (AC1) or never stopped
being key (AC2) in 20 s, or became/stopped being key while the asks came due; the window's Accessibility tree names a
page address and it isn't A's; the expected notification is missing and the app logged `not notified` (macOS won't
show its notifications) or logged `notified` while the list lacks it (notifications not allowed, or Focus on).

### Proof written

`out/` (gitignored by this folder's `.gitignore`): per test, `ac1-key.txt` / `ac2-not-key.txt` with each step's time,
whether the window was key, the page addresses in its tree, the app's lines since the step before and what
Notification Center holds for the run's sessions; and per step `<test>-NN-<step>.json` (Notification Center's whole
list and the window's state) and `<test>-NN-<step>.png` (`screencapture -l` of the app's window, the full screen when
it has none on screen). Without Screen Recording permission the picture shows no window content; that is logged, not
a failure. At the end each test answers its asks with `deep inbox answer`, so the app withdraws their notifications,
and quits the app by its PID.

## Criterion → test → wrong program it catches

| Criterion | Test | Wrong program it fails on |
| --- | --- | --- |
| `#1845.8dd6a578` In the real app, with session A's page open in the key window, an ask from A posts no notification, and while the window stays key neither does one from B (#4440). The merge base posts both and fails, naming A's ask | `notifier.test.ts`, `#1845.8dd6a578 …` | The merge base, as the issue describes it: the app's loop hands the notifier no session (`due(view, now, None, …)`), so A's ask posts and the test fails naming A's ask. Also a notifier that still posts other sessions' asks while the window is key (fails on B). |
| `#1845.e254a496` With the window not key, an ask from A posts one | `notifier.test.ts`, `#1845.e254a496 …` | A loop that passes the open page's session whether or not the window is key (for example `looking_at` without its key check): A's ask posts nothing and the test fails naming it. A mutant of the key check, or a twin built that way, is that program. |

## How to run

On a Mac with a display, unlocked, by hand (the screen and Notification Center are shared; `lane.json` puts the
folder in its own lane):

```sh
npm ci && npm run build --workspaces       # the CLI at packages/cli/dist/main.js, which runs the hub and deep open
DEEP_APP_SIGN=<identity SHA-1> scripts/app-bundle   # target/DeepBuild.app (or $CARGO_TARGET_DIR/DeepBuild.app)
node node_modules/vitest/vitest.mjs run tests/acceptance/1845
```

Needs: `swiftc` (the tests compile `probe.swift` once into `$TMPDIR/dd1845-bin-<uid>/`); Accessibility permission for
the app running the tests (Terminal or the agent's host); DeepBuild allowed to notify in System Settings ›
Notifications, with Focus off; Screen Recording only for the pictures. No environment variables; `CARGO_TARGET_DIR`
is honoured as `scripts/app-bundle` honours it. Every process runs with `HOME` in a `/tmp/dh667-*` folder and is
stopped by the PID it started with. AC2 brings Finder to the front.
