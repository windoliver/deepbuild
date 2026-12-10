# Acceptance tests for #4437 AC4: every top-level workflow in two interactions or fewer, with no tab or dock shown

Written blind, at base `ea69fb929`, by a redraft job (design: Dogfooding) from issue #4437's body, the design and the base. It
did not read the issue's comments, any other `tests/acceptance/4437*` folder, branch or PR for the issue. The implementing
agent does not edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft. This suite covers one
criterion:

> Every top-level user workflow completes in `<= 2` interactions using strictly `{View, Select, Answer, Type}` with zero
> tab/dock concepts exposed

Its ID is `#4437.d23ca11b` (`criterionId` in `scripts/proof-change.mjs`).

## What was read

- Issue #4437's body (evidence note, three findings, Scope, four criteria, Proof) and the owner's rulings in this job's brief:
  `⌘,` stays, and only its `Appearance` and `Keys` entries go; choosing the plug-in command `Refresh board` in ⌘K makes no
  `command.run` or other write, pre-fills `box-draft` with words naming the command, and nothing is sent until Return in the
  box; Pause (⌘.) and Later (⌘L) chosen from ⌘K are out of scope; the shell is a plain two-region split, list | page, and
  the JS `DockArea.register_panel` keeps working.
- `AGENTS.md`; `node scripts/design-section.mjs --issue 4437` (Keymap, placement, window: "the window has two regions", one
  open for a click and ⌘K, ⌘K finds).
- At the base: `crates/deep-app/src/{commands,installed,words,views,open,list,card}.rs`, `views/{layout,cached_panels,terminal}.rs`,
  `actions.json`, `copy/en.json`; `crates/deep-replica/src/drive/{mod,see,hubcopy,opener}.rs`.
- For form: `tests/acceptance/4436/`, `1462/` (helpers, fixtures, answers and commands tests), `1461/` (helpers, shell and
  moves tests).

## How to run

macOS, Node 24.22 or newer first on `PATH`, cargo on `PATH`:

```sh
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
node node_modules/vitest/vitest.mjs run --root tests/acceptance/4437-redraft-workflows-3 --no-file-parallelism --testTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/4437-redraft-workflows-3/tsconfig.json
```

- **Builds.** `helpers.ts` builds `deep-drive` with `--features deep-app/test-confirm`, then with
  `--features env-plants,deep-app/test-confirm`, each with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, and copies each to
  `$TMPDIR/dd4437w3-bin-<uid>/` (`deep-drive-confirm`, `deep-drive-plants`). A failed build reads `BLOCKED`.
