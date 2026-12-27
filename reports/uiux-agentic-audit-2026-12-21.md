# UI/UX and agent-use audit, 2026-12-21

Base: main at `85c1b8d843`. Asked for: pull the latest change, audit package by package, apply KISS, and hill-climb on a
simpler UI/UX and on how agentic DeepBuild is. This is the third round, after `reports/uiux-agentic-audit-2026-11-10.md`
and `reports/uiux-agentic-audit-2026-11-13.md`. Neither of those read the app's Rust code, nor the words of `asks`,
`verdicts`, `readings`, `channels`, `paseo` and `github`. This one did.

## Outcome

48 things changed, and about twenty smaller texts, in eleven packages and crates. A question to you shows each fact once,
in fewer words, and your silence is never recorded as "I did it". An agent that declares its work is judged on it, and
hears what failed rather than a hash. Outside the app, each fix in the tables was first shown failing on main, except the
few rows that say otherwise.

Two of the 48 came after the first report, when you asked for them by name: an idle agent is told when its slow check
fails, and a text scrubber that stops answering no longer hangs the hub or a test file. Both are written, with their
tests. Neither has been compiled or run.

Five things to know before reading on:

- **Those two fixes are drafts until they have run.** No build slot came free on this Mac from 18:22 to 20:21, and no
  test slot from 18:40. Their tests have neither failed on main nor passed here. The commands are under Verification.
- **The app's new tests have never run.** Testing had gone past the hour this repo gives one change, so it was stopped
  with them still queued. Seven of the app's 13 fixes were seen working in its replica. Six were not: the table says which.
- **One test near the biggest change never passed.** `claim-replay.test.ts` caught a mistake in an early version of the
  judging of a declared claim. The mistake was fixed, and the one run after that never reached its hub. Run it next.
