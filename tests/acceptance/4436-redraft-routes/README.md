# Redraft acceptance tests for #4436: a repo link and a read-only question on a project page or with no page shown

A blind redraft, written at base commit `d1077698f` from issue #4436 (body, its three comments, and the owner's scope call
in the latest one), the design and the base. It covers what the first blind suite (`tests/acceptance/4436/`) left out by
the owner's earlier narrowing: criterion 3's repo links and questions, and criterion 1's `UniversalRouting` over them. It
was written without reading any branch, PR or worktree that implements the issue. The implementing agent does not edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- `gh issue view 4436 --comments`. The owner's scope call: a repo link (a forge link with an owner and a name, as
  `@deepbuild/briefs`' `repoLink` reads it) on a project page or with no page shown opens that project's page and changes
  nothing when the hub knows the repo (a checkout whose `origin` is that link), and otherwise gets one line saying
  starting from a link is #1341's, with nothing made or sent anywhere else. A read-only question on the same pages is
  answered in the box's reply line and writes nothing: "what did you learn?" lists your lessons from memory, "what costs
  me most?" names the costliest part from the numbers page, and any other question gets one line naming the questions it
  answers. No new UI surface. The start card (#574) and Return's line (#1586) stay with those issues.
- `AGENTS.md`; `node scripts/design-section.mjs --issue 4436` (Scope's One input: "A link for a project already set up
  opens its page"; Keymap, placement, window); `docs/technical-design.md` lines 224–225 ("What did you learn this week?"
  and "What costs me most?", asked in the app's box).
- At the base: `crates/deep-app/src/words.rs` (`hub_say`, `Said`, `box-said`, `box-send`, `box-draft`);
  `crates/deep-replica/src/drive/{mod,hubcopy,see}.rs` (`launch`, `stored`, the copy's `box.say` answer "A replica drafts
  nothing.", every unknown method answered `{}`); `tests/acceptance/1462/fixtures/record.events.jsonl`;
  `packages/hub/src/box.ts` (`READS`, "The box can't read"), `intake.ts` (the `repoLink` line naming #1341),
  `packages/briefs/src/index.ts` (`repoLink`), `hub-control.ts` (`box.say`, `memory.list`, `numbers.read`),
  `memory.ts` (`lessonsOf`), `numbers.ts` and `packages/readings/src/{panel,record,types}.ts` (`spend.usd` rows),
  `packages/hub/src/words-command.ts`; `tests/acceptance/1461/helpers.ts` (`Replica`), `tests/acceptance/16/helpers.ts`
  (`tempDir`); `scripts/proof-change.mjs` (`criterionId`, checked against the issue body); `scripts/lanes-lists.mjs`.
- The first suite, `tests/acceptance/4436/` (README, helpers.ts, every test, lane.json, BASE-FAILURE.txt), for its
  conventions and pinned surfaces, reused here by import and never edited.

## How to run

macOS, Node 24.22 or newer first on `PATH`, cargo on `PATH`:

```sh
npm ci --ignore-scripts && npm run build --workspaces
caffeinate -di node node_modules/vitest/vitest.mjs run --root tests/acceptance/4436-redraft-routes --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4436-redraft-routes/tsconfig.json
```

- **Builds.** #1461's `Replica` builds `deep-drive --features deep-app/test-confirm`, and with `env-plants` too for a
  planted run, and copies each out of the target folder. A build that fails reads `BLOCKED`.
- **TLC.** The first suite's `runTlc`: `JAVA` and `TLA2TOOLS` default to the toolchain under
  `/private/tmp/doneright-tla-validate/toolchain/`; a missing one reads `BLOCKED`.
- **Folders and processes.** Each replica's HOME, output and fixture copy are under `/tmp`; no hub, `~/.deepbuild` or
  `~/.claude` is touched, no network. Only what a test started is stopped, by PID.
- **`--root` cache.** Vitest writes `node_modules/.vite/` here; delete it before committing.
- **Lane.** `lane.json`: alone, for the cargo builds, the Metal GPU and TLC's workers.

## The surface

The replica (`deep-drive`) in two launches:

- **A project page:** `launch.from: "fixture"` on a copy of #1462's record, opened at `project/docs`. The copy changes one
  thing: shop's two `session.start` events name as their `worktree` a real git checkout made by the test, whose `origin` is
  `https://github.com/acme/shop`. So the fixture hub knows that repo, and `project/shop` is its page.
- **No page shown:** `launch.from: "empty"`, which shows `page/home` with no project, ask or session. At the base this is
  what the app shows with nothing open, and its send control reads `Send`.

What the app sent its hub is read from `close`'s trace (`hub: [{method, params, error?}]`); what the record holds is
`stored`'s `events`, counted before typing and after Send. TLC on the implementer's model is criterion 1's surface.

### Pinned here: the implementation must provide these

1. **Read answers in the replica:** `launch.reads`, an object keyed by hub method. The replica's copy of the hub answers
   `memory.list` and `numbers.read` with `launch.reads[method]` as given, recording each call in the trace as it does
   every call. This suite passes `memory.list` `{lessons, rejected: []}` with two lessons in `memory.list`'s shape
   ("Never run \`rm -rf build\` in shop", "Run the cart tests before every push") and `numbers.read` `{rows, decision_one:
   []}` with three `spend.usd` rows in `panelRows`' shape, one per fixture task: `task:01KB1462TK0000000000000001` (Cart
   totals) 4.1, `…0002` (Release notes) 12.75, `…0003` (Search index) 0.9, and one `tokens.session` row. The costliest
   part is Release notes.
2. **A known repo is a checkout's origin:** a repo link is known when a session's `worktree` in the record is a git
   checkout whose `origin` is that link; its project is that session's project. The fixture addition is only the
   `worktree` rewrite above: no new event, no new launch key.
3. **Verbs on `box-send` before Send, on a project page and with no page shown**, the accessible name exactly:
   `Open project` for a link to a repo the hub knows; `Add repo` for a repo link it doesn't know; `Ask DeepBuild` for a
   read-only question ("what did you learn?", "what costs me most?", and any other question, here "how many sessions ran
   today?").
4. **A known repo link:** Send opens that project's page (`see().address` is `project/shop`), the record holds no new event,
   and the trace holds no write call.
5. **An unknown repo link:** Send leaves the page where it was, writes the one reply line `box-said` (its accessible name)
   containing `#1341`, keeps the link in `box-draft` exactly, adds no event to the record, sends no `box.say` at all (so no
   new-project brief, which `box.say` reaches when no repo is named, can start) and makes no other write.
6. **A read-only question:** Send leaves the page where it was, answers in `box-said`, adds no event and makes no write.
   "what did you learn?" reads `memory.list` and `box-said` contains each lesson's text; "what costs me most?" reads
   `numbers.read` and `box-said` contains the costliest part's task title (`Release notes`) or its subject. Any other
   question is answered in one line (no newline) that contains `what did you learn` and `what costs me most`, any case.
7. **What counts as a write:** every hub call in the trace except those whose method ends in `.read` or `.list` (but
   `row.read`, which marks a row read) and `box.route`, the issue's planned name for the router, if it asks the hub where
   words go. `box.say`, `session.note`, `ask.answer` and anything else are writes.
8. **Zero 5-regex dead ends:** no reply line for these inputs matches `The box can't read` or `The box reads:`
   (`box.ts`' `READS`).
9. **Plants: environment plants** selected by `DEEP_HUB_PLANT=<name>` in `env-plants` builds only, read through
   `plain::planted`, everything else as shipped:
   - `link-as-new-project`: a repo link on a project page or with no page shown reads `New project` on `box-send` and Send
     sends it to `box.say` as new words.
   - `question-as-new-project`: a read-only question reads `New project` on `box-send` and Send sends it to `box.say` as new
     words.
10. **Two more planted TLA+ configs** in `formal/tla-ux/`, beside the first suite's seven, each listing all five invariants
    under `INVARIANTS`, each making TLC report `UniversalRouting` violated, while `UniversalTypeBox.cfg` still finishes
    with "Model checking completed. No error has been found." over at least 2 distinct states. `UniversalRouting` must
    cover two more input kinds on a project page or no page: a repo link (opens its project if known, else answers and
    starts nothing) and a read-only question (answered, writes nothing).

    | Config | Wrong program | Violated |
    | --- | --- | --- |
    | `UniversalTypeBox.link-as-new-project.cfg` | a repo link on a project page or no page takes the new-project route | `UniversalRouting` |
    | `UniversalTypeBox.question-starts-work.cfg` | a read-only question starts work or writes | `UniversalRouting` |

### Merged surfaces, used as they are

`deep-drive --out <dir>`, `launch` (`from: "fixture"` with `fixture`, `from: "empty"`), `open`, `act` (`set`, `click`),
`wait_for`, `see` (`snapshot`, `address`), `stored`, `close` and its trace's `hub`; #1462's fixture record; `box-draft`,
`box-send`, `box-said`; #1461's `Replica` and builds; the first suite's `runTlc`, `invariantsOf`, `violatedIn`,
`distinctStates`, `INVARIANTS`, `RECORD`, `SHOP`, `said`.

## Criterion to tests

IDs are `criterionId` in `scripts/proof-change.mjs`, checked against the issue body.

| Criterion | ID | Tests | Wrong programs it fails on |
|---|---|---|---|
| 1 `UniversalTypeBox.tla` passes with 0 violations (`UniversalRouting` over links and questions) | `#4436.61f26435` | `model.test.ts`: `UniversalTypeBox.cfg` checks all five invariants and TLC finds no error | the base (no model); `link-as-new-project.cfg` and `question-starts-work.cfg` each make TLC report `UniversalRouting` violated |
| 3 (rest) a repo URL and a question show the exact verb before sending and route with no 5-regex dead end | `#4436.b0c66c2f` | `links.test.ts`: a known link reads `Open project` and Send opens `project/shop` with no write; an unknown link, on `project/docs` and `page/home`, reads `Add repo` and Send answers a line naming #1341, keeps the link, sends no `box.say`. `questions.test.ts`: "what did you learn?" and "what costs me most?", on both pages, read `Ask DeepBuild` and Send answers in `box-said` from `memory.list` / `numbers.read` with no write; another question gets one line naming both | the base (`Send`, `box.say`, "A replica drafts nothing."); `link-as-new-project`, naming the verb and the `box.say`; `question-as-new-project`, naming the verb, the missing lesson and part, and the `box.say` |

At the base all 10 tests fail (BASE-FAILURE.txt). The four fill tests and three model tests fail for the expected reason.
The two wrong-program tests also fail there, since the base reads no plant name and its send control reads `Send`, not
`New project`; they pass once each plant exists and the fill tests pass.

## Disputes and assumptions a redraft may revisit

1. **"No page shown" is `page/home` on an empty launch.** The fixture launch opens on its first ask, and `open page/home`
   there lands on that ask, so no-page is read from `launch.from: "empty"`. A known link isn't tested there, since an empty
   record knows no repo.
2. **The unknown-link verb `Add repo`** is this job's choice: the issue lists no verb for a link, and #1341 owns onboarding.
   `Open project` for a known one follows the design's "opens its page".
3. **The unknown link's draft is kept**, as for any send that did nothing (criterion 2's rule): nothing was taken.
4. **"Nothing is sent anywhere else"** is read strictly as no `box.say` and no other write for an unknown link: the hub's
   brief route already refuses a bare repo link with a #1341 line (`intake.ts`), but reaching it still sends your words to
   a write method and to the new-project route the owner excluded.
5. **"Names the costliest part"** is matched on the fixture task's title or its `spend.usd` subject, the numbers page's
   largest `spend.usd` row; the design's human-cost-by-part projection (R4) isn't on the base.
6. **"Lists your lessons"** is each lesson's text in the one `box-said` line, from `memory.list`.
7. **Reads go through the hub,** so a read-only answer is checked by its `memory.list` / `numbers.read` call in the trace;
   an implementation that answered from elsewhere would need a dispute.
8. **The planted names** are this job's; each names its wrong program in Pinned 9 and 10.

## Scope the criteria don't cover here

Full onboarding from a link (#1341); the start card's fields (#574); Return's line (#1586); the muted assumption line;
attachments; a link pasted with other words; links to a forge other than GitHub; questions on a session's or an ask's page.

## Files

`helpers.ts` (the two launches, the fixture copy with shop's origin, the read answers, writes and dead ends), `links.test.ts`
and `questions.test.ts` (criterion 3), `model.test.ts` (criterion 1), `tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`.
