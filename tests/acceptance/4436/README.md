# Acceptance tests for #4436: the box routes your words by the page, says what Send will do, and keeps your words

Written first and blind, at base commit `d1077698f`, from issue #4436 (updatedAt 2026-12-03T08:33:19Z: its evidence note, five
findings, Scope, four acceptance criteria and Proof, with the owner's comment re-reading it against `6616e1f`), the design and
the base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

The owner approved a narrowed scope for this PR, which says `Part of #4436`: criterion 3 is tested on a session's page and a
project page only (repo URLs and questions are follow-ups), and criterion 1's `UniversalRouting` covers three page contexts.

## What was read

- Issue #4436 and its comment; `AGENTS.md`.
- `node scripts/design-section.mjs --issue 4436` (Scope's One input, and Keymap, placement, window), and
  `docs/technical-design.md`'s "Your words, from one box." paragraph after the `<a id="start">` anchor: on a session's page
  the box sends to that session; a refused or failed send comes back to the box with its reason.
- At the base: `crates/deep-app/src/words.rs`, `card.rs` (`pressed`, `send`), `answer.rs`, `hub.rs` (`call_app`),
  `record.rs` (`LocalHub`), `address.rs`, `copy/en.json`; `crates/deep-replica/src/drive/{mod,hubcopy,frames,see}.rs`,
  `crates/deep-replica/tests/drive.rs` (`a_send_the_card_refused_leaves_your_words_in_the_box`);
  `packages/hub/src/{box,hub-control,answer-delivery}.ts` (`box.say`, `session.note {session, text, request}`);
  `scripts/proof-change.mjs` (`criterionId`); `scripts/lanes-lists.mjs` (lane.json).
- For conventions: `tests/acceptance/1461/` (README, box.test.ts, helpers.ts), `1998/README.md`, `1462/README.md`;
  `formal/tla-perf/README.md`, `GpuUploadAndCacheCost.cfg` and `.planted-fifo.cfg`, `TLC-RUN.txt`.

## How to run

macOS, Node 24.22 or newer first on `PATH`, cargo on `PATH` (Homebrew's rustup: `/opt/homebrew/opt/rustup/bin`):

```sh
npm ci --ignore-scripts && npm run build --workspaces
caffeinate -di node node_modules/vitest/vitest.mjs run --root tests/acceptance/4436 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4436/tsconfig.json
```

- **Builds.** The replica is #1461's: `helpers.ts` imports `../1461/helpers.ts`'s `Replica`, which builds `deep-drive` with
  `--features deep-app/test-confirm`, and with `--features env-plants,deep-app/test-confirm` for a planted run, and copies
  each out of the target folder. A build that fails reads `BLOCKED`.
- **TLC.** `JAVA` and `TLA2TOOLS` name Java 11+ and `tla2tools.jar`; they default to
  `/private/tmp/doneright-tla-validate/toolchain/jdk-21.0.13.1+2-jre/Contents/Home/bin/java` and
  `/private/tmp/doneright-tla-validate/toolchain/tla2tools.jar`. A missing one reads `BLOCKED`, never a pass. Each config
  runs from `formal/tla-ux/` as `"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config <cfg> UniversalTypeBox.tla`, with
  its states in a temp `-metadir`.
- **Folders and processes.** Each replica's HOME and output are under `/tmp` (#16's `tempDir`), on #1462's fixture record
  (`launch.from: "fixture"`), so no hub, `~/.deepbuild` or `~/.claude` is touched. Only what a test started is stopped, by PID.
- **`--root` cache.** Vitest writes `tests/acceptance/4436/node_modules/.vite/`; delete it before committing.
- **Lane.** `lane.json`: alone, for the cargo builds, the Metal GPU and TLC's workers.

## The surface

The replica (`deep-drive`) on #1462's fixture record: shop's session `1462e55a-…0001` ("Cart totals"), the open choice
`ask:01KB1462AK0000000000000002` ("Which store keeps the release notes?"), the project page `project/shop`. What the app
sends its hub is read from `close`'s trace (`hub: [{method, params, error?}]`, merged with #1461), which the replica's copy
of the hub answers. TLC on the implementer's model is the criterion 1 surface.

### Pinned here: the implementation must provide these

1. **The model** `formal/tla-ux/UniversalTypeBox.tla`, with `UniversalTypeBox.cfg` (the design) and one planted config per
   wrong program below, each listing all five invariants under `INVARIANTS` (`NoLostDraftOnRefusalOrError`,
   `NoSilentDeadKey`, `ExplicitActionPreview`, `UniversalRouting`, `DraftedProposalOpensCard`). `UniversalRouting` covers
   three page contexts: an ask's page (words answer that ask only and never start work), a session's page (words steer
   that session), a project page or no page (a rule or preference change drafts a proposal; other words take the
   new-project route). The planted configs, each of which must make TLC report its invariant violated:

   | Config | Wrong program | Violated |
   | --- | --- | --- |
   | `UniversalTypeBox.clears-on-refusal.cfg` | the box clears its words when the card refuses or the hub errs | `NoLostDraftOnRefusalOrError` |
   | `UniversalTypeBox.silent-return.cfg` | Return on an ask's page does nothing and shows nothing | `NoSilentDeadKey` |
   | `UniversalTypeBox.send-reads-send.cfg` | the send control reads Send whatever Send will do | `ExplicitActionPreview` |
   | `UniversalTypeBox.ask-starts-work.cfg` | words on an ask's page start work | `UniversalRouting` |
   | `UniversalTypeBox.session-not-steered.cfg` | words on a session's page go anywhere but that session | `UniversalRouting` |
   | `UniversalTypeBox.rule-as-new-project.cfg` | a rule change on a project page takes the new-project route | `UniversalRouting` |
   | `UniversalTypeBox.draft-waits-for-click.cfg` | a drafted proposal leaves the box full and its card shut until a click | `DraftedProposalOpensCard` |

   The design config must finish with "Model checking completed. No error has been found." over at least 2 distinct states.
   `formal/tla-ux/README.md` and `TLC-RUN.txt` follow `formal/tla-perf`'s convention; this suite reads neither.
2. **The box's ids**, #1998's and #1461's: `box-draft` (its value the words in the box), `box-send` (its name the verb Send
   will do), `question-card`; the snapshot's `address` the page shown.