- **Pause still does nothing, as on main, and three pages in the View menu can show nothing.** Open issues build all four
  (#2023, #2000, #1096, #1034). Until then the button and the menu rows promise what isn't there.
- **The size.** 2,419 lines added and 649 removed, besides this report. Of the added lines 1,038 are code and 1,367 are
  tests. That is well past the repo's 400 for one pull request. It splits in three if you want that: the app (`crates/`),
  the questions and stops (`asks`, `verdicts`, most of `hub`), and the terminal and texts (`cli`, `github`, the command
  files of `hub`).

## How it was measured

- **Reading.** Seven readers, each with its own packages, read the 42 TypeScript packages and the 85 crates for two
  questions: what does a person read or do that they needn't, and where does an agent stop, guess or pay tokens for
  nothing. Each finding named its code, what pins it and the design line it rests on. A finding was applied only after
  it was reproduced on main or read again in the code.
- **Question cards.** The app's own replica (`deep-drive`) drew all 81 sample questions in `packages/asks/sources.json`,
  on main and on this change, and a script counted what each card shows.
- **Pages.** The same replica opened 74 pages and states on both, among them an empty home, a busy one, a stopped
  hub and a small window.
- **Commands.** `deep --help`, and 140 command forms in a home nobody set up.
- **Repeats.** 400 simulated successful repeats of one command at three spreads, through each build's own `History`.
- No real agent was started and no model was called.

## Scoreboard

| Measure | Main | This change |
|---|---|---|
| Kinds of question where silence was recorded as "I did it" | 6 of 81 | 0 |
| Words on the 81 question cards | 3,773 | 3,541 |
| Lines on them | 691 | 644 |
| Lines that show a raw key, as `effect: push` | 122 | 78 |
| Cards that say "at tomorrow" or "at Sun" | 79 | 0 |
| Cards that show a raw ID | 23 | 22 |
| Words on the 74 pages and states | 1,158 | 1,013 |
| Lines on them | 389 | 344 |
| Labels with nothing after them, as "Installed: " | 12 | 0 |
| A zero shown as a count | 6 | 0 |
| Titles cut short in the list | 205 | 181 |
| Controls on them | 104 | 104 |
| `deep --help`, words (824 on Nov 10, 1,089 on Nov 13) | 1,469 | 1,260 |
| Ordinary repeats of a command called late, of 400 | 194 to 202 | 0 to 14 |

Nothing measured got worse, so nothing was taken back. What is left on the cards is mostly `public`, on 43 of them, and
the four lines of a task for you (`steps`, `where`, `why`, `proves`). Blind suite 327 pins both.

The repo's own quiet check, against main at three looks (1512x982 light and dark, 800x600 light): 0 findings on 119 page
views. It first named 13 names that had left the tree. Each is now in `crates/deep-app/moves.json` with where it went.

## Fixed

Outside the app, each fix has a test that failed on main for the reason named, unless the row says otherwise. The outputs
are in `reports/uiux-agentic-audit-2026-12-21/failing-first.txt`.

### Questions a person gets

| On main | Now | Where |
|---|---|---|
| A task for you that nobody did was recorded as "I did it" when its time ran out, from nine places. The agent went on as if you had done it. | It stays blocked, and the card says so before then. | `asks`, `hub` (`core`, `doctor-tasks`, `host-relay`, `jobs`, `libraries`, `questions`, `teardowns`, `doc-checks`, `mcp-operations`) |
| "I did it" on one step also answered the agent's next step of that kind. You never saw it, and the agent heard "done". | It answers that step alone. | `asks/src/index.ts` |
| DeepBuild's own questions share one thread, so once five were open the next was held behind "This session keeps asking" and could time out unseen. | Each is shown. | `asks/src/index.ts` |
| "The agent can do it" was offered on tasks no agent had raised, where nobody heard it. | It is offered only where an agent asked. | `asks/src/answers.ts`, `hub/src/work.ts`, ADR 0108 |
| After "I did it" for a library that was offline or a tool that was missing, the same trouble never asked again. The agent went round BLOCKED for good. | It asks again. One you left blocked stays quiet. | `hub/src/libraries.ts`, `jobs.ts` |
| A machine item you left blocked was asked about again at once. | Not before the time its card named. | `hub/src/doctor-tasks.ts` |
| "Run it as root" and "Go ahead" on a held purchase read as if DeepBuild would act. Both run nothing. | "I'll run it", and the question says how. "I'll do it" / "Skip it". No test of the words. | `hub/src/hosts.ts`, `intake.ts` |
| Two questions named sessions by raw ID, and one label promised to stop a session that nothing stops. | Each session is named by what it works on: `"Cart totals" (claude-code 3f2a9c1e)`. The question about a held file has no test. | `hub/src/rows.ts`, `siblings.ts`, `path-leases.ts` |
| A merge that named no commit asked you first and was refused after your yes. Named properly, it asked again. | The agent is corrected first, so you are asked once. | `hub/src/holds.ts` |
| A card repeated itself: raw keys (`effect`, `target`, `point`), "undoable" beside each step's own, the same sentence as question, step, place and reason, "at tomorrow". | Each fact once, in words. Counted on all 81 cards; its unit tests have not run. | `deep-app/src/kinds.rs`, `copy/` |
| "Split the issue" on a claim that stalled drafted a new issue, and nobody was ever shown it. | The agent is handed its title and items, to give you in its final message. The card says it is a draft for you to file. | `hub/src/stop-judging.ts` |
| The card of a task or a send said "Answering saves it for this project". The hub saves neither. | It says so only when the hub will. Read on all 81 cards; its unit test has not run. | `deep-app/src/kinds.rs` |

### The app

None of the app's tests has run on this change. "Seen" is what was watched instead, in the app's replica on a saved record:
*both* is main and this change, *main only* is the fault and not yet its fix, *no* is neither.

| On main | Now | Where | Seen |
|---|---|---|---|
| "Write to it" on an agent's row sent your words to whichever agent was open. | It opens that agent first. | `actions.rs` | main only |
| Words half typed for one agent followed you to the next page and went to the wrong agent. | Each agent and question keeps its own draft. | `words.rs` | both |
| "Later" on an agent that waits on you did nothing. | It puts its question off. | `actions.rs` | main only |
| "Can you add dark mode?" was turned away because it ends in a question mark. | A request starts work, however it ends. | `words.rs` | both |
| A question longer than the window pushed its answer buttons out of reach. | It scrolls, and the buttons stay. | `question.rs`, `card/page_card.rs` | both |
| With the hub stopped, "The hub isn't answering" stood three times, twice cut before the time. | Twice, whole. | `rows.rs` | both |
| An app newer than its hub listed up to 34 method names, gave three instructions and took two presses. | One sentence and one press: the update restarts the hub. | `hub_down.rs`, `views.rs` | no |
| The Agents page showed empty headings and labels, and an "Apply" that applied nothing. | Only headings with something under them, what waits for you above the rest, and "Open its card". | `agents.rs` | both |
| Rules with no rules read "0 rules · 0 text only" over an empty table. | "No rules yet" | `pages/wiki.rs` | both |
| The Terminal tab said "No terminal in this session." | It says which folder the agent runs in. | `views/terminal.rs` | both |
| "1 quiet agent" opened a page that didn't show it. | It opens the agent. | `list.rs` | no |
| A question of several lines filled its notification. | Its first line. | `notify.rs`, `said.rs` | no |
| A picture the app can't draw said `feature_absent: …`. | "Can't draw … here". The record keeps the code. | `scene_view.rs` | no |

### Agents

| On main | Now | Where |
|---|---|---|
| An agent that declared its claim before its task's checks were locked got no run and no verdict: its stop went through unjudged. | The repo's checks run at that stop. | `hub/src/core.ts`, `ask-tasks.ts`, `stop-judging.ts` |
| A bug the agent committed was called main's own, and the agent was let go. | FAIL, sent back with what the command printed. | the same |
| A check already failing on main sent the agent back to fix it. | Nobody is sent back, and the line names the check. | the same, `verdicts/src/line.ts` |
| `deep_run` said "failed", with a hash to look up. | It says what failed and at which line. | `hub/src/mcp-operations.ts` |
| Asking again for a check that was still running started it a second time. | The call joins the run, and the reply says how. | the same |
| A question still waiting told the agent to wait again. | It says the answer comes by itself, so the agent goes on. | the same |
| A slow check that failed after the turn had ended told nobody. Your row said the agent was fixing it, and the agent sat idle until you typed. | The agent is woken once, with the check's name and what it printed. If it can't be woken, or a question to you is open, its next prompt says it. Not compiled or run yet. | `hub/src/late-failures.ts`, `stop-judging.ts`, `stop-reply.ts`, `answer-delivery.ts` |
| About half of all ordinary repeats of a slow command were called overruns, "effect unknown". | Late is one and a half times the usual time. This narrows the design's line on overruns (2456). | `hub/src/waits.ts`, ADR 0115 |
| A session's start listed every file its neighbours had changed, and the neighbours that had changed nothing. | Three files and a count, and only a neighbour with an issue or a change. | `hub/src/siblings.ts` |
| `deep_search` found decisions you had overruled, and gave a chosen option as its ID. | Only decisions in force, in the option's words. | `hub/src/search.ts`, `reading/src/links.ts` |
| A call nobody answered for in time told the agent you had said no. | It says nobody answered. | `hub/src/holds.ts` |
| An agent that closed an issue by hand before its checks passed was told to wait for your choice. From the second try on it wasn't told where, even once you had chosen to keep the issue open. | It names the open question each time. After your choice, it says to finish the work. | `hub/src/holds.ts` |
| A task for you, in a repo with no approved check, was refused with "Name a check … it names none". | It says to write the steps in the reply to you instead. | `hub/src/mcp-operations.ts` |
| A value the canvas can't read was reported as a hub failure to try again. | A refusal that says how to write the value. | `hub/src/canvas.ts` |
| pi dropped the next call a refusal names, and the pictures `deep_show` draws. | It passes both on. Proven with a stand-in for pi's API only. | `pi/src/index.ts` |
| A refused DeepBuild command said "Only the person can run it, in their own terminal, where the OS confirms them", and nothing about what to do next. | "Go on without it, and name it in your final message for the person to run." No test of the words. | `deep-hook/default-rules.json` |

**What a wake costs you.** Each one starts a model turn on your plan. A failing claim causes at most one. An agent that
goes on failing is woken at most three times in a row, and failing the same way twice it becomes one question to you
instead. A check that newly passes starts that count again. A pass, a cause outside the code, a failure main has too and
a claim the agent has since replaced wake nobody. The hub keeps its list of checks to tell about in memory, as before,
so after a restart it wakes nobody for an earlier stop.

### The hub itself

| On main | Now | Where |
|---|---|---|
| A text scrubber that stopped answering without ending held whoever had asked it, for good: the whole hub, or a test file. | After 30 s, longer for a long text, the caller gets an error that names the scrubber. The text is withheld, the stuck one is killed, and the next text gets a new one. Not compiled or run yet. | `evidence/src/scrub.ts`, `scrub-worker.ts`, ADR 0116 |

### The terminal

| On main | Now | Where |
|---|---|---|
| `deep land --repo . judge` and the typo `jugde` went to the hub as a landing round, which can merge pull requests. | Usage, exit 2, nothing sent. | `hub/src/land-command.ts` |
| `deep work` and `deep start approve` printed an ID to say yes to, not what the yes would start. | The whole question, then the line that says yes. | `land-command.ts`, `start-command.ts` |
| The approval command could not be pasted: `<name>` in it, and no key named. | It signs as it stands. | `approval-asks.ts` |
| `deep status` printed a long question whole, and `--why` refused the ID other commands print. | One line a question, and any of the ID, its start or the name. | `list.ts`, `rows.ts` |
| `deep doctor` ended on what it hadn't checked. | What failed comes last, where you are looking. No test of the order. | `doctor.ts` |
| Help was 1,469 words. | 1,260, with the same commands. Measured, no test. | `cli/src/main.ts` |

### Smaller, in words

None has a test unless it says so.

- **Questions.** "The agent offers: …" no longer ends "The person decides." A forced push, a send after a "proceed" and a
  reply to a reviewer say "only you can allow it". An option's label drops "(recommended)" and "(default)". An agent's step
  no longer says its place is "where the step says". The stalled claim's question is shorter.
- **What an agent reads.** "The person's" where it said "your". A refused call ends "Go on without it." With the hub away,
  the refusal says to go on with the rest and run the call again once it answers. An agent that ended on a question is told
  the call to make: "call deep_ask with its kind, question, options and recommended". A held `deep_job` says when to call
  again, and an asset with no license is answered with the tool that fetches one. A slow check's send-back says as much as
  a fast one's. A chat line too wide drops the receipt before the cause, and a claim with no requirement shows no "0/0"
  (tested). `deep_status` shows the words of each question that waits (tested).
- **Terminal and phone.** `deep inbox` gives the `deep undo` for what your own saved decision answered. `deep memory` gives
  the command that keeps, removes or overrules each line. `deep install` lists only the permissions asked for. `deep rules`
  says to approve only when there is something to approve. An unknown library or workspace is answered with the ones there
  are, and a gateway token nobody issued with the command that lists them. A pull request comment cut to size names the
  change to give `deep report`. A question closed on a phone says how in words.
- **The app.** What reading your history means at setup, what the box answers, and what to do with a repo link.
- **Two change what happens, with no test.** A workspace can be given by its name where only its ID was taken. The issue
  drafted for a switch that is still off is handed to the agent, as a split's is.

### Kept as it was, on purpose

- Every string in `crates/deep-app/safety.json` still shows, and no blind suite was edited.
- A question still raises no new strip, banner or row. Nothing was added to the window.
- Tool descriptions are untouched: four blind suites pin them.

## Found and not applied, most useful first

Checked again in the code by the author unless a line says "a reader's". This round filed no issue. The tracker was
searched for most of these, and the open issues that cover one are named. No other was found.

### For agents

1. **With several tasks open, a stop speaks only for the newest.** The design judges it against them all, and each one's
   checks run. But only the last claim's failures go back to the agent, at the stop and now in a wake (`judging` in
   `stop-judging.ts`).
