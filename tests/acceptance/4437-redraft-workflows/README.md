# Acceptance tests for #4437, redraft: AC4's "every top-level workflow in ≤ 2 interactions"

Written blind at base commit `d26dfa8e4` (Merge pull request #4637), in the `issue-4437-acceptance` worktree, before any
implementation of this clause. It closes `tests/acceptance/4437/README.md`'s Disputes 1, which left the clause unmeasured
because the issue lists no workflows. No implementation, other worktree, the implementing branch, its PR or the follow-up
issue was read. The first suite `tests/acceptance/4437/` is imported, never edited. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #4437: its evidence note, Scope (the four operators, the inspection views ⌘K opens, "a mutating plug-in command or
  preference change selected in ⌘K pre-fills the Type box"), its four criteria and Proof, and the owner's comment that
  AC4's "≤ 2 interactions" was unmeasured. The design section it links (`node scripts/design-section.mjs --issue 4437`:
  Keymap, placement, window): "⌘K finds … and never sends", "No key or menu item answers an ask", the View menu lists
  every page.
- The owner's rulings given with the first suite, which still hold: `⌘,` stays with only Appearance and Keys removed; a ⌘K
  plug-in command chosen drafts a verb preview in `box-draft`, writes nothing, and sends only on Return in the box; Pause
  ⌘. and Later ⌘L from ⌘K are out of scope; the shell is a plain list | page split; `DockArea.register_panel` keeps
  working; the TLA+ model exists (AC1).
