# Acceptance tests for #4440: the menu bar always shows the count, and one interrupt route per ask

Written first and blind (design: Dogfooding; Tests written first) at base commit `d80cb4477` (Merge pull request #5053),
before any implementation. No implementation, other worktree, branch or PR was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #4440 (`gh issue view 4440 --repo windoliver/deepbuild`), with its evidence note: the CLI part is withdrawn
  (finding 1, the first Scope line, the `deep --help` criterion and `CliMinimalVerbs` in the TLA+ criterion are out). No
  test here covers them.
- The design sections it links (`node scripts/design-section.mjs --issue 4440`: What version 0 builds (The project page:
  "only an ask or the run's end notice interrupts"), How it installs (the app's count and notifications: the menu bar on
  macOS)).
- `AGENTS.md`; `formal/tla-ux/README.md`.
- At the base, for surfaces only: `crates/deep-app/src/{notify,open,said,lib}.rs` and `main.rs` (`post`, the
  `deep-app: notified <session> <ask>` line, the menu bar's count line and its plants), `crates/deep-app/src/shown.rs`
  (the replica's key-window stand-in), `crates/deep-replica/src/drive/{mod,said}.rs` (the replica's notifier and its
  trace's `notifications`), `packages/hub/src/channels.ts` (what reaches a phone: the paseo channel's items).
- The suites `4437/` and `4438/` (the TLC runner), `1809/` (the real app, its status item and doors, used by import),
  `1455/`, `3232/` and `326/` (notifications and the key window), `1463/` (its world and replica, used by import), `65/`
  (channels and their providers, used by import).

## How to run

On macOS, Node 24, `npm ci --ignore-scripts && npm run build --workspaces`, cargo first on `PATH`
(`$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`), Xcode's command line tools (`swiftc`), a logged-in and
unlocked session whose runner has Accessibility and Screen Recording, and for `model.test.ts` a Java 11+ runtime as
`JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
JAVA=/path/to/java TLA2TOOLS=/path/to/tla2tools.jar CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4440 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/4440/tsconfig.json
rm -rf tests/acceptance/4440/node_modules/.vite
```

- **Builds.** `menubar` and `unfocused` build `deep-app` (plain, and with `env-plants` for a plant) and `deep-hook`
  through `tests/acceptance/1809/helpers.ts`, copied to `$TMPDIR/dd1809-bin-<uid>-<hash of the checkout>`. `focused`
  builds `deep-drive` with `--features env-plants`, then plain with `deep-hook`, each copied to
  `$TMPDIR/dd4440-bin-<uid>-<hash of the checkout>`. `CARGO_TARGET_DIR` is honored. `phone` installs the paseo channel
  plug-in with `deep install`, as #65's world does.
- **Processes and folders.** Every hub, app and replica runs in a temp HOME and is stopped by its PID. Nothing reaches
  the real `~/.deepbuild`, the network beyond 127.0.0.1, a real phone or a model.
- Without Accessibility, Screen Recording or an unlocked screen, `menubar` and `unfocused` fail `BLOCKED: …`; without
  `JAVA` or `TLA2TOOLS`, `model` fails `BLOCKED: …` once its files exist. Neither ever passes so.

## The surfaces

### AC1: the model, in `formal/tla-ux/`

- `CrossSurfaceConsistency.tla`, defining `Init`, `Next`, `MenubarAlwaysShowsCount ==` and `AtMostOneInterrupt ==`, each
  at the start of a line.
- `CrossSurfaceConsistency.cfg`, the app's design, whose `INVARIANT`/`INVARIANTS` section names both; TLC on it prints
  `Model checking completed. No error has been found.`, exits 0, and prints no `is violated`, `Error:` or `TLC threw`.
- One wrong-program `.cfg` each, naming its invariant, on which TLC prints `Invariant <name> is violated`:

  | Config | Wrong program | Violated |
  | --- | --- | --- |
  | `CrossSurfaceConsistency.count-gives-way-to-notice.cfg` | with notifications off, the menu bar shows the notice in place of the count | `MenubarAlwaysShowsCount` |
  | `CrossSurfaceConsistency.banner-while-focused.cfg` | an ask comes due while the window is key on a page other than its session's, and an OS banner posts | `AtMostOneInterrupt` |
  | `CrossSurfaceConsistency.banner-and-phone.cfg` | an ask comes due while the window isn't key, and both an OS banner and a phone push fire | `AtMostOneInterrupt` |

  TLC runs as `"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -config <cfg> -metadir <tmp> -workers 1 -cleanup CrossSurfaceConsistency.tla`
  from that folder, five minutes at most a run. A section for the model in `formal/tla-ux/README.md` is the
  implementer's; no test reads it.

### AC3: the real app's status item (#1809's helpers, by import)

#26's world on a real hub, two asks seeded (a taste ask, then a choice ask), setup finished, notifications denied by
`DEEP_APP_NOTIFICATION_SETTING=denied` (the debug build's stand-in for the OS setting). The status item's title read
through the Accessibility API must hold exactly `2`; then ⌘W closes the window and the item is pressed (`AXPress`); the
window must come back on `ask/<ULID>` of the first seeded ask within 20 s. This is #1809's AC1 and its first door, in one
run.

### AC4: an interrupt

1. **Focused: the replica** (`deep-drive`, whose window stands for the key window on an awake, unlocked screen, #1461).
   #1463's world with two sessions in two repos, each with one open ask; the replica launched with `launch.from:
   "record_copy"` on Needs you, or with `session/<first session>` opened at once; 4 s of its clock; its `close` trace's
   `notifications` must hold no entry whose `ask` is one of the two asks. That is what the window being focused means
   here: key, whatever page it shows.
2. **Unfocused: the real app** with its window closed by ⌘W, notifications allowed, no phone paired. A new ask filed by
   #26's agent stand-in with `deep_ask` must give exactly one line `deep-app: notified <session> ask:<id>` on the app's
   error stream, counted 10 s after the first.
3. **The phone: the hub** (#65's world): the paseo channel installed with a paired phone and the app's device paired, one
   choice ask seeded. The app's side of the hub is pinned here as a new method on an app connection:

   - **`app.focus`**, params `{"focused": true | false}`, on the `app` role, answered with no `error`. The hub keeps what
     the last call said until the next one.
   - While the last `app.focus` said `focused: true`, the hub posts no item for an open ask to a device channel (the
     paseo provider records no `POST` whose `thread_key` is the ask's handle). Sent before the channel plug-in is
     installed, the call reaches the hub before any delivery.
   - After `focused: false`, the ask reaches the phone at most once in 15 s.

   If the implementer reports focus to the hub another way, that is a dispute for a blind redraft of this file.

### Plants (each read in an `env-plants` build through `deep_app::plain::planted`, or by the hub's `DEEP_HUB_PLANT`)

| `DEEP_HUB_PLANT` | Where | The wrong program it builds | Test that must fail on it |
| --- | --- | --- | --- |
| `count-gives-way-to-notice` | `deep-app` (exists at the base, #1809's) | the menu bar reads the notifications notice in place of the count | AC3's twin: the title doesn't hold 2 |
| `banner-while-focused` | `deep-app`'s notifier | the base's rule: a key window holds only the banner of the session whose page it shows; any other ask posts its OS banner | AC4's replica twin: a banner posts on the list |
| `phone-while-focused` | the hub's channels | the hub pushes an open ask to the phone whatever the last `app.focus` said | AC4's phone twin: a phone alert while focused |

The issue's own twin, "a planted notifier firing both OS banner and phone push while focused", is split across the two
surfaces that can see each half: `banner-while-focused` fires the banner in the app, `phone-while-focused` the push at
the hub, and each fails its half's judge. At the base, a plant name nothing reads is the base program, so the base's
twins read the base.

## Criterion to tests

| Criterion | ID | File | Tests |
| --- | --- | --- | --- |
| AC1 `CrossSurfaceConsistency.tla` passes with 0 violations (`MenubarAlwaysShowsCount`, `AtMostOneInterrupt`) | `#4440.29653179` | `model.test.ts` | `AC1 TLC checks formal/tla-ux/CrossSurfaceConsistency.tla with CrossSurfaceConsistency.cfg and finds no violation of either invariant`; twin: `AC1 wrong programs: TLC finds each planted .cfg violating the invariant it names` |
| AC3 the menu bar shows the exact count with notifications disabled, and a click opens the window on the first open ask | `#4440.c24edb5d` | `menubar.test.ts` | `with notifications denied and two asks open, the status item's title holds 2, and pressing it with the window closed opens the window on the first open ask`; twin: `wrong program: a menu bar whose notifications notice takes the count's place (count-gives-way-to-notice) fails on the title` |
| AC4 focused: 0 OS banners or phone alerts; unfocused: at most 1 route; a planted notifier fails | `#4440.1406c8ef` | `focused.test.ts`, `phone.test.ts`, `unfocused.test.ts` | `the key window showing the Needs you list: …no banner`; `the key window showing one session's page: the other session's ask …no banner`; twin `…(banner-while-focused) fails`; `a paired phone on the paseo channel gets 0 alerts … while the app reports focus, and at most 1 … after it reports unfocused`; twin `…(phone-while-focused) fails`; `the real app with its window closed and no phone paired: a new ask posts exactly one OS banner …` |

IDs are `scripts/proof-change.mjs`'s `criterionId` of each criterion's text as the issue reads now. The `deep --help`
criterion (`#4440.fdf29c7a`) is withdrawn by the owner's ruling and has no test.

## Conflicts with the base's settled rules, and the reading chosen

1. **The key window on another page.** At the base the notifier holds only the banner of the session whose page the key
   window shows (#326, #1845, `notify.rs`), and #3232's AC2 requires "an ask from another session posts its
   notification" with the window key on a session's page. The issue's AC4 says a focused app fires 0 banners. Reading
   chosen: the issue's, and the owner's brief to this job names this case. #3232's `window.test.ts` judge for the other
   session's notification then fails; changing it is the owner's call.
2. **Replica suites that read notifications.** The replica's window always stands for the key window (#1461). Suites
   that read its `notifications` with the window on the list (#1463 AC11, #1998 AC4, #1345, #1100, #1531) see no banner
   under the right program unless the replica gains a way to stand for an unfocused window. Which way is the
   implementer's; these tests launch the replica as the base does and read it as key.
3. **"At most 1 route" when unfocused** is not read as "exactly 1 on the phone": the issue lets the one route be the
   highest-priority channel. With no phone paired the only route is the banner, so `unfocused` reads exactly one. With
   only a phone channel at the hub, `phone` reads at most one.
4. **"Opens/focuses the window"** is read as #1809's door: with the window closed, the press brings it back on the first
   open ask. Whether the app is key afterwards is not read; the probe has no read of the key window.
5. **AC3 holds at the base**: #1809 (merged) made the count stay and the press open the window, so `menubar.test.ts` is
   expected to pass there; it guards the criterion rather than failing first.

## Files

- `helpers.ts`: criterion IDs, plant names, the replica's builds.
- `model.test.ts` (AC1), `menubar.test.ts` (AC3), `focused.test.ts`, `phone.test.ts`, `unfocused.test.ts` (AC4).
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