2. **A Codex agent can be sent back for the same slow failure without end.** A stop held for its slow checks sends their
   failure back past the count that ends in a question to you after three (`stop-reply.ts`, where `slowStop` answers). From
   the code: nobody has watched it happen.
3. **A failure that main already had starts no fix.** The design says it becomes one fix task per cause. Today it is
   named in one line and nothing more.
4. **The canvas knows the fix and doesn't say it.** The catalogue holds the sentence that fixes a refused item, and the
   reply says "can't evaluate this" (`deep-show/src/hub/revise.rs`). A reader counted twelve such places, among them
   43 exact messages for a 3D look that are thrown away. Left: it is Rust that needs `deep-show`, which exits 2 at its
   start on this main, and another session works there.
5. **An agent never hears that the app couldn't draw what it showed.** `deep_show` answers before the app draws, and the
   app's refusal is recorded as `layer.refused`, which nothing reads.
6. **"Nothing was recorded" may be false.** `deep-hook/src/actions.rs`, `hub/src/mcp.ts` and pi say it when the hub stops
   answering, which can be after it recorded the call. Suites retry on that text.
7. A fetch waiting on your yes reaches a canvas call as `BLOCKED: {"status":"held",…}` (`hub-canvas.ts:377, 541`).

### For people

8. **Pause does nothing.** The app records `session.paused`, and no code reads it. The agent carries on. #2023 is open for
   it: its calls refused, with your reason, until you resume it. How you resume isn't said there or in the design.