- `tests/acceptance/4437/` in full; `tests/acceptance/1462/helpers.ts` and `answers.test.ts`; `tests/acceptance/1808/card.test.ts`
  (how a card's option is clicked); at the base `crates/deep-app/src/{commands,words,installed,open,card,question,list,actions}.rs`,
  `views/layout.rs`, `actions.json`, `Cargo.toml` (features), `copy/en.json`; `crates/deep-replica/src/drive/{mod,plant,hubcopy}.rs`.

## How to run

On macOS, Node 24, the workspaces built (`npm ci --ignore-scripts && npm run build --workspaces`), cargo first on `PATH`
(`$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`):

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4437-redraft-workflows --no-file-parallelism --testTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/4437-redraft-workflows/tsconfig.json
rm -rf tests/acceptance/4437-redraft-workflows/node_modules/.vite
```

`helpers.ts` builds `deep-drive` (`-p deep-replica --bin deep-drive`) with `deep-app/test-confirm` (#1454: the OS's
confirmation is read from the file `DEEP_APP_TEST_CONFIRM` names, here `confirmed`), and again with `env-plants` or a
plant feature added. It copies each binary out of `target/debug` into `$TMPDIR/dd4437w-bin-<uid>/`, then rebuilds the
plain binary. Each replica runs in a `/tmp/dh26-…` home on #1462's fixture record (four sessions, three open asks) and is
stopped by the PID it was started with. Nothing reaches the real `~/.deepbuild`, the network or a model. `lane.json` runs
the folder alone, since its builds rewrite the shared `deep-drive` in `target/debug`, and lists the one test file as slow.

## The counting rule

A **workflow** runs from a start state to a goal state the replica can read. Its **route** is a list of interactions.
Each interaction is one deliberate act a person makes, and it maps to exactly one operator:

| Interaction (`Act.kind`) | What the test drives | Operator | Hub writes it may make |
|---|---|---|---|
| `row` | one click on a list row (`ask:…`, `session:…`, `project:…`) | View | none |
| `menu` | one View-menu item, picked as a click on it would (`act` kind `menu`) | View | none |
| `select` | ⌘K, the entry's name typed, Return on it as the first hit | Select | none |
| `preference` | ⌘, and one click on a preference entry it lists | Select | none |
| `option` | one click on a question card's option (`card-option:<id>`), once the card is armed | Answer | `ask.answer` |
| `type` | words typed into the box and Return | Type | `box.say`, `command.run` |
| `send` | Return in the box on what a Select drafted | Type | `box.say`, `command.run` |

- Typing a query into ⌘K is part of its Select, since the query only finds the entry. Opening ⌘K or ⌘, is part of
  the Select too.
- Typing the box's words is part of the Type that sends them.
- Waiting for a card to arm is not an interaction: the person does nothing.
- A route with more than two interactions fails, naming its count and its operators. So does an act that maps to none
  of the four operators.
- After every interaction, the window must still be the list then one page with no tab role, by the first suite's
  `chromeProblems`. A View or a Select must write nothing. An Answer may write only `ask.answer`, and a Type only
  `box.say` or `command.run`.

## The workflows chosen

The start state is session D's page (`session/…0004`) unless a row below says otherwise. The board plug-in is installed
(`fixtures/board` from #1462) wherever a plug-in page or command is reached.

| Workflow | Route | Goal read |
|---|---|---|
| open each of the three asks | `row` | the address is `ask/<id>` |
| open session A (Cart totals) | `row` | `session/<A>` |
| open each project the list heads (`project:<id>` rows read at launch) | `row` | `project/<id>` |
| open the push from ⌘K by its question | `select` | `ask/<push>` |
| open session A from ⌘K by its title | `select` | `session/<A>` |
| open each page the View menu lists (Home, Needs you, Agents, Rules, Decided, `Board: alpha` at the base), from the menu | `menu` | an address that isn't session D's |
| the same pages from ⌘K by name | `select` | as above |
| answer the ask the window opens on (taste), from launch | `option` | `ask.answer {ask: taste, option: blue}` |
| answer the push from launch | `row`, `option` | `ask.answer {ask: push, option: approve}` |
| write to session D's agent from session A's page | `select` (Shop banner), `type` | `box.say` of the words, on `session/<D>` |
| run the plug-in command `Refresh board` | `select`, `send` | the Select drafted words naming the command, and Return sent them (`box.say`) or the command (`command.run ext.board.refresh`) |
| change each preference ⌘, lists that isn't an action of `actions.json` | `preference`, `send` | the Select drafted non-blank words, and Return sent them as `box.say` |

The test also requires the View menu to list Agents, Decided and `Board: alpha`, and the list to head at least one
project.

## Criterion to tests

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC4 Every top-level user workflow completes in `<= 2` interactions using strictly `{View, Select, Answer, Type}` with zero tab/dock concepts exposed | `#4437.d23ca11b` | `workflows.test.ts` | 1. every opening workflow above. 2. the answering, writing, command and preference workflows. Twins: 3–5 |

The ID is `scripts/proof-change.mjs`'s criterionId of the criterion's text, as `tests/acceptance/4437/helpers.ts` gives it.

### Wrong programs

| Test | The wrong program | How it fails |
|---|---|---|
| 3 (twin of the counter) | test code: answering the push by way of its session's row, `row`, `row`, `option`, on the right program | `takes 3 interactions (View, View, Answer), more than 2` |
| 4 (twin of 1) | `DEEP_HUB_PLANT=list-drops-presses`, #1461's planted list that drops every press, in an `env-plants` build | `"open the ask "Push main to origin?"": it ends on …`, a row click opens nothing |
| 5 (twin of 2) | the plant feature `plant-commandk-runs-command` from `tests/acceptance/4437/README.md`, Plants: ⌘K's Return runs a plug-in command | `⌘K, "Refresh board", Return (Select) sent the hub [["command.run"` |

### Plants

No new plant feature. Test 5 reuses `plant-commandk-runs-command`, which the first suite's Plants table names and the
implementer adds. While it is missing from `crates/deep-app/Cargo.toml`, test 5 fails naming the missing feature and
never passes. `list-drops-presses` is a shipped `crate::plain::planted` name, read only with `env-plants`.

## At the base

`BASE-FAILURE.txt` holds one run: 2 fail on their own assertion, 1 fails on a missing plant, 2 pass.

- Test 1 fails on its assertion: on the plug-in page `Board: alpha`, opened from the View menu or ⌘K, the window's top
  level is `page/Board/alpha`, `lane`, `box`, so the list is gone. Every ask, session, project and shipped page opens in
  one View or Select and writes nothing.
- Test 2 fails on its assertion:
  - The ⌘K Select of `Refresh board` sends `command.run` and drafts nothing, so Return has nothing to send.
  - ⌘,'s Appearance and Keys leave the draft `""`, so Return sends nothing.
  - Answering the opening ask (1 interaction) and the push (2), and writing to D's agent (2), already pass.
  - Sounds (2: `turn sounds off`, then `box.say`) already passes.
- Test 5 fails: `plant-commandk-runs-command` isn't a feature yet.
- Tests 3 and 4 pass. They are guards that the counter counts and that a list that opens nothing is caught, not proofs
  of the change.

## Disputes and assumptions a redraft may revisit

1. **Which workflows are top-level.** The issue's Scope names them: opening asks, sessions, projects and the inspection
   views, answering an ask, running a mutating plug-in command, and changing a preference. Writing to an agent is added,
   since the box is the Type operator's one surface. Numbers, Wiki and Index aren't pages at the base (no View item, no
   ⌘K hit). They are read through "every page the View menu lists", so a change that adds them must open each in one
   interaction, and one that doesn't is not failed for their absence. Agents and Decided are required by name.
2. **The start state.** Opening workflows start on session D's page, so reaching the page counts as a change. The answer
   workflows start where the window opens: on the first open ask, as the design says.
3. **One interaction.** The table above: typing a ⌘K query belongs to its Select, typing box words belongs to their
   Type, and waiting for a card to arm is free. A stricter reading, counting each key, would fail every Select at the
   base and in any design with a searchable ⌘K, which the design requires.
4. **The OS confirmation** a non-hardware click needs (#1454) is the OS's, not an interaction in the app. The replica
   reads it from `test-confirm`'s file.
5. **A command's goal** accepts Return sending `command.run` with the command's action, or `box.say` of the drafted words.
   The ruling says only that nothing runs before Return in the box.
6. **The live-region node** (`live-region`, #3232's screen-reader announcer) is skipped when the window's regions are
   read, as notices are. It is not a region a person sees.

## Files

- `helpers.ts`: the builds, the counting rule (`OPERATOR`, `countProblems`), the walker (`walk`), the workflows and the
  goal judges.
- `workflows.test.ts`: AC4's tests 1–5.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