3. **A hub that refuses writes in the replica:** `{"call": "hub", "hub": {"state": "refusing"}}` (and the same word for
   `launch.hub`). From then on the replica's copy of the hub answers every write the app makes (`ask.answer`, `box.say`,
   `session.note`) with an error, recorded on that call in the trace as `error`, while reads go on answering, so the card
   stays armed.
4. **Verbs on `box-send`, before Send**, the issue's strings: on a session's page, a name starting `Steer` (`Steer <session>`);
   on a project page or no page, `Draft change` for a rule or preference change ("turn sounds off", "mute") and `New
   project` for plain task words ("Add a dark mode to the docs site").
5. **Words on a session's page go to that session** as one `session.note {session, text, request}` (the hub's method), with
   `text` the words exactly, and no `box.say`.
6. **A drafted change opens its card in the replica:** the replica's copy of the hub answers `box.say` for "turn sounds off"
   as the hub does, `{ask: "ask:<new id>", question}`, with the ask's `ask.created` and its row recorded, so the app can open
   it. After Send the box is empty (`box-draft` valued `""`), the window shows that new ask's page (`ask/<id>`, none of the
   fixture's three) and draws `question-card`, with no further click.
7. **Return on an ask's page**, words in the box and the card armed: the window draws, as a string or a node's name or
   value, exactly `Click Send to send words as reason — Enter never approves`, and no `ask.answer` is made.
8. **Plants: environment plants**, each selected by `DEEP_HUB_PLANT=<name>` and read through `plain::planted` in builds with
   `env-plants` only (`deep-drive --features env-plants,deep-app/test-confirm`), everything else as shipped:
   - `box-clears-on-send` (criterion 2): `words.rs` clears the input on every press of `box-send`, whatever the card or the
     hub said.
   - `box-reads-send` (criterion 3): `box-send` reads `Send` on every page but an ask's.
   - `draft-waits-for-click` (criterion 4): a drafted proposal leaves the box's words and the page as they were, its card
     opened only by `Open its card`, as the base does.
   - `return-silent-on-ask` (criterion 4): Return on an ask's page does nothing and draws nothing, as the base does.