9. **Three pages in View and ⌘K can never show anything.** Numbers, Index and Document draw "No numbers yet" and the
   like whatever the record holds (`unbuilt_page`). #1465 lists them ahead of being built, on purpose. #2000, #1096 and
   #1034 build them.
10. **A default you undo and then answer yes does nothing.** Seen in `libraries.ts`: when a fetch's question runs out, the
    fetch is dropped, a later yes finds nothing, and the agent is told "you declined". A reader counted 13 such sources.
11. **Answers that promise more than they do.** "Fund the live runs it needs" only starts the send-backs again. "Keep
    this one" reaches the session that raised the question and not the other. "Is it still so?" offers "It still holds"
    and "Not now", and no "no".
12. **A spent plan limit is a card whose one step is "Nothing: the task closes by itself at the reset".** A test holds it.
13. **Every unresolved review comment becomes a question at the next claim, before the agent has tried to fix it**
    (`open-items.ts`). Resolving the comment closes the item and leaves the question open.
14. **The box says nothing about what it is for**, and its hint names a "Send" button an ask's page doesn't have. A blind
    suite pins the hint; a placeholder is your call.
15. **A yes to one npm package, once saved, is a yes to every npm package in that project.** The code means it so
    (`standing.ts`: "a standing rule for that tool covers them all"), and the card doesn't say it.
