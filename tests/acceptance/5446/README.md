# Acceptance tests for #5446: the hub notice's recovery guidance names the side that is too old and its fix

Written first and blind, at base commit `5a2aa8ea13` (main, Merge pull request #5505), from issue #5446 (its three
acceptance criteria and its Proof section) and the base, before any implementation. The implementing agent does not
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5446, and `node scripts/design-section.mjs --issue 5446`: Socket roles and contract versions, How it installs.
- At the base: `packages/hub/src/compat.ts` (which side is older, `HUB_FIX`, `CLIENT_FIX`),
  `crates/deep-app/src/hub.rs` (`CONTRACT`, `older`), `crates/deep-app/src/record.rs` (`OLDER`, `connect`),
  `crates/deep-app/src/views.rs` (where `hub-older` is drawn, `control`), `crates/deep-app/src/hub_down.rs` (`place`,
  `section`, `press`), `crates/deep-app/copy/en.json`, `crates/deep-replica/src/snapshot.rs`, and the suites
  `tests/acceptance/5304` and `tests/acceptance/41/app`, whose surfaces this suite imports.

## How to run

With Node and cargo on `PATH`, the workspaces built, on macOS:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5446 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5446/tsconfig.json
```

- **Builds.** #5304's `helpers.ts` builds `deep-replica` with `--features env-plants` through `scripts/lease`, once per
  process; the clean runs use the same build with no `DEEP_HUB_PLANT`.
- **Folders and processes.** Every HOME is a temp folder (#41's `makeHome`). Nothing touches the real `~/.deepbuild`.
  Only what a test started is stopped, by PID. No real window, no network, no model.
- **Lanes.** `lane.json`: alone, since every file builds with cargo into this checkout's target; all four files are slow.
- Vitest writes `tests/acceptance/5446/node_modules/.vite/` under `--root`; delete it before committing.

## The surfaces

`deep-replica --first-screen --out <dir> --appearance light` with HOME the test's home (#5304's `firstScreen`): its
`snapshots/first-screen.json`, the accessible nodes with roles, names and bounds.

- *Older hub*: #5304's `setUpHome` with #41's `standInHub` on `~/.deepbuild/hub.sock`, hello
  `{ contract: '0.0', features: [] }`; and a second hello on the app's own `CONTRACT` (read from
  `crates/deep-app/src/hub.rs`) listing no method, the other way a hub is too old (`hub.hub_missing`).
- *Older app*: the same home, hello `{ contract: '<CONTRACT major + 1>.0', features: [] }`.
- *Compatible, stopped service*: `setUpHome`, nothing on the socket, no login service definition.
- *First launch*: `makeHome`, nothing of DeepBuild's in it.

A missing surface is never a pass: the replica not drawing, no sidebar list, no Needs you heading, or no Set up button on
first launch stops the test `BLOCKED: …`.

### The judges

The *guidance* is the named nodes inside the sidebar list below the Needs you heading, in tree order. Its *main action*
is its first button (with no button, the first node naming an update or a restart).

- **Older hub** (AC1): the main action names the update (`update` or `upgrade`); in the guidance's reading order no
  restart is named before the first update; and a restart (`restart`, `relaunch`, `start it again`) is named in the main
  action after its update word or in a node after it. A main action that restarts alone fails as `primary:`.
- **Older app** (AC2): some node names both an update and the app, and doesn't name the hub as what to update or
  restart; no button names a restart or the hub; no node says "update/restart the hub".
- **Stopped service** (AC3): the base's existing path stays: the line "The hub's login service isn't loaded." and the
  main action the button "Restart the hub", with no node naming an update.
- **First launch** (AC3): no node named with "login service" and no button naming a restart, an update or the hub.

### Plants

Selected by `DEEP_HUB_PLANT` and read through `deep_app::plain::planted` in the `env-plants` build of `deep-replica`.
`hub-notice-before-setup` exists on the base (#5304); the implementer adds the other three.

| Plant | Build | Criterion | The wrong program | Must fail naming |
|---|---|---|---|---|
| `older-hub-restart-only` | deep-replica | AC1 | an older hub's notice offers "Restart the hub" as its main action, with no update in the accessible guidance, as the base draws it | `primary:` |
| `older-app-restart-hub` | deep-replica | AC2 | an older app's notice offers "Restart the hub" and never names the app as what to update, as the base draws it | `names the hub:` and `app to update:` |
| `stopped-hub-says-update` | deep-replica | AC3 | a compatible stopped hub's notice leads with the older hub's update guidance, the over-reach a fix for AC1 can make | `existing path:` |
| `hub-notice-before-setup` | deep-replica | AC3 | the first-launch Set up screen shows the hub-down notice and its Restart the hub button, as the base before #5304 did | the action's node |

Each twin first holds the clean program to the same judge, so a program that already fails can't make its plant look
caught (it reads INCONCLUSIVE then, never a pass).

## Criterion to tests

IDs are `#5446.<first 8 hex of SHA-256 of the criterion's text, whitespace collapsed>` (`scripts/proof-change.mjs`).

| Criterion | ID | Test |
|---|---|---|
| AC1 When the hub is too old, the primary recovery guidance names the update first and identifies the subsequent restart step. Restart alone is never presented as the complete fix. | `#5446.2484c8ad` | `older-hub.test.ts` (older contract; app's contract with no method listed), `twins.test.ts` |
| AC2 When the app is too old, the guidance identifies the app as the component to update. | `#5446.cbcdb8f6` | `older-app.test.ts`, `twins.test.ts` |
| AC3 A compatible, stopped service keeps its existing recovery path. A first launch before setup still has no misleading hub-down action. | `#5446.84ca15c7` | `stopped-and-first-launch.test.ts`, `twins.test.ts` (two twins) |

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **"Primary recovery guidance"** is the first button in the sidebar's hub guidance: the replica's tree carries no
   prominence, and the notice draws its one main control first.
2. **The guidance must be accessible.** The base draws the older-hub paragraph (`hub-older`) as plain text with no
   accessible node, so only what reaches the tree counts as guidance.
3. **"Existing recovery path"** is the base's: the not-loaded line and the Restart the hub button. It assumes the test
   Mac allows DeepBuild's login item, as #5304's suite does; otherwise the base shows "Open Login Items" there.
4. **What the main action does and reconnection clearing the notice** (the issue's Proof) are not judged here: they are
   the implementer's recorded proof, with #5304's suite rerun for the baseline layout.

## Files

`helpers.ts`, `older-hub.test.ts` (AC1), `older-app.test.ts` (AC2), `stopped-and-first-launch.test.ts` (AC3),
`twins.test.ts` (the four twins), `lane.json`, `tsconfig.json`, `BASE-RUN.txt`.
