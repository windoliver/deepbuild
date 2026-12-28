# Acceptance tests for #1806: the real app's card does what the replica's does

Written first and blind, at base commit `6f374693a` (main, Merge pull request #4108), from issue #1806 (its problem, Scope,
twelve acceptance criteria and Proof) with the owner's tracker-review comment of Nov 10, the design and the base, before any
implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding). `TASTE.json` is the one file here a person's call changes.

## What was read

- Issue #1806 and its one comment (the tracker review: the first criterion against the hub's undo; #1844 and #1842 no
  longer repeating this issue; #1842's batch case offered as a fixture for the third criterion).
- `node scripts/design-section.mjs --issue 1806`: An ask, and your answer getting back; States people see. For words the
  issue borrows: `docs/technical-design.md` Dogfooding (the usage recording: one row per card presented, armed, answered,
  undone or changed, and per click refused before it armed); the reference window (1512 × 982 points).
- #1458, #1461, #1101 and #1807 (closed, on the base) and #1584, #1464, #1844 and #1842 (open) only for the words #1806
  borrows: a moment that stays true, #1461's budget (100 ms) and its box, #1101's hold and its Undo, Decided.
- At the base: `crates/deep-app/src/{card.rs,card/,question.rs,kinds.rs,states.rs,arming.rs,answer.rs,record.rs,views.rs,
  decided.rs,main.rs,hub.rs}` and `copy/en.json`; `crates/deep-replica/src/{replica.rs,drive/mod.rs,drive/hubcopy.rs}`;
  `packages/hub/src/{human-answers,inbox,server,hub-control,runs,receipts}.ts`; `packages/asks/src/index.ts` (`undo`);
  `packages/contracts/schemas/ask.batched@1.json`; `scripts/proof-change.mjs` (criterion IDs), `scripts/lanes-lists.mjs`;
  the suites `1807`, `1101`, `1461`, `1462`, `1843`, `3234`, `2661`, `16` and `26`, whose worlds, drivers and builds
  `helpers.ts` and `probe.swift` copy with changes (only `../16/helpers.ts` is imported, as they do).

## How to run

With Node 24.22 and cargo (1.99.1) first on `PATH`, the workspaces built, Xcode's command line tools (`swiftc`), on macOS,
in a logged-in, unlocked session whose test runner has Accessibility (and Screen Recording, for `shown.test.ts`):

```sh
npm ci --ignore-scripts && npm run build --workspaces
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1806 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1806/tsconfig.json
DA1806_SCREENS=<dir> node node_modules/vitest/vitest.mjs run --root tests/acceptance/1806 shown --testTimeout=600000
```

- **Builds.** One `scripts/throttle.mjs build --wait 240` grant, with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, when
  the first test needs a binary and any is older than a Rust source: `deep-hook` into the checkout's target, where the hub
  looks for it; `deep-drive --features env-plants,deep-app/test-confirm` and `deep-app --features
  env-plants,test-confirm,test-secrets`, each copied to `$TMPDIR/da1806-bin-<uid>-<8 hex of the checkout's path>/`; then
  both plain, so the target keeps no plant. One grant, since a build grant on a shared machine can take most of an hour. With no `DEEP_HUB_PLANT` such a build is the app as
  shipped with its two stand-ins (a file for the OS confirming you, a file for the Keychain). A binary newer than every
  Rust source is used as it is. `CARGO_TARGET_DIR` is honored. `probe.swift` is compiled beside them.