16. A half-typed draft is kept per agent and per question, but not through a quit or a crash, which the design asks for.
    Every page that is neither shares one draft.
17. **The card that starts a project is unreadable.** A brief's page is Markdown with line breaks, and the app draws both
    as typed: `# Plan a five-day trip…\n\n**What it makes:** a plan…\n\n**Tasks:**\n1. …`. The escape is deliberate for a
    command, and unit tests pin it. A brief needs its own rows. Same on main.
18. A notification still ends "at tomorrow 16:40" when the deadline is not today. Blind suite 883 pins the sentence.

### Found on the way

19. `deep debug bundle` ends in a Node stack when `deep-evidence` isn't built.
20. `skills/deepbuild/SKILL.md` is 1,921 tokens, over its own suite's 1,900.

## Verification

Tests ran on and off from 14:17 to 17:44, far past the hour this repo gives one change. They were then stopped. What was
running or queued proves nothing, and is named here. The load was 50 to 490 on 18 shared cores.

**Passed on this change, at the last run of each**

- The first report's 34 new tests outside the app. 33 have their failure on main saved. The other, "a broken item you
  say you fixed is asked about again while it still fails", passes on main too: it is a guard, not proof of a fix.
- The files they sit in and those beside the code, whole. `hub`: `ask-tasks`, `canvas-hub-failure`, `decision-hits`,
  `doctor-left`, `gate-answer-origin`, `guard-forms`, `holds`, `install`, `jobs`, `landing-gate`, `onboarding`,
  `pack-offline-many`, `past-sessions`, `reach-scope`, `row-actions`, `run-answers`, `send-back-smallest`,
  `siblings-notices`, `siblings-order`, `split-told`, `stop-spec`, `teardowns`, `tried-again`, `waits`,
  `workspace-landing-once`. Also `asks`, `verdicts/line`, `reading/links` and `pi/tool-replies`. Fifteen of the `hub`
  files ran before 17:35, when `stop-judging.ts` got its last edit of the first report: handing over a draft, and one
  question's words. All of them ran before the two later fixes, so they say nothing about those.
- Earlier in the day, some of them before the last edits to what they read. 14:17 to 14:55: `claim-defaults`,
  `codex-files`, `late-fast-lane`, `gate-recovery`, and in `asks` `timing`, `block`, `hand-on`, `sign-in`, `reach-scope`,
  `stops-held` and `continues`. 15:44 to 16:28: `land-command`, `list-text`, `state-table`, `gateway-command`,
  `person-command`, `library-command`, `github`, `comment-report`, `doctor-fix`, `clock`, `host-rows`, `claim-intake`,
  `gate-runner`, `codex-hub`, `snapshot-sibling`, `installed-stop`, `limit-stop`, `prompt-workspace-stop`, and
  `cli.test.ts` but for one test, which wants a Node older than 24.22.0. Of the 38 tests in the five from `codex-hub` on,
  15 were skipped, and why wasn't looked into.