- **Folders and processes.** Each replica runs in its own temp HOME under `/tmp` on #1462's fixture record
  (`tests/acceptance/1462/fixtures/record.events.jsonl`), with `DEEP_APP_TEST_CONFIRM` saying confirmed; nothing reaches a
  hub, `~/.deepbuild` or `~/.claude`. Only processes the suite started are stopped, by PID (#26's cleanup).
- **`--root` cache.** Vitest writes `tests/acceptance/4437-redraft-workflows-3/node_modules/.vite/`; delete it before committing.
- **Lane.** `lane.json`: alone, for the cargo builds and the Metal GPU.

## The surface

The replica (`deep-drive`) driven over stdin as #1462's `Replica` drives it: `launch` on the fixture record (with
`launch.panel` a copy of #1462's `board` fixture folder and `launch.view` its registration for the plug-in runs), `open`,
`act` (`click`, `type`, `press`), `wait_for`, `see` (`snapshot`, `address`, `hub`) and `menus`. What the app writes is read
from `see`'s `hub`, the calls the replica's copy of the hub received, in order.

### What the implementation must give

1. **The window's top level is two regions.** The snapshot root's children, other than overlays (⌘K's `command-list`, a
   `context-menu`, any `notice…` and nodes with role `status`, `menu`, `tooltip` or `alert`) and zero-size nodes, are exactly
   two, side by side, and the right one's id is the page's address (`see.address`). The list's id is `list` today; with a
   plug-in in the `sidebar` area it is `agent-slot`. This suite doesn't pin the left region's id.
2. **No tab or dock is shown**: no node with role `tab`, `tab_list` or `tab_panel`, no node name or value, and no menu bar
   item, holding the word tab(s) or dock(s, ed, ing).
3. **⌘K's plug-in command drafts in the box.** With the board plug-in installed, ⌘K, "Refresh board", Return makes no write
   and leaves `box-draft`'s value holding the words "Refresh board" (any case, with any words around them). Return in the box
   then sends a `command.run {action: "ext.board.refresh"}` (the replica's copy refuses it, and that's fine: the call is made).
4. **A plug-in page opens in the page region**, its address `page/Board/alpha`, with the list beside it.
5. **What stays as the base has it:** `card-option:<id>` buttons answering with `ask.answer {ask, option}`; a click on a
   list row opening its page with no write; a session's page sending typed words as `session.note {session, text}`; ⌘, then
   Return drafting `turn sounds off` in `box-draft`, and Return in the box sending `box.say {words}` and opening the drafted
   ask's page with its `question-card`.

## Criterion to tests

| Test (`workflows.test.ts`) | Asserts | Twin | At the base |
|---|---|---|---|
| AC4 answering, steering, opening a page and changing a preference each finish in two interactions or fewer, write only from Answer or Type, and show a list \| page window with no tab or dock | Five workflows (Workflows below), each on a fresh replica: ≤ 2 interactions, each of the four operators; no write from a Select; each reaches its goal; before and after every interaction the window has two regions, no tab role and no tab or dock words; the menu bar has no tab or dock words | The third test's plants | Passes: a guard. Answering, steering, opening and the ⌘, change already work this way |
| AC4 with the board plug-in installed, Refresh board chosen in ⌘K only drafts it in the box and runs on Return, and its page opens from ⌘K into the page region of a list \| page window | Run Refresh board (Select, then Type) and open Board: alpha (Select), judged as above | The base itself, and the fourth test's mutants | **Fails** on its own assertions: ⌘K writes `command.run`; the box holds `""`; the Type step runs nothing; the plug-in page fills the list's place, so the window's three top-level nodes are the page, `lane` and `box` |
| AC4 wrong programs: the planted band along the window foot fails as a third region, and the planted list that drops presses fails answering from the list | `band-repeats-row` fails with "has 3 top-level regions, not two"; `list-drops-presses` fails "answer another ask from the list doesn't reach its goal" | The base's own plants | Passes: it proves the judge fails on a third region and on a workflow that needs more than its two interactions |
| AC4 wrong programs: a workflow padded to three interactions, an answer counted as a Select, and a tab list in the window each fail | A three-step run fails "takes 3 interactions, more than 2"; an answer press labelled Select fails "wrote ask.answer"; the drawn window with a `tab_list` holding a `tab` added fails naming both, and the same window as drawn passes | Test-code mutants of the run and of a real snapshot | Passes: it proves the counting rule, the write rule and the tab check each fail |

So at the base, 1 test fails on its own assertion and 3 pass (the first as a guard, the last two as twins). See
`BASE-FAILURE.txt`.

## Workflows

These are the five workflows the first test runs and the two the second runs. They are the top-level things the issue,
the design and the base's ⌘K, View menu and box let you do:

| Workflow | From | Interactions | Goal |
|---|---|---|---|
| Answer the ask the window opens on | launch (on the oldest ask) | Answer: press "Blue header" | `ask.answer` of that ask with `blue` |
| Answer another ask from the list | launch | Select: click the release-notes ask's row; Answer: press "Plain files" | it opens `ask/…0002`; `ask.answer` with `files` |
| Steer a session | launch | Select: click Shop banner's row; Type: "make the banner taller", Return | it opens that session's page; one `session.note` to it with those words |
| Open Decided | launch | Select: ⌘K, "Decided", Return | the window shows `page/decided` |
| Turn sounds off | `project/shop` | Select: ⌘, then Return on Sounds; Type: Return in the box | the box holds `turn sounds off` after the Select; `box.say` of it; the drafted ask's page with its card |
| Run Refresh board | `project/shop`, board installed | Select: ⌘K, "Refresh board", Return; Type: Return in the box | the box holds words naming Refresh board after the Select; `command.run` of `ext.board.refresh` from the Type |
| Open Board: alpha | `project/shop`, board installed | Select: ⌘K, "Board: alpha", Return | the window shows `page/Board/alpha` |

## Disputes and assumptions a redraft may revisit

1. **One interaction is one use of one operator, to its end.** A click on a row is one Select; ⌘K, its query and Return is
   one Select (finding is one act: the palette never writes, and the query and Return finish it), and so is ⌘, and Return
   on its first entry. A press on a card option is one Answer. Typing in the box and pressing Return (or Send) is one Type;
   Return alone on words already drafted is one Type. View is what the window shows unasked (the page it opens on, the page
   that opens after an answer or a drafted change) and costs no interaction. Waiting for the card to arm isn't an
   interaction.
2. **Which operator may write:** View and Select write nothing; Answer may write only `ask.answer`; Type may write
   `box.say`, `session.note`, `command.run` and `ask.answer` (words on an ask's page). Reads are every `*.read`,
   `hub.health`, `health`, `stream.subscribe`, `ask.card`, `views.installed`, and the window's own reports `views.shown`,
   `views.hidden`, `canvas.drawn`, `notifications.report`, `memory.list` and `card.used`; none is a write of yours.
3. **The workflows are the seven above.** Pause, Later, Rename, Copy and the pop-out are out (the owner ruled Pause and Later
   out of scope; the others are verbs on what is open, not workflows to reach a goal). Answering the push isn't one of them: its card carries a plan step whose switch starts off (#1462), so a person sets it
   before answering, and a redraft may count that as a third interaction or not. A new project from Home isn't one: on the
   window's first page, the oldest ask, the box answers that ask, so reaching Home first is a third interaction at the base
   and the issue doesn't say whether it counts as a workflow.
4. **"Zero tab/dock concepts exposed"** is read from what a person or an assistive client sees: roles `tab`, `tab_list`,
   `tab_panel`, the words tab or dock in a drawn name or value or a menu bar item, and a third top-level region. Code names
   (`DockArea`, `Slot`, `add_tab`) aren't read: the owner kept `DockArea.register_panel` for plug-ins, and this suite doesn't
   read source.
5. **"Two regions"** is the snapshot root's non-overlay children. At the base a page opened from the `sidebar` area's
   plug-in takes the list's place and leaves the page's `lane` and `box` as top-level siblings; that is the third region the
   second test names, not a gap in this suite.
6. **The verb preview** for Refresh board is pinned only as `box-draft` holding the words "Refresh board"; its exact wording
   and the send control's name aren't pinned.
7. **The planted twins are the base's own** (`band-repeats-row`, `list-drops-presses`). No new plant is asked of the
   implementation; the other wrong programs are mutants in test code.

## Files

`helpers.ts` (builds, the replica, the judge), `workflows.ts` (the seven workflows), `workflows.test.ts` (the four tests),
`tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`.
