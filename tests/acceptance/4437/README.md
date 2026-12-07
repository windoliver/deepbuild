# Acceptance tests for #4437: Select is strictly read-only, no dead-end preferences, no tab or dock chrome

Written first and blind (design: Dogfooding; Tests written first) at base commit `d26dfa8e4` (Merge pull request #4637),
branch `issue-4437-acceptance`, before any implementation. No implementation, other worktree, branch or PR was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #4437 (`gh issue view 4437 --repo windoliver/deepbuild`): its evidence note, Scope, four criteria, Proof, and its one
  comment. The design section it links (`node scripts/design-section.mjs --issue 4437`: Keymap, placement, window).
- The owner's rulings given with this job, which narrow the issue and are read as part of it:
  1. `⌘,` (the `Preferences` action in `crates/deep-app/src/actions.json`) stays; only the dead-end `Appearance` and `Keys`
     preference entries go. #1462's AC15 keeps passing.
  2. A plug-in view command (`Entry::Command`, the board fixture's `Refresh board`) chosen in ⌘K doesn't run: choosing it,
     by Return or a click, makes no `command.run` or other write call to the hub, and pre-fills the box (`box-draft`) with a
     verb preview naming the command; nothing is sent until Return in the box. Mutating table actions with keys of their own
     (Pause ⌘., Later ⌘L) chosen from ⌘K are out of scope.
  3. The shell becomes a plain two-region split, list | page. The JS `DockArea.register_panel` API extension and fixture
     panels use keeps working.
  4. A TLA+ model `formal/tla-ux/FourOperatorClosure.tla` with `SelectIsStrictlyReadOnly` and `NoDeadEndPreferences`, a
     passing `.cfg` and wrong-program `.cfg`s TLC must reject, as `formal/tla/README.md` lays out.
- `AGENTS.md`; `docs/parallel-proof.md` (a suite's `lane.json`); `formal/tla/README.md`; at the base
  `crates/deep-app/src/{commands,words,installed,views,open}.rs`, `views/{layout,cached_panels}.rs`, `actions.json`,
  `Cargo.toml` (features); `crates/deep-replica/src/drive/{mod,locate}.rs`; the suites `tests/acceptance/1462/`,
  `1462-redraft-ac2/`, `1998/`, `1459/` (its `needs-you-by-id` view) and `4469/model.test.ts` (TLC's runner).

## How to run

On macOS, Node 24, the workspaces built (`npm ci --ignore-scripts && npm run build --workspaces`), cargo first on `PATH`
(`$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`), and for `model.test.ts` a Java 11+ runtime as `JAVA` and the
TLA+ tools' jar as `TLA2TOOLS`:

```sh
JAVA=/path/to/java TLA2TOOLS=/path/to/tla2tools.jar CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4437 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/4437/tsconfig.json
rm -rf tests/acceptance/4437/node_modules/.vite
```

`helpers.ts` builds `deep-drive` (`-p deep-replica --bin deep-drive`) plain and with each plant as `deep-app/<plant>`,
copies each out of `target/debug` under its own name into `$TMPDIR/dd4437-bin-<uid>/`, then rebuilds it plain. Each
replica runs in a `/tmp/dh26-…` home; it is stopped by the PID it was started with. Nothing reaches the real
`~/.deepbuild`, the network or a model. Without `JAVA` or `TLA2TOOLS` the TLC tests fail `BLOCKED: …`, never pass.
`lane.json` runs the folder alone, since its plant builds rewrite the shared `deep-drive` in `target/debug`, and lists the
three replica files as slow (a cold build of each plant takes minutes).

Adapted from `tests/acceptance/1462/` (its `helpers.ts`: `Replica`, `Drive`, `writes`, `hits`, `byId`, `fixtureCopy('board')`,
`BOARD_VIEW`, `BOARD_COMMAND`, used by import) and `tests/acceptance/4469/model.test.ts` (how TLC is run and read).
`fixtures/needs-you-panel/main.js` is `tests/acceptance/1459/fixtures/views/needs-you-by-id/main.js` with its comments removed.

## The surfaces

- **The replica** (`deep-drive`, headless, on #1462's fixture record: four sessions, three open asks), for AC2–AC4. What the
  app sent its hub is the `hub` list of `see`'s reply; a write is any method but a read, by #1462's `writes`
  (`*.read`, `hub.health`, `health`, `stream.subscribe`, `ask.card`, `views.installed` are reads). The box's draft is the
  value of the node `box-draft`; ⌘K's entries are the `list_box_option`s under `command-list`.
- **TLC** on the shipped model, for AC1.

### Pinned here: the implementation must provide these

1. **The model's files** (AC1), all in `formal/tla-ux/`:
   - `FourOperatorClosure.tla`, defining `Init`, `Next`, `SelectIsStrictlyReadOnly ==` and `NoDeadEndPreferences ==` each at
     the start of a line.
   - `FourOperatorClosure.cfg`, the design, whose `INVARIANT`/`INVARIANTS` section names both; TLC run on it prints
     `Model checking completed. No error has been found.`, exits 0, and prints no `is violated`, `Error:` or `TLC threw`.
   - `FourOperatorClosure.commandk-runs-command.cfg`, naming `SelectIsStrictlyReadOnly`, on which TLC prints
     `Invariant SelectIsStrictlyReadOnly is violated`: Select (⌘K Return on a plug-in command) runs it.
   - `FourOperatorClosure.dead-end-preferences.cfg`, naming `NoDeadEndPreferences`, on which TLC prints
     `Invariant NoDeadEndPreferences is violated`: a preference entry that leaves the box's draft empty.
   - A `README.md` there, in `formal/tla/README.md`'s form, is the implementer's; no test reads it.
   TLC runs as `"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -config <cfg> -metadir <tmp> -workers 1 -cleanup FourOperatorClosure.tla`
   from that folder, five minutes at most a run.
2. **A plug-in command chosen in ⌘K** (AC2): after ⌘K, its name typed, then Return (it is the first hit) or a click on its
   `list_box_option`, the hub gets no write, and within 300 ms of the replica's clock `box-draft`'s value holds the
   command's name (`Refresh board`), any case.
3. **A preference chosen** (AC3): every entry ⌘, lists that isn't an action of `actions.json`, and the first hit of each of
   `settings`, `sound`, `theme`, `font`, `keys`, `shortcuts` typed into ⌘K that isn't an action of the table, chosen by a
   click, sends the hub no write and, unless choosing it opened another page (the window's address changed), leaves
   `box-draft` holding non-blank words within 300 ms. ⌘, must list at least one such entry (Sounds, at the base).
4. **The window's regions** (AC4): the snapshot tree's top level (notices aside, a single wrapper without an id walked
   through) is exactly two nodes: first the list, id `list`, or `agent-slot` when the replica's `launch.panel` puts a
   plug-in in its place, as at the base; then the page, whose id is its address (`ask/…`, `session/…`, `project/…`,
   `page/…`). No node anywhere has the role `tab`, `tab_list` or `tab_panel`.

### Plants: Cargo features of `crates/deep-app` the implementer adds (no shipped build turns one on)

| Feature | The wrong program it builds | Test that must fail on it, and how |
|---|---|---|
| `plant-commandk-runs-command` | ⌘K's Return on an `Entry::Command` runs its action at once (`command.run` to the hub), as the base did | AC2's twin: `choosing "Refresh board" in ⌘K by Return sent the hub command.run` |
| `plant-dead-end-preferences` | ⌘, and ⌘K keep the base's `Appearance` and `Keys` entries, each showing its prose beside an empty draft | AC3's twin: `choosing the preference "Appearance" … leaves the box's draft "", with nothing to send`, and the same for `Keys` |
| `plant-tab-strip` | the shell draws a tab strip over the page: at least one node of role `tab` (or `tab_list`) in the replica's tree, as a dock's tab bar would | AC4's twin: `the window draws a tab …` |

A plant feature missing from `Cargo.toml` makes its twin fail naming the missing feature, never pass.

## Criterion to tests

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1 `FourOperatorClosure.tla` passes with 0 violations | `#4437.8cf550ac` | `model.test.ts` | the shipped `.cfg` checks both invariants with no error (Pinned 1); twin: each wrong-program `.cfg` reports its invariant violated |
| AC2 Selecting any entry in ⌘K or the list never mutates … | `#4437.e6edce4a` | `select.test.ts` | `Refresh board` chosen in ⌘K by Return and by a click: no hub write, the draft names it (Pinned 2). Guard: a click on an ask's row and a session's row, Return on the push's row, and ⌘K's open of the push by its question, then 3 s on its page: no hub write, and each opens its address. Twin: `plant-commandk-runs-command` |
| AC3 Zero entries in ⌘K produce an empty non-actionable box draft | `#4437.0e75bb17` | `preferences.test.ts` | every preference entry (Pinned 3) chosen: no hub write, a non-blank draft. Twin: `plant-dead-end-preferences` |
| AC4 … zero tab/dock concepts exposed | `#4437.d23ca11b` | `chrome.test.ts` | with the board plug-in installed, on the first ask, on session D's page and on the plug-in page `Board: alpha`: the list then one page, no tab role (Pinned 4). Guard: a view registered with `DockArea.register_panel("needs-you", …)` and launched with `replaces: "needs-you"` still draws its heading and an open ask in the list. Twin: `plant-tab-strip` |

IDs are `scripts/proof-change.mjs`'s criterionId of each criterion's text as the issue reads now.

**At the base** (`BASE-FAILURE.txt`, one run): 8 fail, 2 pass.
- AC1 both: `formal/tla-ux/FourOperatorClosure.tla` doesn't exist.
- AC2: `command.run {"action":"ext.board.refresh"}` sent on Return and on a click, and the draft stays `""`.
- AC3: `Appearance` and `Keys` from ⌘, leave the draft `""` (Sounds drafts `turn sounds off`).
- AC4: on the plug-in page `Board: alpha` the window's top level is `page/Board/alpha`, `lane`, `box`: the list is gone
  and the page's parts sit loose. On the ask and session pages the base already reads `agent-slot` then the page, and its
  dock draws no node with a tab role (`views/cached_panels.rs` renders the tab bar as nothing), so at the base the tab
  check finds nothing; the twin keeps it honest.
- Each twin: its plant feature doesn't exist.
- The two that pass are guards, not proofs: the list and ⌘K's opens already write nothing at the base, and a view
  registered with `DockArea.register_panel` already draws. They fail on a change that breaks either, which ruling 3 and
  the criterion's "the list" forbid.

## Disputes and assumptions a redraft may revisit

1. **"Every top-level workflow in ≤ 2 interactions"**: not measured here; nothing in the issue lists the workflows. AC4 is
   read as its tab/dock clause, on the surface a replica shows: the regions and roles.
2. **The list's id with a plug-in**: `agent-slot` counts as the list region because the replica's `launch.panel` puts a
   plug-in there at the base. A shell that keeps the list and draws the plug-in elsewhere also passes as long as the list
   (`list`) comes first.
3. **Where a preference drafts its change**: in `box-draft`, as Sounds does at the base. A preference that opens a page
   of its own instead is accepted (Pinned 3).
4. **The verb preview's words** are the implementer's; the test reads only that the draft names the command.

## Files

- `helpers.ts`: builds, the replica helpers, the hub-write log, the judges.
- `model.test.ts` (AC1), `select.test.ts` (AC2), `preferences.test.ts` (AC3), `chrome.test.ts` (AC4).
- `fixtures/needs-you-panel/main.js`: the `register_panel` view for AC4's guard.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