- **Folders and processes.** Every HOME is a temp folder under `/tmp` (#16's `makeHome`). Nothing touches the real
  `~/.deepbuild`, `~/.claude`, `~/Library/LaunchAgents` or Keychain. Only what a test started is stopped, by PID. No
  network, no model. The real app's window is brought forward and pressed through the Accessibility API, its keys and
  presses posted to its PID alone; nothing moves the pointer.
- **Lanes.** `lane.json`: alone, since the real window shares the screen; `press.test.ts` is timed, `shown.test.ts` and
  `change.test.ts` slow.
- Vitest writes `tests/acceptance/1806/node_modules/.vite/` under `--root`; delete it before committing.

## The surfaces (my choice where the issue names none)

**Two windows.** Where a criterion names the real app, or a person's answer on it (AC1, AC2, AC3, AC7, AC8, AC11, AC12), the
window is the real `deep-app` on a real hub in a temp home, read from outside its process by `probe.swift` as an assistive
client reads it: the tree by identifiers, the card `question-card` valued `presented`, `armed` or `answered` (#1459), its
options `card-option:<option id>`, the page node whose identifier is its address (`ask/<ULID>`, #1460). A press is the
press a screen reader sends (`AXPress`) on a control's identifier, which counts once the OS confirms you, here the
`test-confirm` file. A page is opened with `deep open <address>`. The hub runs on real time, since the app signs its
answers with its own clock. Where a criterion needs the virtual clock or a tree read at an instant (AC4, AC5, AC6, AC9,
AC10), the window is the real `deep-drive` (#124), which draws the app's own views and card on its virtual clock, launched
on a copy of a real hub's record (`launch.from: "fixture"`, its clock at the replica's `NOW`), its hub calls kept in
`see`'s `hub` list.

**The worlds.** Each record is seeded with the hub stopped, through the real record and asks core, as #26's seed does:
for each ask a session in a git folder `shop`, its task's title, then the ask raised by the core from its `ask.sources`
row (`deep_ask.taste`, `deep_ask.choice`, or `effect.push` with a one-step plan, `git push origin main`, which can't be
undone), with that row's declaration; a default is taken by the asks core's own tick past the ask's deadline. Then `deep
hub run` starts on it with the OS confirming you (`DEEP_HUB_TEST_CONFIRM`).

### Pinned here: the implementation must provide these

1. **AC1, the receipt's Undo.** A taste call that took its default opens in the real app (`deep open ask/<ULID>`) on its
   page with its card closed and a receipt holding Undo: a node identified `card-undo` (or `…:undo`, or titled `Undo`)
   inside the page node. Pressed, the app calls the hub's `ask.undo`, the one `deep inbox undo` calls; the record then
   holds `default.undone` for it and `deep inbox --json` lists it among its rows (`id` the ask's handle).
2. **AC3, a check that finishes.** The record change is a real run of the hub's own: `run.start` (cli) for check `unit` on
   the commit a taste call is pinned to, `sh -c "sleep 25"`, which the hub records as `run.started` and then
   `run.finished`. The taste call's card is presented after the run started (another ask's page first, then its own),
   and shows a row naming `unit` while it runs, as the base's "look at: unit, still running" row does.
3. **AC6, Send.** With no words, no node in the tree is identified `card-send` or `box-send` or named `Send`. Words typed in
   the box (#1461's `box-draft`, pressed, then typed) bring one of them.
4. **AC8, usage rows.** A usage row in the record is any event whose `data.row` names it (`presented`, `refused`,
   `answered`, as the card's controller writes them, `question.rs` `record`) and whose `data.ask` (or `subject`) is the
   ask's handle; the kind is the implementer's. Rows of other names (the design's `armed`) aren't counted.
5. **AC9, Terminal closed.** The Terminal view opens with a press on `session-terminal` on a session's page and closes
   with a second press on it, the session's page still shown (the Scope: "the Agents chart comes back when Terminal
   closes"). Its own poll is seen as its grid reads, `canvas.user` calls whose params name `terminal`.

### Plants

Each is an app plant selected by `DEEP_HUB_PLANT=<name>` and read through `deep_app::plain::planted` in the `env-plants`
builds above, as #1807's and #1843's are. Each plant's test first holds the clean run to the same judge, so a program that
already fails can't make its plant look caught. None exists on the base; that's expected.

| Plant | Criterion | The wrong program | Must fail naming |
|---|---|---|---|
| `undo-resets-card-only` | AC1 | Undo on the receipt resets the card and sends nothing | the ask |
| `shell-drops-closed-card` | AC2 | the shell removes the card when its ask closes | the receipt |
| `reads-record-once` | AC3 | the app reads the record once: a card shown is fed no change | the stale row |
| `default-in-hours` | AC4 | the card says when its default applies as "in N h", fixed when it opens | the line |
| `undone-row-after-allow` | AC5 | an approval's "can't be undone" row is drawn after its Allow | the row |
| `answer-error-debug-form` | AC7 | an answer that didn't reach the hub prints the error's debug form | the string |
| `terminal-poll-outlives-view` | AC9 | the Terminal's poll keeps running after its view closed | it (its grid reads) |
| `closed-card-reads-only-closed` | AC11 | a card answered elsewhere reads only that it closed | who, when or what is missing |

## Criterion to tests

IDs are `#1806.<first 8 hex of SHA-256 of the criterion's text, whitespace collapsed>` (`scripts/proof-change.mjs`).

| Criterion | ID | Test | Window |
|---|---|---|---|
| AC1 Undo on a receipt reaches the hub | `#1806.fc6572f5` | `undo.test.ts` (2) | real app |
| AC2 the receipt is in the tree 5 s later | `#1806.c8f1990a` | `receipt.test.ts` (2) | real app |
| AC3 a check finishing presents the card again unarmed, it arms anew | `#1806.218e465d` | `change.test.ts` (2) | real app |
| AC4 the default's time stays true for hours | `#1806.2c23cbcc` | `default.test.ts` (2) | replica, virtual clock |
| AC5 every fact row comes before Allow | `#1806.c76fff8a` | `order.test.ts` (2) | replica |
| AC6 no Send without words; "1 step" | `#1806.36e47986` | `order.test.ts` (1) | replica |
| AC7 the hub stopped mid-answer reads in plain words | `#1806.28a2fce5` | `unsent.test.ts` (2) | real app |
| AC8 three usage rows | `#1806.dd8dcf48` | `usage.test.ts` (1) | real app |
| AC9 no Terminal poll after it closes | `#1806.95342ba1` | `terminal.test.ts` (2) | replica, virtual clock |
| AC10 a press over 50,000 events within 100 ms | `#1806.32f4ec9d` | `press.test.ts` (1) | replica, real clock |
| AC11 answered from `deep`: who, when, what, and it stays | `#1806.9233b91a` | `receipt.test.ts` (2) | real app |
| AC12 the pictures and one taste call | `#1806.9a2ae893` | `shown.test.ts`, `TASTE.json` | real app |

No test passes when its surface is missing: a missing build, hub, window, page or control stops it `BLOCKED: …` or fails
naming what's missing. What each read on the base is in `BASE-FAILURE.txt`.

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **AC1 is read with the comment's first way out: the fixture is a taste call that took its default.** The hub's undo, the
   one `deep inbox undo` calls, undoes only a default (`ask.machine@1` has one move back to open, from `defaulted`; the asks
   core refuses an answered ask with "closed as answered, not by its default"), so Undo on the receipt of a taste call you
   answered can't leave it open without a contract change no criterion names. The comment says this way fits the code and
   the contract on main, and that an answered ask's receipt draws no Undo until #1101's hold adds one (#1844 holds that), so
   nothing here judges an answered ask's Undo. On the base the defaulted ask's page draws no card at all
   (`Controller::present` presents only an open or held ask), so nothing in the app can call the hub's undo.
2. **AC2's "after an answer"** is an answer on the card while a second ask is open, the case where the base moves on at once
   (`card::tick`); with one open ask the base already keeps its receipt (#1807's AC3).
3. **AC3's record change** is a check's run finishing, as the criterion says. "It arms anew 500 ms later" is read as: a press
   while it reads presented again answers nothing, and it then reads armed (within 10 s), after which a press answers. The
   real window is read through a probe process, a few hundred milliseconds a read, so 500 ms itself isn't timed; the
   interval is #1843's. #1842's batch case from the comment (a member closed from the CLI while the batch card is armed) is
   not written: a batch on a real hub needs the core's own batching on a visit schedule, which no criterion here names.
4. **AC4 "still true"** is read twice, two and four hours after the card was presented, in a time zone where those hours
   cross midnight (UTC+14, the replica's `NOW` at 22:00): a day or weekday word frozen when the card opened is as false as
   "in 6 h" is. A clock time is true within a minute of the ask's deadline, "in N h" within an hour, "N min" within a minute.
5. **AC5's fact rows** are the page's strings that name the plan's step (`git push origin main`) or say what can or can't be
   undone; "before its Allow" is tree order, the Allow option's own subtree excepted.
6. **AC7's plain words**: a string on the ask's page says the answer wasn't sent (`wasn't sent`, `not sent`, `didn't
   reach`, …) and one says it can go again (`again`, `retry`, `resend`); no string holds a debug form (`Io(`, `Os {`,
   `kind: X`, `code: 54`) or JSON. The hub is stopped mid-answer by a socket in its place that drops every connection and
   stops listening when the app's `ask.answer` reaches it (the app's `hub.address` names it, as `config.json` allows). The
   closed set #1464 checks is open (#1464), so its words aren't judged here.
7. **AC8's three rows** are one presentation, one refused press and one answer. A refused press is a press made only while
   the card reads presented (`probe.swift presswhen`); if the card armed before the probe could press, the page is presented
   again, up to four times, and that many `presented` rows are expected.
8. **AC9's "no timer of its own fires"** is read as no grid read by the Terminal's poll (`canvas.user` naming `terminal`) in
   the 5 s of virtual clock after it closed; a timer that fires and calls nothing reaches no surface the base has.
9. **AC10's budget** is #1461's 100 ms, at the 95th percentile of five presses (a sixth warms up) on six asks' cards, each a
   press at its option's point in the replica on its real clock, over a copy of a real hub's record padded with tool events
   to 50,000. A reading over 100 ms on a loaded machine (1-minute load above half the cores) is INCONCLUSIVE, never PASS.
10. **AC11's who, when, what**: the card names the option's label, the answer's time as `H:MM` (the app at UTC), and where it
    came from (`deep`, `inbox`, `CLI` or `terminal`), within 3 s of the answer, and still does on the same page 5 s on.
11. **AC12's pictures** are the real app's window at the reference window, light and dark (`DEEP_APP_APPEARANCE`): a card
    presented, armed, answered with its receipt, a default's receipt with Undo (reading 1's Undo) and closed elsewhere (from
    `deep inbox`). "Attached to the PR and shown to you in the session" no test can see. The taste call is `TASTE.json`'s
    `verdict` on exactly the files the run wrote, by SHA-256; until it is recorded the test is INCONCLUSIVE.

## Scope the criteria don't cover

No criterion names these, so nothing here tests them: the card's one path to the screen and the replica's controller calls
(Scope 11), the Agents chart coming back, reading order beyond the approval's facts and Allow, #1584's asker gone, a moved
pin, the closed set of #1464, presses undone as usage rows.

## Files

`helpers.ts` (IDs, plants, builds, worlds, the real app's driver, the stopped hub, the replica's driver), `probe.swift` (the
assistive client), `undo.test.ts` (AC1), `receipt.test.ts` (AC2, AC11), `change.test.ts` (AC3), `default.test.ts` (AC4),
`order.test.ts` (AC5, AC6), `unsent.test.ts` (AC7), `usage.test.ts` (AC8), `terminal.test.ts` (AC9), `press.test.ts`
(AC10), `shown.test.ts` (AC12), `TASTE.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