- Blind suites, unchanged: 3460, 884 and 1814, one file each, and 352.

**The two later fixes: INCONCLUSIVE, nothing has run**

A build waited in line from 18:22 and tests from 18:40. Neither got a slot. I stopped both at 20:21, when the hour this
repo gives a change was over. To run them, from the worktree, one after the other:

```sh
DEEP_LEASE_WAIT=180 scripts/lease npm run build -w @deepbuild/evidence -w @deepbuild/hub
node scripts/throttle.mjs test --wait 180 -- node_modules/.bin/vitest run packages/evidence/test/scrub-stuck.test.ts \
  packages/hub/test/late-failures.test.ts packages/hub/test/late-failures-hub.test.ts
```

What was in that line, by name:

- The build of `evidence` and `hub`, and the types of the three new test files.
- Those files, 16 tests, here and on main, where `scrub-stuck` and `late-failures-hub` must fail.
- A test file with a timed-out test that goes on scrubbing, on both trees: it must end by itself here and hang on main.
- 16 faults planted in the new code, one at a time. A new test must catch each.
- The tests beside them: `evidence`'s 13 older files, `stop-spec` (it now shares a helper with the new test), blind suite
  39 `lanes`, and in `hub` `split-told`, `stall-progress`, `stall-receipt`, `stall-recovery`, `gate-recovery`,
  `gate-answer-origin`, `switch-asks`, `given-back-notes`, `prompt-reply-gone`, `codex-hub`, `codex-loop-verdict`,
  `late-fast-lane`, `background-hold`, `continues`, `promises-hub`, `forgotten-sessions`, `setup-failure-safety`,
  `claim-replay` and `waiter-bound`.

Three more blind files belong with them: 82 `pr`, 352 `blocked` and 1532 `held`. In each a check fails, or a FAIL is
planted, in an idle session that must not be woken. I found them by reading every line in the tests that says a session
isn't woken, 115 of them, and the titles of every test about slow checks. By reading, the new code keeps all three. A
fourth, 85 `hub/held`, asks the same and fails on main today, so it can't tell.

Reading is all that stands behind these two fixes so far. It caught five mistakes in earlier drafts of the wake and its
tests, one of which would not have compiled. So expect a run to find something.

**Edited after the last test run**

Three places, each found by reading the whole change again:

- `deep inbox` offered to undo a decision another person had answered. `reach-card-words.test.ts` would have failed on it.
- `deep status --why` with a name two agents share answered about IDs.
- A declared claim in a repo whose checks file can't be read went through with no verdict. The gate now meets that error
  itself and answers BLOCKED with the cause. This one has no test yet.

`hub` has not been compiled since, for want of the same slot. The three files parse. No test has run on any of them.

**Fails here, and not because of this change**