### Merged surfaces, used as they are

`deep-drive --out <dir>` and its `launch` (`from: "fixture"`), `open {address}`, `act` (`type`, `set`, `click`, `press`),
`resize`, `wait_for`, `see` (`snapshot`, `address`), `close` and its trace's `hub`; the `hub` call's `stopped`; #1462's fixture
record; the hub's `session.note`; #1461's `Replica` and its builds.

## Criterion to tests

IDs are `criterionId` in `scripts/proof-change.mjs`.

| Criterion | ID | Tests | Wrong programs it fails on |
|---|---|---|---|
| 1 `UniversalTypeBox.tla` passes with 0 violations | `#4436.61f26435` | `model.test.ts`: `UniversalTypeBox.cfg` checks all five invariants and TLC finds no error | the base (no model); each planted config of Pinned 1 makes TLC report its invariant violated |
| 2 Send while unarmed or on a hub error keeps 100% of the draft | `#4436.72a5e178` | `draft.test.ts`: Send after the window moved (`Hold still`) keeps every character of a draft with punctuation, a dash, curly quotes and a check mark, and answers nothing; Send while the hub refuses writes keeps it, on the ask's page (`ask.answer`) and on `project/shop` (`box.say`) | the base (no `refusing` hub); `box-clears-on-send`, naming `box-draft` |
| 3 (subset) the verb before Send, and its route | `#4436.b0c66c2f` | `verbs.test.ts`: on the session's page `box-send` starts `Steer` and Send makes one `session.note` to that session and no `box.say`; on `project/shop` "turn sounds off" and "mute" read `Draft change`, task words `New project`, and typing sends nothing | the base (`Send`, `box.say`); `box-reads-send`, naming each verb |
| 4 a drafted change opens its card; Return on an ask's page never silent | `#4436.37b9332d` | `opens.test.ts`: Send on "turn sounds off" leaves the box empty and the new ask's page open with its card; Return on the armed ask's page draws the hint and answers nothing | the base; `draft-waits-for-click`, naming the box and the page; `return-silent-on-ask`, naming the hint |

At the base 14 tests fail and 4 pass (BASE-FAILURE.txt). Criterion 2's unarmed test passes, as the owner's comment found
(`words.rs:325`); its refusing-hub test is the one that fails there, and its wrong-program test fails until
`box-clears-on-send` exists. The wrong-program tests of criteria 3 and 4 pass, since the base is each of those wrong
programs and reads no plant name; their fill tests are the ones that fail there.

## Scope the criteria don't cover here

Repo URLs and questions in criterion 3 (follow-ups by the owner's call); "zero 5-regex dead-end rejections" beyond the verbs;
the muted assumption line; attachments; Steer versus After this turn while a turn runs; resuming an ended session; the
one-line retry notice's words; a draft kept per address through a page change, quit or crash.

## Disputes and assumptions a redraft may revisit

1. **"Hold still" is made by moving the window** (`resize` after arming), as `drive.rs`'s
   `a_send_the_card_refused_leaves_your_words_in_the_box` does; the card reads `presented`, not `armed`, at the press.
2. **"The hub returns an error"** is read as a write refused while reads still answer (Pinned 3), so the card stays armed and
   its press reaches `ask.answer`. A `stopped` hub would also stop the reads and the card's arming; a redraft could use it.
3. **"100% of the draft"** is `box-draft`'s value equal to the typed words, character for character, after the press.
4. **`Steer <session>`** is read as a name starting with `Steer`; what follows (title or id) isn't pinned.
5. **"Opens the newly drafted question card"** is the window's address an `ask/<id>` none of the fixture's asks hold, with
   `question-card` drawn: the replica must draft a real ask for it (Pinned 6), since at the base it drafts nothing.
6. **Return's "never a silent no-op"** follows #1462 (no key answers): it must show the hint, not answer.
7. **The planted configs' names** are this job's; each names its wrong program in Pinned 1.

## Files

`helpers.ts` (the replica on #1462's record, the box, the trace, TLC), `model.test.ts` (criterion 1), `draft.test.ts`
(criterion 2), `verbs.test.ts` (criterion 3), `opens.test.ts` (criterion 4), `tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`.
