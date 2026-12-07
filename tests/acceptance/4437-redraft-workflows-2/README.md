# Blind acceptance tests for #4437, AC4: every top-level workflow in at most 2 interactions

A blind redraft, written at base commit `ea69fb929` from issue #4437, the design and the base, and covering one criterion:

> Every top-level user workflow completes in `<= 2` interactions using strictly `{View, Select, Answer, Type}` with zero
> tab/dock concepts exposed

It is `#4437.d23ca11b` by `scripts/proof-change.mjs`'s `criterionId`. No branch, PR, worktree or other suite that
implements or tests #4437 was read. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job.

## What was read

- The issue body of #4437 (`gh issue view 4437`), with the owner's four rulings given to this job: `⌘,` stays and only the
  dead-end `Appearance` and `Keys` entries go; a plug-in `Entry::Command` chosen in ⌘K makes no `command.run` or other
  write and pre-fills `box-draft` with a verb preview naming the command, sent only by Return in the box; Pause (⌘.) and
  Later (⌘L) chosen from ⌘K are out of scope; the shell becomes a plain two-region split, list | page, and JS
  `DockArea.register_panel` keeps working.
- `AGENTS.md`; `node scripts/design-section.mjs --issue 4437` (Keymap, placement, window: "the window has two regions",
  "the shell has no bottom band, tab strip or Views group", "⌘K finds … and never sends or starts work", "No key or menu
  item answers an ask"); the design's Dogfooding section.
- At the base: `crates/deep-app/src/{commands,installed,words,views,plain,list,hub}.rs`, `views/layout.rs`,
  `views/cached_panels.rs`, `actions.json`, `copy/en.json`; `crates/deep-replica/src/drive/{mod,opener,hubcopy,see,plant}.rs`;
  gpui-kit's `crates/base/src/tabs.rs` (where `tab`, `tab_list` roles come from).
- `tests/acceptance/1462/` (helpers.ts, answers, commands and list tests, fixtures) and `tests/acceptance/1461/` (helpers,
  shell and tree tests) for the replica's surfaces, reused by import and never edited; `tests/acceptance/4436/` and
  `4436-redraft-routes/` for the README, lane and tsconfig form.

## How to run

macOS, Node 24.22 or newer first on `PATH`, cargo on `PATH`:

```sh
npm ci --ignore-scripts && npm run build --workspaces
caffeinate -di node node_modules/vitest/vitest.mjs run --root tests/acceptance/4437-redraft-workflows-2 --no-file-parallelism --testTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/4437-redraft-workflows-2/tsconfig.json
```

- **Builds.** `driveBinary` builds `deep-drive --features deep-app/test-confirm` (and `env-plants,deep-app/test-confirm` for
  a planted run) into this checkout's `target/` and copies each to `$TMPDIR/dd4437w2-bin-<uid>/`. A failed build reads
  `BLOCKED`.
- **Folders and processes.** Each replica's HOME, output and fixture copy are temp folders from #26's helpers; no hub,
  `~/.deepbuild` or `~/.claude` is touched, no network, no model. Only what a test started is stopped, by PID.
- **`--root` cache.** Vitest writes `node_modules/.vite/` here; delete it before committing.
- **Lane.** `lane.json`: alone, for the cargo builds and the Metal GPU.

## The surface

The replica (`deep-drive`) on #1462's fixture record (sessions A–D, three open asks: a taste call, a choice of four and a
push), told the OS confirmed you (#1454's `test-confirm`), and for the plug-in workflows with #1462's `board` panel and its
view (`Board: alpha` page, `Refresh board` command running `ext.board.refresh`). Interactions go through `deep_drive`'s
own calls: `act` `click` on a node id, `act` `menu` on a menu bar path, `act` `press` and `type` for ⌘K, `act` `set` on
`box-draft` then `act` `press` `enter` on it for the box, and `open` with a `deepbuild://` URL for a link. Writes are the
`hub` list `see` returns, read after each interaction: every method but `*.read`, `hub.health`, `health`,
`stream.subscribe`, `ask.card`, `views.installed`, `views.shown`, `views.hidden` and `canvas.drawn`.

## Criterion → tests

All in `workflows.test.ts`, one `describe` for AC4.

| Test | Asserts | Twin |
| --- | --- | --- |
| `…: answering, opening, steering, starting work, opening a page and changing a preference each reach their goal in at most 2 interactions, only Answer and Type write, and no tab or third region shows` | each of the 14 core workflows below (1–14): at most 2 steps, each step's writes allowed for its operator, its goal reached, no `tab`/`tab_list`/`tab_panel` node and two side-by-side regions before and after every step | `… wrong program: a list that drops every press (list-drops-presses) fails, naming the workflows that start with a row` (the base's env-plant) |
| `…: a plug-in page opens from the View menu, and its command chosen in ⌘K writes nothing and drafts a preview naming it, sent by Return in the box` | the two plug-in workflows below (15–16), by the same rule | `… wrong program: the plug-in command taken in 3 interactions, and a ⌘K choice that writes command.run, each fail` (test-code wrong programs: a three-step walk on the real replica, and the judge given the base's `command.run` write) |
| `…: no menu item, ⌘K entry or name in the window says tab or dock, with or without a plug-in` | every menu bar item, every ⌘K entry with an empty query, and every node name the window shows, without and with the board plug-in, match no `tab(s)`, `dock(s)`, `docked` or `docking` word | `… wrong program: a window with a band along its foot (band-repeats-row), a tab list, or an item named for a tab fails` (the base's env-plant, a `tab_list` node added to a real snapshot, and a menu item "Show pages as tabs"); this twin also covers the region and role checks of the first two tests |

## Wrong programs

- `list-drops-presses` (deep-app, `env-plants`): the list drops every press, so a workflow that starts with a row click
  doesn't reach its goal. "Open a session from its row" and "Steer a session" must be named.
- A three-step walk of the plug-in command (⌘K, View ▸ Decided, Return in the box) on the plain replica: it must read
  "takes 3 interactions … more than 2". The step count is checked before the replica runs, so this fails at the base too.
- The step judge given `command.run` for a ⌘K Select: it must read "Select (cmd-k, "Refresh board", Return) wrote …
  command.run … only Answer and Type write". This is the base's own write, as its run of the plug-in test shows.
- `band-repeats-row` (deep-app, `env-plants`): a band along the window's foot under the list and the page. It must read "a
  top-level region spans the list | page split: group (band)".
- A real opening snapshot with a `tab_list` node added: it must read "a tab_list node is shown: tab_list "Pages" (tabs)".
- A menu item "Show pages as tabs": it must read "names a tab or dock".

## Disputes

- **The workflows.** The design's window names five things a person does: answer an ask, open a session or project, steer
  a session through the box, start work through the box, and open every other page from ⌘K and the View menu. To those,
  the issue adds changing a preference and running a plug-in command. The workflows, each walked from a fresh launch on
  the fixture:
  1. Answer the ask the window opens on: Answer (a click on `card-option:green`). Goal: `ask.answer` of the taste ask with
     `green`.
  2. Answer an ask from its row: Select (its row), Answer (`card-option:files`). Goal: `ask.answer` of the choice ask.
  3. Answer an ask from its link: Select (`deepbuild://ask/…3`), Answer (`card-option:decline`). Goal: `ask.answer` of
     the push with `decline`.
  4. Open a session from its row: Select (session B's row). Goal: the window shows `session/<B>`.
  5. Open a session from ⌘K: Select (⌘K, "Release notes", Return). Goal: `session/<B>`.
  6. Steer a session: Select (session D's row), Type ("use the cached totals", Return in the box). Goal: `session.note`
     to D with those words.
  7. Start new work on a project: Select (`project:none`'s row), Type ("Add a dark mode to the docs site", Return).
     Goal: a `box.say` with those words.
  8–13. Open Agents, Rules and Decided, each from View ▸ <page> and from ⌘K. Goal: `page/<name>`.
  14. Change a preference (from `project/none`): Select (⌘,, "Sounds", Return), which must draft words naming sounds;
      Type (Return in the box). Goal: Type's write names sounds.
  15. Open a plug-in page: View (View ▸ Board: alpha). Goal: `page/Board/alpha`.
  16. Run a plug-in command (from `project/none`): Select (⌘K, "Refresh board", Return), which must write nothing and
      draft words naming the command; Type (Return in the box). Goal: Type's write names `Refresh board` or
      `ext.board.refresh`.
- **Out of the list.** Pause and Later from ⌘K (owner ruling 3). Numbers, Wiki and Index, which the issue's scope names: at
  the base, ⌘K and the View menu list no such pages (`installed::shipped_pages` gives Home, Needs you, Agents, Rules and
  Decided), so they are not top-level workflows yet. Home and Needs you open the window's first ask; they are covered by
  workflow 1's launch. Preference changes other than Sounds: Appearance and Keys go (ruling 1).
- **Workflows 14 and 16 start on `project/none`.** On an ask's page the box is the card's words, so its Return answers
  the ask, which is not the preference or the command. A project page is where the box takes your words as they are.
- **The counting rule.** An interaction is one thing a person does to reach the goal: a click on a row, a card option or
  a link; one menu item; one ⌘K or ⌘, search (opening it, typing the words and Return count as one Select, since they find
  one thing); and one Type (the box's words and Return, or Return alone on a draft the step before made). Waiting and
  reading the window are not interactions. Each step is one of the four operators: View is a View menu item, Select is a
  row, a link or a ⌘K or ⌘, choice, Answer is a card option, and Type is the box. View and Select write nothing; Answer
  writes only `ask.*` or `card.used`; Type writes anything but those.
- **Tab and dock concepts.** Exposed means shown to a person: an accessibility node with a `tab`, `tab_list` or `tab_panel`
  role; a third top-level region, read from the snapshot's top-level `group` nodes, where groups that overlap across x are
  one column (a page and its plug-in slot) and a group that spans two columns is a band; and any menu item, ⌘K entry or
  node name that says tab or dock. Internal `DockArea` code is not checked: the owner keeps JS `DockArea.register_panel`
  (ruling 4), and the criterion is about what the person sees.
- **Base result.** The plug-in test fails on its own assertion: ⌘K's Return on `Refresh board` writes `command.run` and
  leaves the box empty. The core workflows and the tab/dock names pass at the base; they are guards. The base already
  shows two regions and no tab roles, as the design asks.
