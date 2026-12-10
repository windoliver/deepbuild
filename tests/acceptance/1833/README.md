# Acceptance tests for #1833: watch-only until you approve, the signed and notarized app, and the 8-hour soak

Written blind at base `1c55869618`, before any implementation, from issue #1833's body, the design section it links
(How it installs, in `docs/technical-design.md`) and the base's files. No branch, pull request, other issue's comments
or other session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job.

## Criterion to tests

Each test's name starts `AC<n> #1833.<8 hex>`: the first 8 hex of the SHA-256 of the criterion's text, trimmed and
with white space collapsed, as `scripts/proof-change.mjs` computes `criterionId`. A test marked `(wrong program)` runs
the criterion's own judge on a planted wrong program and expects it to fail, naming what the criterion says.

| AC | ID | Criterion, in short | Tests | Wrong program |
| --- | --- | --- | --- | --- |
| AC1 | `#1833.a6291366` | watch-only until a repo's checks are approved; fast safety rules from install | `tests/acceptance/19/setup/watchonly.test.ts` (the issue's Proof names it; not duplicated here) | its own `gates-before-approval` twin |
| AC2 | `#1833.d264a48e` | clean Mac, no Node or npm: one Set up click, nothing else asked | `clean-mac.test.ts` AC2 | a record holding `ask.created` after Set up |
| AC3 | `#1833.3436ed4e` | app download under 80 MB, setup under 30 s on a clean Mac | `clean-mac.test.ts` AC3 (download size; Set up time) | a download of 80,000,001 bytes |
| AC4 | `#1833.95e1859e` | after an update: designated requirement and assessment are the release's; the notification grant holds | `update-signature.test.ts` AC4 | `DEEP_APP_PLANT=updater-resigns-ad-hoc` |
| AC5 | `#1833.fb18eabe` | Set up from Finder with `deep` and runtime only on the login shell's PATH; an unreadable login shell is named | `tests/acceptance/41/app/finder.test.ts` (same criterion text, so the same ID, `#41.fb18eabe`; not duplicated here) | its missing, failing and hung login shells |
| AC6 | `#1833.39fce63d` | full 8-hour soak, 30 sessions, within 10% of hour one | `soak.test.ts` AC6 | `DEEP_HUB_PLANT=leak-file-per-session` |
| AC7 | `#1833.010615cf` | every Mach-O the per-platform package extracts passes `codesign --verify --strict` and names the Developer ID | `package-signing.test.ts` AC7 | a package whose `bin/deep-hook` is signed ad hoc |
| AC8 | `#1833.bff357be` | the three screenshots, shown to you, one recorded taste call | `tests/acceptance/41/app/screens.test.ts` (same criterion text, so the same ID, `#41.bff357be`; its call is read from `docs/evidence/41/taste.json`) | its taste-call judge |

## Surfaces

Named by the issue or the design, or already at the base:

- **The release folder** `node scripts/release.mjs tag --out <dir>` writes: `manifest.json`, `manifest.json.sig`, the
  npm archives and the app download `DeepBuild-<version>.zip`, each listed in the manifest's `archives` by `name` and
  `file`; the app's entry is named `DeepBuild.app`.
- **`codesign`** (`--verify --strict`; `-d -vvv -r-` for the `Authority=` lines and the designated requirement) and
  **`spctl --assess --type execute -vv`** for the platform's assessment (`source=Notarized Developer ID`).
- **`deep-app --set-up`**, the Set up click headless (#41's finder suite pins it), run from the app's
  `Contents/MacOS` with the environment launchd gives an app opened by Finder.
- **The installed version** `~/.deepbuild/versions/current/bin/deep` and the hub's socket `~/.deepbuild/hub.sock`
  (design: Starting from nothing); the record `~/.deepbuild/ledger.db`, its `events` table, where an ask is an
  `ask.created` event.
- **The soak** `benchmarks/hub-soak.mjs`, through `tests/acceptance/41/soak/run-soak.ts`: 30 sessions, its baseline
  the first reading after the first eighth of the run (hour one of eight), and `leak-file-per-session`, a plant
  `packages/hub/src/plant.ts` already has.

Pinned here, since the issue and the design name no updater:

- `deep-app --update-from <release folder>`: the installed app's updater; it checks the folder's signed manifest and
  replaces the bundle it runs from with the folder's app download, exit 0.
- `deep-app --notification-grant`: one JSON line `{"authorization": "<status>"}`, the app's notification
  authorization as the system reports it (`authorized`, `denied`, `notDetermined`, ...).
- `DEEP_APP_PLANT=updater-resigns-ad-hoc`: the planted updater, which re-signs the new app ad hoc.

## Settings

| Variable | What it names | Without it |
| --- | --- | --- |
| `DEEP_1833_RELEASE` | the signed release's folder | AC2, AC3 (download, setup), AC4, AC7 read BLOCKED |
| `DEEP_1833_PREVIOUS_RELEASE` | the release before it, signed with the same Developer ID | AC4 reads BLOCKED |
| `DEEP_1833_DEVELOPER_ID` | the release's identity as codesign shows it: `Developer ID Application: <name> (<team>)` | AC4 and AC7 read BLOCKED |
| `DEEP_1833_SOAK_MS` | the soak's length; 8 hours when unset | a shorter soak still judges its numbers, then reads INCONCLUSIVE |

- **Clean Mac.** AC2 and AC3's Set up run only where no `node` or `npm` is in `/usr/local/bin`, `/opt/homebrew/bin` or
  on the login shell's PATH; anywhere else they read BLOCKED, naming what was found. Run the suite with a Node kept off
  every PATH. Set up runs on a temp HOME; its login services are booted out by label when the file ends.
- **The notification grant** is a person's click. With none made before the update, AC4 reads INCONCLUSIVE.
- **Load.** Set up past 30 s under a 1-minute load at or above the core count reads INCONCLUSIVE, naming the load.

## How to run

With Node 24.22 first on `PATH` and the workspaces built (`npm ci`, then `npm run build --workspaces`):

```sh
DEEP_1833_SOAK_MS=120000 node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1833 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1833/tsconfig.json
```

Leave `DEEP_1833_SOAK_MS` unset for the criterion's 8-hour soak. The named suites run as their own folders say:

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/19/setup watchonly --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/41/app finder screens --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

## Not covered here

- AC3's comparison with the merge base: these tests judge the limits the criterion gives, 80 MB and 30 s; the
  merge base's own figures are the budget lane's to report beside them.
- AC5's test account is #41's stand-in, a temp HOME with its own login shell profile; this Mac has no second account.
