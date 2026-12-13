# Acceptance tests for #1464: the quiet check fails extra words, lines, colors and sizes on the real pages

Written first and blind (design: Dogfooding; Tests written first) at base commit `8be041a6ef` (Merge pull request #4866),
before any implementation. No implementation, other worktree, branch or PR was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job. `TASTE.json` is the one file here a
person's call changes.

## What was read

- Issue #1464 (`gh issue view 1464 --repo windoliver/deepbuild --comments`): Scope, eleven criteria, Proof. It has no
  comments.
- Epic #1453: The rules (1 to 15), What is never cut, How nothing breaks.
- The design sections it links (`node scripts/design-section.mjs --issue 1464`: States people see, Replica), and the
  design's "The quiet check" bullet.
- At the base: `scripts/quiet-check.mjs` (#4439's first cut), `scripts/lanes.mjs` (`checks`, the lint lane),
  `scripts/proof-change.mjs` (`criterionId`), `crates/deep-app/{safety.json,moves.json}`, `copy/en.json`
  (`card.evidence`, `arming.hold_still`), `src/plain.rs` (`planted`), `src/arming.rs` (when the hold-still note shows),
  `src/card.rs` (`card-send`, `card-option:<id>`, `card-step:<n>`), `src/rows.rs` (`needs-you-pop-out`),
  `src/views.rs` and `src/icons.rs` (the plants `fourth-text-size`, `page-fades-250ms`, `icon-18-on-page`),
  `src/address.rs` (`page/agents`); `crates/deep-replica/src/drive/see.rs` (`runs`, `icons`, `views`) and
  `fixtures/plain-words.events.jsonl`.
- The suites `tests/acceptance/4439/` (the check's CLI, plants, lane), `1461/` (`Replica`, `replicaBin`, moves.json,
  TASTE.json), `1592/` (TASTE.json, contact sheet), `1583/` (the safety list's path and shape), `1458/`, `1459/`, `1551/`
  (`timingProblem`, `inconclusive`).

## How to run

On macOS, Node 24, `npm ci --ignore-scripts`, cargo first on `PATH`:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 DA1464_SCREENS=<dir> \
  node scripts/throttle.mjs test --wait 10 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1464 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/1464/tsconfig.json
```

`deep-drive` is built through `tests/acceptance/1461/helpers.ts` (`replicaBin`): plain with `deep-app/test-confirm`, and
with `env-plants` too for a planted run, each copied out under its own name. A plant is chosen by `DEEP_HUB_PLANT`, which
the check's `deep-drive` inherits, and read through `plain::planted`. Every run of the check gets `--base <plain
deep-drive>`. The clean run reads both windows in light and dark and writes to `$DA1464_SCREENS` (a temp folder without
it); a planted run reads `--window 1512x982 --theme light` only. Each run has no `*API_KEY*` or `*AUTH_TOKEN*` variable
and its HTTP, HTTPS and ALL proxies point at a closed port, so a model call can't succeed. `lane.json` runs the folder
alone and lists `quiet.test.ts` timed and slow.

## Pinned here: the implementation must provide these

1. **The check's CLI:** `node scripts/quiet-check.mjs --drive <deep-drive> [--base <deep-drive>] [--theme light|dark]
   [--window <WxH>] [--safety <file>] [--moves <file>] [--out <dir>]`.
   - With no `--theme` and no `--window` it reads all four fixtures (`empty`, `busy`, `hub stopped`, `source
     unreadable`) at both windows, `960x640` and `1512x982`, in light and dark. Each flag given narrows it to that one.
   - `--base` is a `deep-drive` whose tree stands for the merge base's: a name its tree holds on a fixture, page, window
     and theme that `--drive`'s doesn't fails, unless a move records it. Without `--base` the check finds the merge
     base's tree itself (untested here).
   - `--safety` (default `crates/deep-app/safety.json`) and `--moves` (default `crates/deep-app/moves.json`) are read
     as given, rows not checked against the copy table.
   - Exit 0 with no finding, 1 with findings, 2 BLOCKED. Each finding is one line:
     `<fixture> · page <address> · window <WxH> · <theme> · rule <rule>: <what>. Fix: <fix>`.
   - `<rule>` is the number of #1453's rule (`1` to `15`), or for a measure with no number: `safety` (a row a page
     should show and doesn't), `names` (a name left the tree), `ids` (an ID, handle or hash drawn), `icons` (an icon's
     size), `figures` (a count or time not in tabular figures), `controls` (a button or switch drawn like the label
     beside it), `targets` (a target under 24 pt).
2. **The lint lane** (`checks` in `scripts/lanes.mjs`, `name: 'lint'`) has a command holding `scripts/quiet-check.mjs`.
3. **`--out <dir>`** writes `report.json`, `contact-sheet.png` (one picture of every page read, at both windows in light
   and dark) and one PNG per page read. `report.json` is `{"pages": [{"fixture", "page", "window", "theme",
   "picture"}], "findings": [<finding lines>]}`, `picture` a path under `<dir>`. It holds nothing that changes between
   two runs of one tree (no times, no temp paths), so a recorded taste call holds on the next run. The busy fixture's
   pages include an `ask/…`, a `session/…`, a `project/…`, `page/agents` and `page/decided`; the source-unreadable
   fixture's include `page/agents`.
4. **The safety list** is #1583's `crates/deep-app/safety.json`: rows `{"string": "<words>", "issue": "#<n>"}`. It holds
   a row whose string is `copy/en.json`'s `card.evidence` (the card's evidence node's name) and one whose string is
   `arming.hold_still` (the note a click on the card before it arms draws; the check makes that click).
5. **Recorded moves** are #1461's `crates/deep-app/moves.json`: rows `{"from": "<base's name>", "to": "<a name the tree
   holds now>", "by": "#<n>"}`.
6. **The busy fixture `crates/deep-replica/fixtures/quiet-busy.events.jsonl`**, launched as `{"from": "fixture",
   "fixture": <path>}`: sessions in one project, one of them untitled (no task title, no prompt, no name) whose session
   ID starts `01MCBH57`, and an open ask whose card draws its evidence, at least one option and at least one step's
   switch. `hub stopped` is the busy fixture with the hub stopped.
7. **Snapshot fields** for colors, fills, borders, lines, figures and motion are the implementer's; no test reads them.
   The tests read the check's output and the replica's `tree` and `runs`.

### Plants: `DEEP_HUB_PLANT` names read through `plain::planted` (in an `env-plants` build only)

| `DEEP_HUB_PLANT` | The wrong program | The finding it must give |
|---|---|---|
| `quiet-subtitle` | a session's page draws `Everything this session did, in one place`, a literal, under its title | rule `8`, the string, `page session/…`; with that string a row of `--safety`, exit 0 |
| `fourth-text-size` (#1458's) | a session's page draws its title at 17 pt | rule `4` |
| `quiet-second-accent` | the box's send control is drawn in a hue no role of the look gives | rule `5` |
| `quiet-row-border` | each list row is drawn inside a 1 pt border | rule `7` |
| `quiet-title-status-color` | a session's page title is drawn in its state's status color | rule `5` |
| `quiet-phrase-three-times` | a session's page draws one chrome phrase three times | rule `9` |
| `quiet-card-no-evidence` | the question card draws no evidence | rule `safety`, the `card.evidence` row's string |
| `quiet-card-no-hold-still` | a click before the card arms draws no hold-still note | rule `safety`, the `arming.hold_still` row's string |
| `quiet-row-drops-name` | the list's session rows have no accessible name | rule `names`, a dropped name; with each in `--moves`, exit 0 |
| `stage-calm-while-hub-down` (#4439's) | with the hub down, pages read calm and empty | a `hub stopped · page <address>` finding under rule `11` |
| `quiet-hub-down-counts-0` | with the hub down, the Needs you count reads 0 | a `hub stopped · page <address>` finding under rule `11` |
| `quiet-status-strip` | a session's page adds a strip, node id `status-strip`, saying how many checks run | a `busy · page …` finding naming `status-strip` |
| `quiet-proportional-time` | a row's time is drawn in proportional figures | rule `figures` |
| `icon-18-on-page` (#1592's) | a session's page draws an icon at 18 pt | rule `icons` |
| `page-fades-250ms` (#1458's) | a session's page fades in over 250 ms | rule `15` |
| `quiet-row-draws-id` | the untitled session's row draws `Session 01MCBH57` | rule `ids`, `Session 01MCBH57`, the node `session:01MCBH57…` |
| `quiet-pop-out-as-text` | `needs-you-pop-out` is drawn at rest as the words Pop out in the secondary text color, with no fill, border or icon | rule `controls`, `needs-you-pop-out` |
| `quiet-card-controls-alike` | the card draws `card-send`, each `card-option:<id>` and each `card-step:<n>` switch the same, with no fill, border or mark | rule `controls`, one finding naming `card-send`, `card-option:` and `card-step:` |
| `quiet-target-18` | `needs-you-pop-out` is laid out at 18 × 18 pt | rule `targets`, `needs-you-pop-out` |

Each twin first needs the clean run to pass, so a plant the build doesn't read never passes its twin.

## Criterion to tests (all in `quiet.test.ts`)

| Criterion | ID | Tests |
|---|---|---|
| AC1 a planted subtitle fails rule 8; on the safety list it passes | `#1464.4162c2f9` | `quiet-subtitle` fails naming the string, the page and rule 8; the same with it on the safety list passes |
| AC2 a fourth size, a second accent, a row's border, a status-colored title, a phrase three times each fail | `#1464.e175058b` | one twin each, naming rules 4, 5, 7, 5, 9 |
| AC3 a card missing its evidence or hold-still note fails, naming the row | `#1464.db598f87` | the safety list holds both rows; both plants fail naming their row |
| AC4 a dropped accessible name fails, naming it; with a recorded move it passes | `#1464.eca90964` | `quiet-row-drops-name` fails naming a row's name read from the clean replica, and passes with moves for each |
| AC5 hub stopped: a page reading empty or counting 0 fails, naming the page | `#1464.f3abe7be` | `stage-calm-while-hub-down` and `quiet-hub-down-counts-0` each give a hub-stopped rule 11 finding with its page |
| AC6 a status strip on a passing page fails, naming it | `#1464.5a83bf4e` | `quiet-status-strip` gives a busy finding naming `status-strip` |
| AC7 under 60 s on the reference Mac, replica pictures, no model | `#1464.b4151b2e` | the lint lane lists the check; the clean run passes with no model reachable, under 60 s, each page with its PNG |
| AC8 a proportional time, an 18 pt icon, a page transition each fail | `#1464.cc644676` | one twin each, naming `figures`, `icons`, `15` |
| AC9 an untitled session's ID is never drawn; a row drawing it fails | `#1464.1c706dcb` | the replica's runs on the list and the untitled session's page hold no part of its ID; `quiet-row-draws-id` fails naming the node |
| AC10 Pop out as text, alike card controls, an 18 pt target each fail | `#1464.e971c411` | one twin each, naming `needs-you-pop-out`, the three card controls, `needs-you-pop-out` |
| AC11 shown to you: the report and contact sheet from the run | `#1464.47db74f7` | the run's report covers four fixtures × two windows × two looks and the pages above, with no finding, and its contact sheet; then `TASTE.json`: no call, an anonymous one or one on other files is INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these files passes |

IDs are `scripts/proof-change.mjs`'s criterionId of each criterion's text as the issue reads now. The Proof line's "the
shipped pages passing with no allowance beyond the safety list" is AC7's clean run: no flag but `--base` and `--out`.

## Conflicts with settled rules, and the reading chosen

1. **Which two windows.** The epic says "the default and the reference window"; #1461 pins 960 × 640 (where the app
   opens) and 1512 × 982; #4439's suite runs the check at `800x600` and `1512x982`. Reading: the defaults are `960x640`
   and `1512x982`; `--window` still takes any size, so #4439's runs stand.
2. **#4439 runs the check with `--theme` and `--window` and no `--base`.** Its CLI stays valid: the new flags are
   optional and add to it.
3. **"Compares the tree with the merge base's" in a test.** A test can't make a merge base hold a plant, so `--base`
   names a binary that stands for it, the plain build of the same tree, and "the change's record" is
   `crates/deep-app/moves.json` (#1461 Pinned 7), overridden with `--moves` so the test needn't edit the repo.
4. **The safety list's path and shape** follow #1583's blind pin (`crates/deep-app/safety.json`, `string`, `issue`),
   overridden with `--safety` for AC1's passing half.
5. **The hold-still note shows only on a click before the card arms** (#1808, `arming.rs`), so it's never drawn at rest.
   Reading: the check makes that click on the busy fixture's card; the row is `arming.hold_still`'s string. The card's
   evidence is record content, so its row is the evidence node's name, `card.evidence`.
6. **Rule numbers.** A second accent and a status color on a title are both rule 5 (One accent); a border around a row
   is rule 7; a page transition is rule 15 (Still chrome). The Scope's measures #1453 doesn't number get words (Pinned
   1). AC6 names no rule, so its test reads only that the finding names the new surface.
7. **Plants reused**: `fourth-text-size`, `page-fades-250ms` (#1458), `icon-18-on-page` (#1592) and
   `stage-calm-while-hub-down` (#4439) already build these wrong programs at the base; their suites keep them.
8. **The busy fixture.** The base's `plain-words.events.jsonl` has no untitled session and other suites pin it, so the
   check's busy fixture is a new file (Pinned 6).
9. **"Under 60 s on the reference Mac".** One reading of the clean run's wall time, builds excluded, over all four
   fixtures, both windows and both looks with `--base`. At or over 60 s it fails only on a fit, quiet reference Mac
   (`timingProblem`), else INCONCLUSIVE. "No model call" is read as passing with no model reachable.
10. **Shipped pages.** The epic lists ask, session, project, first launch, Numbers, Index, Agents, wiki, Decided and
    document; only the addresses the base names are pinned (`ask/`, `session/`, `project/`, `page/agents`,
    `page/decided`).

## Files

- `helpers.ts`: criterion IDs, plant names, paths, the check's runner, the busy fixture's replica read.
- `quiet.test.ts`: every criterion; one clean run shared, one run a plant.
- `TASTE.json`: AC11's taste call, unrecorded. `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
