# Acceptance tests for #5304: the hub notice's inset and the copy on the app's Set up, older-hub and update screens

Written first and blind, at base commit `ded4ab3592` (main, Merge pull request #5325; `cb7f02178a`, the base named for
this job, holds the same `crates/`, `packages/` and suites 41 and 2026: the two differ only in other suites' test
files), from issue #5304 (its three nits and three acceptance criteria) and the base, before any implementation. The
implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- Issue #5304. `node scripts/design-section.mjs --issue 5304` prints that it links no design section; the reference
  window is `docs/technical-design.md`'s (1512 × 982 points at 2×, light theme). #41's three screenshots and
  `docs/evidence/41/taste.json` are not in the base and were not read.
- At the base: `crates/deep-app/src/{hub_down,views,rows,empties,hub,record,record/opening,setup,main,plain}.rs`,
  `crates/deep-app/copy/en.json`, `crates/deep-replica/src/{main,snapshot}.rs`, `packages/cli/src/update-check.ts`, the
  clean look's space scale (`[4, 8, 12, 16, 24, 32]`), and the suites `41/app` (whose homes, stand-in hub, update server,
  runner and cleanup this suite imports), `41/update`, `2026` (the replica's first screen and its plants), `5213` and
  `1531` (plants and twins).

## How to run

With Node and cargo on `PATH`, the workspaces built, on macOS:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5304 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5304/tsconfig.json
```

- **Builds.** `helpers.ts` runs `scripts/lease cargo build --locked -q -p <crate> --bin <crate> --features env-plants` for
  `deep-replica` and `deep-app`, once each per process, and copies each to `$TMPDIR/da5304-bin-<uid>/<crate>-plants`.
  The clean runs use the same build with no `DEEP_HUB_PLANT`. `CARGO_TARGET_DIR` is honored.
- **Folders and processes.** Every HOME is a temp folder (#41's `makeHome`: a `deep` and a login shell of its own, and a
  login service stand-in that starts nothing). Nothing touches the real `~/.deepbuild`. Only what a test started is
  stopped, by PID. No real window, no network, no model.
- **Lanes.** `lane.json`: alone, since every file builds with cargo into this checkout's target; all four files are slow.
- Vitest writes `tests/acceptance/5304/node_modules/.vite/` under `--root`; delete it before committing.

## The surfaces

- **The sidebar** (AC1, AC2): `deep-replica --first-screen --out <dir> --appearance light` with HOME the test's home, at
  the reference window: its `snapshots/first-screen.json` (nodes with bounds in device pixels) and `screens/first-screen.png`.
  - *Hub down after Set up*: `~/.deepbuild/setup-finished.json` and `~/.deepbuild/app/hub.token`, nothing on the socket,
    no login service definition, so the notice is the line "The hub's login service isn't loaded." and the button
    "Restart the hub".
  - *Older hub*: the same home with #41's stand-in hub on `~/.deepbuild/hub.sock`, a hello with no contract and no
    features, so the sidebar draws the older-hub paragraph above the notice.
  - *First launch*: #41's `makeHome`, nothing of DeepBuild's in it; the screen shows the `Set up` button.
- **The older-hub paragraph** (AC3): `deep-app --hub-check` against the same stand-in hub, which prints the one screen the
  window shows (#41's `compat.test.ts`).
- **The update line** (AC3): `deep update --check` and `deep-app --check-for-updates`, offline (`DEEP_UPDATE_URL` a closed
  loopback port) in a home where no check succeeded, as `tests/acceptance/41/app/update-line.test.ts` runs them.

A missing surface is never a pass: no list, no Needs you heading, no notice with the hub down after Set up, fewer than two
paragraph lines above the notice, no Set up button on first launch, no older-hub screen or no couldn't-check line stops
the test `BLOCKED: …`.

### The judges

- **Lines up** (AC1): the leftmost ink pixel (any channel under 170) inside the list, over the rows of a node's bounds.
  The notice's line and its button each start within 2 pt of where the Needs you heading's text starts.
- **The gap** (AC1): ink runs between the "hub isn't answering" line under the heading and the notice. The runs above the
  notice's are the older-hub paragraph's lines; from the top of its last line to the top of the notice's first line is at
  least the paragraph's own line pitch plus the sidebar's gap, 8 pt (the space scale's step 1, the gap the paragraph keeps
  between its parts and the heading keeps above it), less 2.5 pt.
- **No hub notice** (AC2): no node named with "login service" and no button named "Restart the hub", anywhere in the tree.
- **As a value** (AC3): "none" or "never" right after "contract", "version" or "speaks", or ending a clause (before `.`,
  `,`, `;`, `:`, `!`, `?`, `)`, `]` or the line's end). An adverb ("it has never checked") is not a value, so a line that
  still says "never", as #41's suites need, passes.

### Plants

Selected by `DEEP_HUB_PLANT` and read through `deep_app::plain::planted` in the `env-plants` builds above. None exists on
the base; the implementer adds each.

| Plant | Build | Criterion | The wrong program | Must fail naming |
|---|---|---|---|---|
| `hub-notice-at-list-edge` | deep-replica | AC1 | the login-service notice, its line and its button, drawn at the list's edge and flush under what's above it, as the base draws it | `inset:` and `gap:` |
| `hub-notice-before-setup` | deep-replica | AC2 | the first-launch Set up screen shows the login-service notice, as the base does | the notice's nodes |
| `older-hub-says-contract-none` | deep-app | AC3 | the older-hub screen, for a hello with no contract, says the hub "speaks contract none", as the base does | `"none" as a value` |

AC3's update line needs no plant: `twins/says-last-check-never.mjs` stands in for `deep` on the home's login shell PATH
and prints the base's line, which the app relays. Each twin first holds the clean program to the same judge, so a program
that already fails can't make its plant look caught (it reads INCONCLUSIVE then, never a pass).

## Criterion to tests

IDs are `#5304.<first 8 hex of SHA-256 of the criterion's text, whitespace collapsed>` (`scripts/proof-change.mjs`).

| Criterion | ID | Test |
|---|---|---|
| AC1 the notice lines up with the sidebar rows and keeps the sidebar's gap to the paragraph above it | `#5304.8624fec4` | `inset.test.ts` (hub down after Set up: inset; older hub: inset and gap), `twins.test.ts` |
| AC2 the first-launch Set up screen shows no hub notice until Set up has run | `#5304.b3ae64cb` | `first-launch.test.ts`, `twins.test.ts` |
| AC3 neither line shows "none" or "never" as if it were a value | `#5304.b2505b78` | `copy.test.ts` (the older-hub paragraph; the update line from `deep` and from the app), `twins.test.ts` |

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **"The sidebar rows"** are read by where the Needs you heading's text starts: on these screens the list draws no ask or
   session row, and the heading, its rows and the older-hub paragraph all start there.
2. **"The sidebar's gap"** is 8 pt, the space scale's step 1.
3. **"Until Set up has run"** is read as a home with `setup-finished.json`; a setup that stopped is not pinned either way.
4. **"Neither line"** is the older-hub paragraph and the update line; both are checked for both words.

## Files

`helpers.ts`, `inset.test.ts` (AC1), `first-launch.test.ts` (AC2), `copy.test.ts` (AC3), `twins.test.ts` (the three
criteria's twins), `twins/says-last-check-never.mjs`, `lane.json`, `tsconfig.json`, `BASE-RUN.txt`.