- 965 `starts` (three of five) and 325 `stalled` (both). Since Dec 10 main holds a stop only in a repo whose checks you
  approved (`eaaf19155f`, #1833). Both suites are older and approve nothing, so their stops go through with an empty
  reply. This is from the code: neither was run on main.
- 325 `switch` is refused one step before what it tests. Main's own list has it failing on both sides
  (`reports/issue-2345-rows.tsv`).
- Run on main too, and failing there the same way: 85 (11 tests), 26 `ask` (two), 318 (four), 2653's first criterion, 322
  `early-claim` (at its setup), `answer-options.test.ts`, and one of three in `verdict-stop.test.ts`.

**INCONCLUSIVE**

- **`claim-replay.test.ts`, the first of the older ones to run.** It failed on an early version of the new judging of a
  declared claim, for a mistake that was then fixed: a repo with no approved check got INVALID. Its one run after that
  never reached its hub. The code now does what it expects, by reading. Not run on main.
- **The app's tests.** Its unit tests compiled and never ran. `crates/deep-replica/tests/box_and_menus.rs`, eight tests
  that drive the real app, has not yet compiled to the end. Neither was tried against main's app.
- `waits-hub.test.ts`, one of its two. The overrun is recorded and the chat line shows; the last line then reads a second
  record the hub writes just after the first. Not run on main.
- 120 `overrun`, and 27 `waits` with its redraft. They sit beside the new rule for a late call. In each the hub was
  unreachable, or the hook gave up on it. The rule moves the line by 0.5 to 0.75 s there, and they waited 12 s and 300 s.
- `cli-peer.test.ts`: one test timed out, and one could not build `deep-hook`, because this Mac's shared compile cache
  was stuck then. It answers again. `gate-stop.test.ts`: three of seven, one of them now and then on main as well.
- 1161 `install` (one of five wanted a program not yet built), 354 (one of six), 345 and 84 (every test tried skipped
  itself, their way to say so), 965's other two, 26 `errors`, and the rest of 2653.
- BLOCKED: suite 40 and `pi/test/{guards,lifecycle}` want pi 1.4.0. This Mac has 1.5.0.

**Not run**

- 261 of `hub`'s 305 test files; the repo leaves whole suites to its main watch. 44 of them import a file this change
  edits: `action-report`, `background-hold`, `canvas-coalesce`, `canvas-deadline`, `canvas-layers`, `changes-read`,
  `channel-link-write`, `doing-line`, `duration-fold`, `examples`, `floor`, `gate-queue`, `given-back-notes`,
  `hand-on-channels`, `held-rules-race`, `host-changes`, `hosts`, `job-checks-when`, `job-each-output`, `job-made-by`,
  `job-may-write`, `job-rows`, `job-served-data`, `job-session-close`, `memory`, `numbers`, `pack-release-recovers`,
  `pack-restart`, `peer-sender`, `prompt-reply-gone`, `push-targets`, `quoted-config-3114`, `reserve-wait`,
  `shared-runs`, `show-call`, `staging`, `stall-progress`, `stall-receipt`, `stall-recovery`, `status-rows`,
  `switch-asks`, `verdict-chat`, `waits-command-position` and `waits-follow-flags`. Fifteen more read what it prints or
  answers: `reach-card-words`, `deep-server`, `asleep`, `answer-after-restart`, `relations`, `notification-idle`,
  `waiter-bound`, `done-reader-fold`, `gateway-scopes`, `late-stamp`, `mcp-rebind`, `mcp-unreadable-line`,
  `startup-memory`, `memory-overrule` and `provisional-decided`.
- `asks` `hold-length` and `window-room`; `cli` `engines`, `kinds` and `loads`; `github` `landed` and `rest`; `verdicts`;
  and ten of `reading`'s eleven.
- Blind suites that read what changed: 33, 39, 49, 55, 154, 323, 327, 342, 354's other files, 567, 823, 883, 965's
  redraft, 1141, 1172, 1332, 1342, 1455, 1458, 1460 to 1464, 1502, 1531, 1578, 1731, 1773, 1806, 1811, 1812, 1840, 1861,
  1863, 1885, 1914, 1998, 2018, 2019, 2026, 2084, 2118, 2197, 2403, 2652, 2655, 2661, 3234, 3390, 3407, 3461, 3517, 4157,
  4436, 4438, 4439, 5014, 5145, 5230, 5304, 5369, 5446, and 84's `reach` and `sort`. 319 and 320 ran on the first version
  of the new default, not the last.
- In place of those runs, the 139 phrases this change removed were searched for in every test file, and strict comparisons
  of the replies that gained a field were read. One break turned up, the undo above. A search isn't a run.
- `node scripts/affected.mjs`, the preflight, clippy, and any real agent session.

**Checks that read the source**

24 source lints, `twins-lint --listed`, `public-text`, `record-reader-guard`, `plant-lint`, `text-lint`, `proof-guard`,
`known-failures-check`, `repo-rules`, `cache-lint` and `rustfmt --check`. All but the last ran again at 20:32, on the
final code; no Rust file has changed since `rustfmt` passed. Six fail, each naming only files this change doesn't touch:

- `size-ratchet`: `deep-gpu-layer/src/main.rs`, `deep-logic/src/piece/checks.rs`, `deep-logic/src/world/world_impl.rs` and
  `deep-replica/src/drive/mod.rs`.
- `wide-target-lint`: `deep-scene3d-render/src/rays.rs`.
- `loads-lint`: `tests/acceptance/284/helpers.ts`.
- `cache-lint`: `deep-gpu-layer/src/finals.rs`, `deep-player/src/play.rs` and `deep-scene3d-render/src/path.rs`.
- `known-failures-check`: a row that names #5256, which is closed.
- `repo-rules`: `packages/hub/test/startup-memory.test.ts` sets a V8 flag after its start, and
  `crates/deep-player/web/dist/full/player_bg.wasm` is older than three of its shaders. Its check for secrets passes.

Main was then merged in at `6e22670760`, with no conflict. The same checks but `rustfmt` ran again on the merged tree at
21:08. `size-ratchet` now passes. The other five fail as before, only on main's files: `wide-target-lint` names two
more, `cache-lint` one more, and `repo-rules` only the V8 flag. Nothing was compiled or tested after the merge.

**For whoever merges this**

- Suite 2403 compares every English page with the merge base byte for byte. It fails on any change to the app's words, and
  passes again once merged.
- One assertion changed: `kinds/tests.rs` expected an `undoable` line on a push's card, and now expects none.
- A shared test helper changed: `packages/hub/test/approve-checks.ts` can keep more checks approved, and commits the whole
  folder. `claim-replay`, `gate-stop` and the new `stop-spec` use it.
- The 13 rows in `moves.json` cite #1464, the check's own issue, because this round has none.
- Another open change of today adds a decision note numbered 0115 too. The names differ, and the repo already holds five
  numbered 0112.
- Some blind suites carry a planted copy of a whole source file, and this change leaves 74 of them further behind, in 18,
  39, 40, 83, 111, 120, 567, 788, 1176, 1334 and its redraft, 1632, 1813, 1865, 2084, 2109, 2200, 2331, 2568, 2570, 2647,
  2699, 2896, 2973, 2974, 2975, 3158, 3243 and 3282. All but four had already drifted from main's file. No edit broke a
  planted line, of 215 checked.

## What was covered

"Read" means the code that shows words to a person or an agent, and the code that decides what they are asked. It is not
a review of the rest.

| Area | Run | Read | Not looked at |
|---|---|---|---|
| `deep-app`, `deep-shell`, `deep-canvas-popup`, `deep-canvas-input`, `deep-text*`, `deep-hdr` | the real app code in its replica, on both trees | every page, the box, the menus, the question card | `app/src/views/layout.rs`; the Agents page with a real sync waiting; the older-hub page as drawn |
| `asks`, `channels`, `github` | every sample question, drawn | what a card, a phone and a pull request show | `github/src/{report,change,rules,apps,pushes,landed}.ts`, only searched |
| `cli`, `config-eval`, `archive`, `otlp`, `env-local`, `workspaces`, `routing-replay`, `buying`, `briefs` | help, 140 command forms in a fresh home | command files and their messages | `hub-control.ts` past the hub's start and stop; `packs.ts`; parts of `starts.ts` and `workspace-actions.ts` |
| `hub` | a real hub in tests, on both trees | everything that raises a question, answers a tool, judges a stop or prints | the budget ledger past `wait()`, the design of `box.change`, the reply after `extension.activate` |
| `pi`, `paseo`, `extension-host`, `jobs`, `reading`, `sources`, `contracts` | `pi` with a stand-in for its API | what a tool answers and refuses | `packages/jobs`' own error texts, `sources/{gmail,linear}`, paseo's guards and client, most schemas |
| `runner`, `gate`, `budget`, `checks*`, `leases`, `readings`, `supervisor`, `verdicts`, `evidence`, `conformance`, `proof`, `resolver-decisions`, `record`, `adapters` | through the hub | what sends an agent back, and in which words | |
| `deep-hook`, `deep-policy`, `deep-local-socket`, `deep-supervisor` | built; called by the hub | rules, refusals and the lines a hook prints | the shell parsing itself, read for its messages only |
| `deep-show`, `deep-play`, `deep-player`, `deep-replica`, `deep-canvas*`, `deep-logic`, `deep-scene3d-render`, `deep-catalog`, `deep-module-catalog`, the readers, `deep-codecs`, `deep-images`, `deep-fonts`, `deep-net*`, `deep-relay`, `deep-game-check`, `deep-urdf`, `deep-lottie*` | `deep-replica` only | the calls an agent makes and what they refuse | the rule texts in `packs/`; `deep-canvas-media` past a count; no canvas call was run |
| `wiki` and 33 more crates (`deep-gpu-layer`, `deep-physics-*`, `deep-effects-*`, `deep-panel-runtime`, `deep-math-layout`, `deep-sandbox-wasmtime`, `deep-journey-cdp`, `deep-typeset` and the like) | | their messages only, listed and skimmed by the author; of `deep-gpu-layer`'s 533, a quarter | everything else in them |
