# UI/UX and agent-use audit, 2026-12-22

Base: main at `658b8cd641`. Asked for: pull the latest change, audit package by package, apply KISS, and hill-climb on a
simpler UI/UX and on how agentic DeepBuild is. This is the fourth round, after the reports of
[Nov 10](uiux-agentic-audit-2026-11-10.md), [Nov 13](uiux-agentic-audit-2026-11-13.md) and
[Dec 21](uiux-agentic-audit-2026-12-21.md). The Dec 21 round merged with two fixes nobody had run. This round ran them
first, then asked two questions of every package: does this question need a person at all, and where does an agent stop,
loop, guess or pay tokens for nothing.

## Outcome

- **Every fix has now been compiled and run on the code merged with main.** The last 17 had not when the pull request
  opened. All 70 TypeScript test files this change adds or edits ran on the final code. Of their 710 tests 693 pass, 15
  need pytest, pnpm or Go, which this Mac doesn't have, and two fail on main too. The app's own tests pass, but for two
  that fail on main. What could not be judged is named under
  [the last parts of Verification](#the-proof-on-the-code-merged-with-main).
- **Fewer questions reach a person, and a late yes counts.** Nobody is asked about a key a tool printed, a step
  their own request covers, or a second approval where the merge is one. A yes that comes after the deadline now works
  for plug-in permissions, model calls, typed requests and paused runs too. And when you settle what done means after
  the agent has stopped, the checks that waited for it run.
- **An honest agent is sent back far less.** Of 60 recorded last messages that quote something in backticks, main sends
  back 21 and this sends back 2. A proven claim is no longer held by its own list of next steps.
- **An agent is told things once, and in time.** It hears when a question ran out, what you typed beside an answer, what
  the last attempt learned from you, and what to write in a refused canvas call. It no longer gets rules it has loaded.
- **A work run can land its work.** A session `deep work` started could neither push nor open a pull request, so its
  issue stayed at "working". Now it commits and the hub does the rest. GitHub also refused every git call the hub signed
  in over https, landings among them, and no longer does. In a repo whose spec names checks, this one too, every landing
  ended BLOCKED, because the folder it is judged in counted as untrusted. It now uses the trust of the checkout it lands
  in. Both were done after the audit.
- **A stranger's code neither leaves the sandbox nor lands without you.** On main, a check your spec runs outside the
  sandbox, and the build it needs, started for any pull request, whoever had pushed it, in a project you hadn't trusted
  too. The app a check starts could be handed your credentials the same way. And any pull request that links an issue
  landed once its checks passed. Now the first two need a project you trust, and a change that holds anyone else's
  commit waits for your yes to that commit. The login you sign DeepBuild in to GitHub with counts as yours. A pull
  request from a fork no longer stops every landing. And a session's own GitHub token ends with the session after a hub
  restart too.
- **A worktree is trusted with its repo.** A session in a git worktree of a repo you trust counted as untrusted, so the
  checks your spec names never ran for it, and where a spec names checks nothing it claimed could pass. It is trusted
  now if the trusted checkout itself lists that worktree.
- **The app goes where you pointed.** A notification opens its question, with the window closed or the app not running
  too. Later lasts, and ⌘K keeps the picked row in sight.
- **What this report first left open is closed, but for what only you can decide.** With two tasks open the agent hears
  about each. A missing tool is asked for by name. A no you gave is remembered. DeepBuild can be removed with its hub
  down. A run's pull request that you close or merge by hand ends its attempt.
- **It has been filmed, and the film found faults no test had.** Main and this change went through the same four
  stories. The pictures showed a row for every change a landing judged, a landed run that said its checks would never
  come, a name every session of a run shared, and five more. Two readers who then saw only the change found 14 more, and
  17 when they tried to break those fixes. Two new readers found 17 in those, and running them found three. All are
  fixed, and the four stories were filmed again on the final build.
- **The hub lets go of what a check printed.** Main keeps the whole output of its 64 newest runs in memory, and twice
  where the check failed. After 24 checks of 8 MB it holds 257 MB, and this change 64. The old suite that would have
  told had stopped working, and nobody had noticed.
- **Four blind suites that judged nothing on main do again.** Seven jobs that never saw this change wrote them afresh.
  Each new test passes here, and each catches its wrong program. They also found two faults this change had brought in.
  An agent that offered to deploy, publish or delete something was told to go ahead, on the word that the call would be
  held, which it often isn't. And my first memory fix covered only checks that pass. Both are fixed.
- **Last round's two unproven fixes have run, and hold.** The one failure was in a stand-in agent, not in them.
- **The largest gap is still open.** On this Mac DeepBuild would only watch, because it doesn't know the installed agent
  versions (#3538). See the first line under "What is still open".

## Scoreboard

| Measure | Main | This change |
|---|---|---|
| Recorded agent messages sent back for what stood in backticks, of the 60 in `adapters/corpus` that quote something | 21 | 2 |
| Last 60 merged pull requests whose own "next steps" would hold a proven claim at BLOCKED | 14 | 0 |
| Rules a session's start sends though the agent already loaded them, tokens, in this repo | 1,573 | 0 |
| The canvas gallery for Claude Code, characters | 51,045 in 2 replies | 29,635 in 1 |
| The same for Codex | 51,297 in 4 replies | 29,887 in 3 |
| Words on the 81 question cards | 3,500 | 3,416 |
| Lines on them | 561 | 518 |
| Cards that say "public: no" | 43 | 0 |
| What the hub's memory grows by at a check that prints 8 MB and passes | 8.0 MB | 4 KB at most |
| The same when the check fails | 16.0 MB | 4 KB at most |
| Words on 113 pages and states | 1,824 | 1,814 |
| The two tool lists an agent loads, characters | 46,951 | 47,009 |

The two messages still sent back quote `grep -rnw` for a longer command. Suite 1716 wants that.

## What changed

Each fix was shown failing on main first unless its row says otherwise. The output is in
[failing-first.txt](uiux-agentic-audit-2026-12-22/failing-first.txt).

### Questions a person gets

| On main | Now | Where |
|---|---|---|
| The card that offers to set Codex up said that "Claude Code's settings" would change. | It names Codex's. | `hub/doctor-tasks.ts` |
| A key a tool printed was "pasted into this session's chat", once for every session that saw it. | Only what a person typed counts, and one key is one question. | `archive/copy-file.ts`, `index.ts` |
| Asked to push, an agent that ended on "Shall I push?" raised a question whose answer was in the request. | The agent is told the request covers it and goes on. A yes, a no or a passed deadline is told the same way. | `hub/holds.ts`, `questions.ts` |
| Work about signing in, such as "fix the sign-in form", became a task for your own hands. | Only a sentence that asks you to sign in does. | `hub/questions.ts` |
| Repos where a merge is the approval still asked for a second one. | No question there. | `hub/approval-asks.ts` |
| Four kinds of question ignored a yes that came after their deadline: a plug-in's permission, a model call, a request typed in the box, and a paused work run. | The late yes counts, as the design says. | `hub/session-memory.ts`, `box.ts`, `work.ts`, `runner/utility.ts`, `budget/index.ts` |
| "Apply it" on a change an outside agent proposed applied nothing. | "Did you make it?" with "I made the change". | `hub/mcp-operations.ts` |
| A claim that stalled was split into a new issue by default, with nobody asked. | It stays open. Splitting is still the recommended answer. | `hub/stop-judging.ts` |
| A question whose session was gone kept counting as asked, so the next one was never raised. | It no longer counts. | `hub/holds.ts`, `gate-record.ts` |
| "I did it" in the terminal said the question was answered while its check still ran. | It says which check runs, and that the question stays if it fails. | `hub/inbox.ts` |
| `deep inbox` never showed what a default had decided. | It lists the last day's, each with its undo. | `hub/inbox.ts` |
| Two folders of one name that are both gone asked whether they were one project. | No question. | `hub/wiki-build.ts` |
| A standing rule you set for a library didn't undo your earlier no. | It does. | `hub/libraries.ts` |
| The runner's question about the first plan reading stayed open after the reading came. | It closes itself. | `runner/runner.ts` |

### The app

| On main | Now | Where |
|---|---|---|
| A question's notification opened the agent's page, not the question. | It opens the question. | `deep-app/open.rs` |
| After "Later", Home and the window opened that same question again. | They open the next thing. "Needs you" and the count still open it. | `list.rs`, `open.rs` |
| A setting picked in ⌘K while a question was up was typed beside "Say no", and sending it did nothing. | It goes to the box, and the question is left as it was. | `words.rs`, `open.rs` |
| In ⌘K, ↓ walked past the bottom of the list out of sight. | The list follows the selection. | `commands.rs` |
| "Notifications are off" was a dead line. | A click opens that setting. | `views.rs` |
| The Decided page said that a question took its default, and not which answer that was. | It names the answer. Seen on both apps. | `decided.rs`, `pages/decided.rs` |
| A failed check said "The agent looks at it next" when the agent had stopped. | "The agent stopped there, and waits for you." Its test can't be built on main. | `plain.rs` |
| Words sent to an agent nothing can wake said "Sent to the session." | "Saved. This agent reads it with your next prompt there." | `words.rs`, `hub/answer-delivery.ts` |
| With an old hub stopped, two buttons did one job, and restarting failed for good if its login service was gone. | One button, seen on both apps, and a restart puts the service back first. No test. | `hub_down.rs` |
| 43 cards said "public: no", including cards whose plan nobody had read. | Said only when something is public. Counted on both apps. | `kinds.rs` |
| A usage limit's row said to prompt the agent again, though DeepBuild does that. | It says DeepBuild continues it, and when. | `row-sentences.json` |

### Agents

| On main | Now | Where |
|---|---|---|
| A final message with a file name, a route, a version or an absolute path in backticks was sent back as evidence that doesn't exist. | A span is a file when it resolves to one or looks like a path, and a run when it starts with a program. | `gate/floor.ts` |
| `cd api && npm test` could not be quoted as `npm test`. | It can. `npm test \| tail -5` still proves nothing. | `gate/floor.ts` |
| Any fenced block was read as commands handed to the person. | Only a block tagged as shell. | `gate/open.ts` |
| A proven claim was held at BLOCKED by its own follow-ups, and nobody could close them. | Follow-ups are listed and hold nothing. What a verdict or a reviewer left still holds. **This changes a gate rule: see below.** | `hub/open-items.ts`, `stop-judging.ts` |
| A TODO taken out again stayed open. | It closes. | `hub/open-items.ts` |
| A question about other work silenced this work's failures. | It doesn't. | `hub/gate-record.ts` |
| After you split a stalled claim or accepted what was proven, an agent closing its issue was refused, and you were asked the same thing again. Only where you have said that issues close after their checks pass. | Your first answer counts. | `hub/stop-judging.ts`, `gate-record.ts` |
| The verdict line gave a check's reason when DeepBuild's own rule held the claim, and named the agent as owner of an INVALID one. | It gives the rule that holds it, and says the next step is yours. | `hub/stop-judging.ts`, `verdicts/line.ts` |
| A Codex stop in a repo whose checks nobody approved left its claim at "checking" for good: its slow checks never started. | They start once the stop is answered, and the verdict follows. | `hub/server.ts` |
| When a definition locked only after the agent had stopped, for instance because it waited for your answer, its slow checks never started. The claim had no verdict until the agent stopped again. | They start when it locks, unless the agent has gone on by then. | `hub/gate-runner.ts` |
| A Codex agent could be sent back for the same slow failure without end, and none of it was on the record. | The same failure twice ends in one question, and each send-back is recorded. | `hub/stop-reply.ts`, `stop-judging.ts`, `gate-record.ts` |
| Every start said it "loads mods DeepBuild couldn't read" for plug-ins that ship inside Claude Code. | They count as Claude Code. | `hub/mods.ts` |
| Six session starts in a row ran `claude plugin list` seven times, each a whole Claude Code process. | Once: a start that comes while it runs shares it. | `hub/mods.ts` |
| A start sent the rules of a file `CLAUDE.md` already imports, and a hub restart sent all rules again. | Neither. | `hub/rule-load.ts`, `session-memory.ts` |
| `deep_status` said an agent's claims and not what was left to prove. | It lists each open requirement and its check. | `hub/mcp-operations.ts` |
| When a question ran out, the agent that waited was never told. | It is told the default, and woken if idle. | `hub/answer-delivery.ts` |
| `deep_wait` dropped the words a person typed with an answer. | They come with it. | `hub/mcp-operations.ts` |
| The next attempt at an issue didn't know what you had answered the last one. | Its brief says so. | `hub/work.ts` |
| A session `deep work` started was told to push its branch and open a pull request. Its sandbox reaches no host, so nothing landed, and nobody was told. | It commits. The hub pushes the branch and opens the pull request once the turn is over and its checks have run, with the agents' app or else in your name. If the forge refuses, the issue's row says why. [ADR 0135](../docs/adr/0135-the-hub-pushes-what-a-work-runs-session-commits.md). | `hub/work.ts`, `landing.ts` |
| The approval of a work run said that commands reach no host, and then that each session pushes its own branch. | It says that DeepBuild pushes. | `hub/starts.ts` |
| The hub signed git in to GitHub with a header that GitHub takes only on its API. Over https a landing, a revert and a new project's first push all failed. | They sign in the way GitHub's git takes. Asked of GitHub itself, reading only: its push service answered 401 to main's header and answers 200 to this one. | `hub/forge-port.ts`, `landing.ts`, `intake.ts` |
| An attempt kept its slot for good when another landing round had landed its change, and a round that couldn't run was never tried again. | It ends once the record says its change landed, and such a round is tried again after 30 seconds. | `hub/work.ts` |
| On a busy Mac the hub can record a call after its turn's stop. The turn then looked unfinished, and its issue read "working" for good. | The newest event is the one that happened last, by its hook's own clock. | `hub/work.ts` |
| A session that died on an error after it had committed held its attempt at "working". | After ten minutes the attempt ends with the error's name and the next one goes on. Where the error is yours to clear, it waits for you. | `hub/work.ts` |
| In a repo whose spec names checks, every landing ended BLOCKED. Trust was read for the folder a landing is judged in, which nobody can have trusted. | It is read for the checkout the landing was asked for. The checks are main's, never the pull request's. [ADR 0136](../docs/adr/0136-a-landing-uses-the-trust-of-the-repo-it-lands-in.md). | `hub/landing-judge.ts`, `stop-judging.ts` |
| A drafted check your spec lists under `outside`, and its build, ran outside the sandbox for any pull request, in a project you hadn't trusted too. The app a check starts, which can be handed your credentials, did too. | A landing starts them only in a project you trust and on commits from sessions here or from an account of yours. Otherwise the change is BLOCKED, and says which is missing. | `hub/landing-judge.ts`, `github/delivery.ts` |
| The same held for a session's own claim in a project you hadn't trusted. | None of the three starts there. The claim is BLOCKED, and names the folder you haven't trusted. | `hub/stop-judging.ts` |
| A session in a git worktree of a repo you trust counted as untrusted, and nothing asked you about it. The checks your spec names never ran there, and in a repo whose spec names checks nothing it claimed could pass. | It is trusted if the trusted checkout lists that worktree. What a folder says about itself proves nothing. [ADR 0141](../docs/adr/0141-a-worktree-shares-the-trust-of-the-checkout-that-lists-it.md). | `hub/project-trust.ts` |
| The hint beside such a claim said to trust the project "in Needs you", where no such question is ever raised. | It says to open the project in Claude Code or Codex and say you trust it. | `hub/row-sentences.json`, `deep-app/copy` |
| A landing never asked whose change it lands. One from any account landed like your own once its checks passed. | One that holds a commit from neither a session here nor an account of yours waits, once its checks pass, for your yes to that commit. [ADR 0142](../docs/adr/0142-another-accounts-change-waits-for-your-yes.md). | `hub/landing-judge.ts`, `landing.ts`, `work.ts`, `github/delivery.ts` |
| One open pull request stopped every landing of its repo if it came from a fork, if its branch was called `Main`, or if its issue couldn't be read. Where your repo had a branch of the fork's name, that one was judged in its place. | A change is fetched by its number and judged by its own commits. One that can't be fetched or judged is held, saying why, and stops no other. | `hub/landing.ts` |
| A branch you pushed longer ago than GitHub's newest hundred changes to the repo, about a day here, counted as pushed by nobody. | GitHub's record of that branch is read too. | `github/delivery.ts`, `pushes.ts` |
| A commit somebody had pushed to a fork counted as yours once you pushed it to your repo as well. | Whoever pushed it first owns it. Your own repo is asked what a fork's push brought, since a fork whose main is old or gone leaves its newest commits out. | `github/pushes.ts` |
| One verdict's status that GitHub refused stopped the whole round, and its change was judged again in the next. | It stops no other. The change keeps its verdict, and the next round posts the status and lands it. | `hub/landing.ts` |
| A race with room for another attempt stopped while one of its changes waited for you, or once you had left it waiting. | It goes on to its other attempts, and lands the best. | `hub/work.ts` |
| In a work run, another account's newer pull request for an issue kept your own for it from being judged at all. | Each open one is judged, and yours lands once it passes. | `hub/work.ts` |
| A change that waited only on your answer, and that `deep land judge` had judged first, asked you nothing in a run under a standing rule. Each round tried to land it, and GitHub refused. | The run asks you, and what it reaches decides whether it lands before you answer. | `hub/landing.ts` |
| A commit a session made with `git pull`, or with a quoted option before `commit`, counted as nobody's. | It counts as the session's. | `hub/hub-shared.ts`, `session-state.ts` |
| A session that merged a stranger's branch, or only ran `git merge-base` over it, counted as the author of all its commits. | Only commits git itself made in the session's folder count, its merge commit among them. | `hub/session-facts.ts`, `hub-shared.ts` |
| A change that no longer merged went back to every session started on its issue, in a race to the other attempts too. | To the one started on its branch. | `hub/answer-delivery.ts` |
| In a project you haven't trusted, a work run would replace attempt after attempt over something no agent can clear. Read in the code, not run on main. | It asks you once for the whole run, naming the folder, and your answer lands each change it held. A race waits for that answer too, and no longer asks whether to try again. | `hub/work.ts`, `landing-judge.ts` |
| Where the spec's checks do run, a change that waited for your answer would have landed, or asked you, over a check that had failed or not ended. One that waited for the budget window was held on a verdict made before its checks ended. | Every check has to end first, and to pass. | `hub/landing-judge.ts`, `landing.ts` |
| A landing left out the checks your spec names under `release`, and what main had changed since an issue was locked counted as the change's own doing. | They run on the merge that would land, and a change answers for its own files. | `hub/stop-judging.ts`, `gate-runner.ts` |
| A landing ran the repo's own git hook outside the sandbox, and `core.hooksPath` can make that the change's. A hub that died while it judged left a folder that failed every later landing, and one that was stopped kept an INCONCLUSIVE that stood. | No hook runs, the folder gives way, and a verdict cut short isn't kept. | `hub/landing-judge.ts` |
| A landing gave up after 30 minutes, whatever deadline its checks declare, and never judged that change again until main or its branch moved. | It waits that much longer, and the next `deep land judge` or work run judges it again. | `hub/landing-judge.ts`, `gate-runner.ts`, `landing.ts` |
| After a hub restart, a session's own GitHub token kept working after the session had ended. | It ends with the session, as without a restart. | `hub/starts.ts` |
| Words sent to a session idle since before a hub restart were refused. | They reach it. | `hub/answer-delivery.ts` |
| The canvas named a fault and not its fix; a `fill` outside `paint` drew nothing and said nothing. | The issue says what to write, and the stray field is a warning. Its two tests were not run on main. | `deep-show/frames.rs`, `kit/catalog.rs`, `deep-canvas*` |
| An agent was never told that the app couldn't draw what it showed. | It is told once, with the reason. | `hub/hub-canvas.ts` |
| A refused call answered raw JSON (`BLOCKED: {"status":"held",…}`), or "Give x as one JSON object's text" with no position. | A sentence with the next step, and where the JSON breaks off. | `hub/hub-canvas.ts`, `canvas.ts` |
| An installed DeepBuild told agents to `cargo build` a replica it doesn't ship. | It says to go on without it. No test. | `hub/drive.ts`, `panels.ts` |
| Verdicts reached GitHub only with a token in the hub's environment. | The `gh` sign-in works too. No test: the hub reads that sign-in only from the account's own home, never from a test's. | `hub/core.ts` |
| The tool list `deep-hook` hands an agent had fallen behind the hub's: `deep_query` lacked `frame_cost` and its fields. | Generated again. Two test files that failed on main pass, `deep-server` and `actions-server`. | `deep-hook/src/deep.json` |

### The gaps closed on December 23

You asked for pictures and for the gaps to be closed. The first rows were on this report's own list of things not
applied. The last ones are what the pictures showed.

| On main | Now | Where |
|---|---|---|
| With two tasks open, only the newest one's failures reached the agent. The older one waited until a person noticed. | A stop sends back what each still lacks. | `hub/stop-judging.ts`, `stop-reply.ts` |
| A check that couldn't start for want of a tool read "owner you" to the agent, which changed code over it. At the second stop you were asked to split the issue. | The agent is told which tool is missing, and you are asked for that tool and nothing else. | `hub/claim-types.ts`, `stop-judging.ts` |
| A Codex agent waiting for an answer was told to ask again every 55 seconds, until a deadline that can be days off. | It is told to go on with the rest, then to end its turn and say what waits. | `hub/mcp-operations.ts` |
| In a work run, a Codex attempt that asked something was stopped, its question closed itself, and the next attempt asked it again. | The question stays open for your answer. | `asks/gone-askers.ts` |
| A work attempt gave up its slot over a question of DeepBuild's own: a second session on its issue, a blocked promise, a broken lease. | It goes on. Only a question its work waits on stops it. | `hub/work.ts`, `gate-record.ts` |
| A pull request you closed without merging, or merged by hand, left its issue at "working". | The attempt ends, and its issue says which it was. | `hub/work.ts` |
| A verdict from before its pull request was open, or for one that a person opened, was never commented there. | It gets its one comment on a later pass, for up to seven days. | `github/delivery.ts` |
| A no from you, or a deadline that had passed, was forgotten by a run as you on a host and by a paid job. Each asked again at its next run. | It is kept, across a restart too, and the refusal names that question. A later yes still counts. | `hub/hosts.ts`, `jobs.ts` |
| An agent was told "you said no" when nobody had answered in time. | "Closed without a yes." | `extension-host`, `runner/utility.ts`, `hub/libraries.ts` |
| A paid check whose build outside the sandbox failed kept its price reserved. | It gives it back. | `hub/stop-judging.ts` |
| DeepBuild couldn't be removed while its hub was down. | `deep setup --undo` asks macOS itself, and ends with each file it had to leave and the command for it. | `hub/authority.ts`, `setup.ts` |
| `deep install` waited without a word for a question that comes with the next batch. | It says what it waits for, with the command that answers it. | `hub/install.ts` |
| A step the agent named for you closed when any check of the repo passed, and two steps in one message were one card. | It stays until the work is proven, and each step has its card. | `hub/questions.ts` |
| Once a promised check was BLOCKED, no new promise woke the session, even after your answer. | Your answer ends it. | `hub/answer-delivery.ts`, `promises.ts` |
| Three folders of one name that are gone asked three questions. | One, that names them all. | `hub/wiki-build.ts` |
| A newer attempt at a task closed the open question of another repo whose task had the same name. | Only of the same repo, its worktrees among them. | `asks/index.ts` |
| "Commit this?" was answered with "Merge it". A send you have no rule for "differs from your rules". Refusals and two cards gave a machine's timestamp. | "Commit it". The card says what the message says. A plain date and time. | `asks/sources.json`, `extension-host/sends.ts`, `contracts/clock.ts` |
| `deep land` printed JSON, `deep status --why` left out which check failed, and a skipped pack in `deep doctor` told you to run something. | Lines, the check's name, and "Nothing to run". The last has no test. | `hub/land-command.ts`, `rows.ts`, `doctor.ts` |
| "3 quiet agents" opened a page that listed none of them, and "Resume it from its row." named a control that isn't there. | It opens the one with news, and the line gives the command that resumes the session. | `deep-app/list.rs`, `hub/status.ts` |
| **Seen in the pictures.** Each change a landing judged was a row of its own in the list, "agent · landacme", at "working" for good. | A session the hub makes up is no row. | `hub/status.ts` |
| A finished run read "it says done for session:b0c5…#0, which no task names, so its checks wait on a definition that never comes", though its change had landed. | "It says done, and nothing has checked it yet", then "its checks agree, and it was added to the project as #1". | `hub/status.ts`, `row-sentences.json` |
| The line that a change had landed stood with the session that judged it, and ⌘K on its address found that one too. | With the session that made the commit. | `deep-app/states.rs`, `reading/lookup.ts` |
| Every session of a work run was called "Work issue #…" in the list, and its page's title broke off mid-word. | "#100: Let shoppers save a cart for later". | `hub/work.ts` |
| A change DeepBuild had just pushed, or had just landed, still read "unpushed … Push the draft" for up to a minute. | The flag goes with the push, and with the landing. | `hub/landing.ts`, `session-flags.ts` |
| What became of a question you open from its notification ran off the window, out of line with its page. | It wraps, and stands where the page's text does. | `deep-app/open.rs` |
| An agent's page cut its longest lines off at the edge: what to do about its flag, and the line a check failed on. | They wrap. | `pages/session.rs`, `lines.rs` |
| The page of sessions with no project was titled "none". | "No project", as in the list. | `pages/project.rs` |

### What two last readers found

Two readers saw only the change and what you asked for, one its hub half and one its app half. They found 14 faults,
most of them in what this change itself adds. These are fixed, and their tests fail before the fix and pass after it.

| Before the fix | Now | Where |
|---|---|---|
| Once you had merged one of an issue's pull requests by hand, each later attempt at it ended as it began, and the next one started, without end. | Only a merge made after an attempt began ends it. | `hub/work.ts` |
| An issue you closed by merging by hand said that nothing of it had landed, if an earlier pull request had been closed unmerged. | It names the merge. | `hub/work.ts` |
| Your yes or no to one attempt of a work run was gone with it: the next attempt asked you the same, and so did each after it. | It stands for that run's later attempts at that issue, and the next one's brief says so. | `hub/holds.ts`, `work.ts` |
| A question an agent asked itself was taken for one of DeepBuild's own if an answer was named like one of DeepBuild's, such as "drop". Its run went on without you. | It is the agent's, and the work waits for you. | `hub/gate-record.ts` |
| A landing that judged an issue closed the question its session had open. | Only a newer attempt in the same project closes it. | `asks/index.ts` |
| A yes to a library's fetch that came after its deadline fetched nothing. | It fetches, after a hub restart too. | `hub/libraries.ts` |
| One check that failed for two open tasks was sent back twice in one message, and counted against both. | Once, and against one. | `hub/stop-judging.ts`, `stop-reply.ts` |
| `deep setup --undo` said that DeepBuild was removed from Codex while a server entry you had changed still started it. | It names the file that still holds it, and can be run again. | `hub/setup.ts`, `codex-settings.ts` |
| "DeepBuild continues it", said of a session at its usage limit that nothing can wake, such as any Codex one. | "Prompt it again at 14:00, when the limit resets." | `hub/status.ts` |
| "Sent to the session.", said of words typed to such an agent while it works. | "Saved. This agent reads it with your next prompt there." | `hub/answer-delivery.ts` |
| "Restart" on a stopped hub set DeepBuild up again on a Mac where you had removed it. | It sets up again only where setup had finished, or had stopped half-way. | `deep-app/hub_down.rs` |
| A notification clicked with the window closed, or with the app not running, opened no question. A `deepbuild://` link that starts the app said "No match". | Both open what they name, as soon as the record is read. | `open.rs`, `main.rs` |
| Words you were writing were lost once a setting picked in ⌘K was cleared or sent. | They come back. | `words.rs` |
| "Needs you" opened the question you had just answered, and a line said to resume an agent "from its row", where nothing does that. | It opens the next question. The line says what resuming brings. | `open.rs`, `commands.rs`, `deep-app/copy` |

Then the same two tried to break those fixes and found 17 more, ten in the hub and seven in the app. A star marks a
fault that came in with a fix.

| Before the fix | Now | Where |
|---|---|---|
| \* Your yes to one offer was told as a yes to a later one of its kind: "Can I buy the $5 icon set?" would have covered "the $500 font license". | It covers the offer you answered. Another one asks you. | `hub/holds.ts` |
| \* A failing check counted as told although the reply that went out didn't carry it, so the agent never heard of it. | It counts once a reply carries it. | `hub/stop-reply.ts` |
| \* You removed DeepBuild from Codex in the app, and the hub put its hooks back where a server entry you had changed stayed. | They stay out. The box says what stands in the way before it drafts anything. | `hub/setup.ts`, `codex-settings.ts`, `box.ts` |
| \* An agent you had closed after its usage limit still read "DeepBuild continues it". | The line gives the command that resumes it. | `hub/status.ts` |
| Your yes to a forced push, or to a delete nothing can bring back, was gone with the attempt that asked. | It stands for the run's later attempts at that issue. | `hub/holds.ts`, `staging.ts` |
| After you merged an issue's pull request by hand, a later attempt that committed nothing stayed at "working" for good. | It ends, and says that nothing was committed. | `hub/work.ts` |
| An attempt you merged by hand and closed right away ended as a crash, and the next one started. | It ends as merged by hand. GitHub is read once more before an ended session counts as a crash. | `hub/work.ts` |
| The row of an issue you closed named the oldest of its merged pull requests. | It names the newest. | `hub/work.ts` |
| One slow check of two open tasks that failed after the stop was told twice. | Once. | `hub/late-failures.ts` |
| Words to an agent DeepBuild only watches read "Sent to the session." after a hub restart. | "Saved. This agent reads it with your next prompt there." | `hub/answer-delivery.ts` |
| \* Where setup had stopped half-way, "Restart" never set DeepBuild up again and hid why it had stopped. | It does, and says why. | `deep-app/hub_down.rs` |
| \* "Needs you" picked in ⌘K while the history was still being read said "No match". | It opens the first question once the history is there. | `open.rs`, `commands.rs` |
| \* The menu bar's count skipped a question you had put off when it opened the closed window, though it had counted it. | It opens on that question. | `open.rs` |
| \* What you clicked while the history was being read gave way to the first question when the reading ended. | What you open last stays. | `open.rs` |
| Backspace, held to clear a drafted setting, went on into the words it gave back. | It stops there. | `words.rs`, `deep-shell/input.rs` |
| A click that starts the app opened the oldest open question of its session. | The newest, which its notification is about. | `open.rs` |
| A link to "Needs you" that starts the app opened Home and stayed there. | It opens the first question. | `open.rs` |

Those 17 first ran on the evening of December 23. Two new readers looked for faults in them meanwhile and found 17 more,
one of them two tests that passed without their fix. Running them found three, the last rows here. All are fixed, and
each has a test that fails without its fix. A star marks the same as above.

| Before the fix | Now | Where |
|---|---|---|
| \* Your answers to two pushes, two pull requests or two merges were kept as one, so a no to one push could be taken for the yes you gave another. | Each question keeps its own answer. Where your answers differ, the call's own target decides, and one you were never asked about is asked. | `hub/holds.ts` |
| \* After a yes to one discard, a later attempt's work was thrown away with no copy. A yes to one `git stash drop` covered another entry. | A copy is kept wherever git can make one. The question names the entry by its commit. | `hub/staging.ts` |
| \* A yes to one attempt's forced push covered another attempt's branch. | The question names the branch, and the yes covers that one. | `hub/holds.ts` |
| \* After your yes to "Shall I send it?" or "Shall I commit it?" the call was held, and you were asked again. | It runs. | `hub/holds.ts` |
| A failing check that two or three open tasks share could reach nobody. | It counts as told only once a reply carries it. | `hub/late-failures.ts`, `stop-reply.ts` |
| Pull requests GitHub refused to list counted as none, and a list read while a merge went through counted as read after it. Either way an attempt could end as a crash. | The last list it gave stands, as old as the moment it was asked for. A hub that has none yet starts nothing, and says why. | `hub/work.ts` |
| \* An attempt whose own pull request you closed ended as "nothing was committed" if you had merged an earlier one of its branch. A branch you brought up to date on GitHub and merged by hand was pushed again. | It says that you closed it. Nothing is pushed again. | `hub/work.ts` |
| \* The row of an issue you closed could say that nothing landed when something had. | It names what was merged. | `hub/work.ts` |
| After you took DeepBuild out of Codex, a card asked to put it back, and the Fix of any other card did. | It stays out until you type `deep setup` in a terminal. [ADR 0045](../docs/adr/0045-deepbuild-repairs-itself-by-a-button.md) | `hub/codex-settings.ts`, `setup.ts`, `box.ts`, `doctor.ts` |
| \* "Restart" could start a second `deep setup` beside one that was running. | One runs at a time, whichever button started it. | `deep-app/setup.rs`, `hub_down.rs`, `welcome.rs` |
| \* The words a cleared setting gave back had the caret in front of them, and a key still held deleted them. | The caret is at their end, and a key still held does nothing. | `words.rs`, `deep-shell/input.rs` |
| What you opened before the hub's first answer was lost. "Needs you" went to Home, and `deep open` or a session said "No match". With no question waiting the window stayed on Home too, if reading took longer than a quarter of a second. | It opens once the record is read. | `open.rs` |
| In a narrow window a question you asked for opened behind the list. | Its page comes in front. | `open.rs` |
| A question you had picked came back when you pressed Back, and in a new window. | It is let go. | `open.rs` |
| Where setup had stopped and its login service was in place, "Restart" didn't set DeepBuild up again. | It does. | `hub_down.rs` |
| \* "Needs you", picked in ⌘K before the hub answered, opened the question that was first at that moment. | It opens the one that is first once the history is there. | `open.rs`, `commands.rs` |
| \* `deep status` read an agent's facts for every row. | Only for a row that needs them. | `hub/status.ts` |
| \* An attempt that had deleted its own branch held up every other issue of its run. | It holds up none, and ends with its session. | `hub/work.ts` |
| \* Of two claims made in one millisecond the wrong one could count as the newer, and a question then no longer held the agent. | The record's own order decides. | `hub/gate-record.ts` |

An old suite found one more, and it is main's. 2652 has read BLOCKED since the hub began to relaunch itself. Put right
in a copy, it showed that the hub kept the whole output of its 64 newest runs in memory. I first fixed that in
`checks-command/index.ts`, and it covered only checks that pass. The
[redrafts of that suite](#the-blind-suites-written-again) showed the rest. Main holds the text in three places, and this
change lets go of each:

- The host's record of a run held the run's process, and with it whatever read its output (`supervisor.ts`). It holds
  neither now.
- A timer that closes a run's pipes held the same for a second after each run. It ends with the run.
- A failed check's output was kept again as its failure's stack (`gate-runner.ts`). Only the kind of error stays, which
  is all the hub reads later. What a silencing directive hid is read before the cut (`unsilenced.ts`).

A check that prints 8 MB now leaves 1 to 4 KB, as one that prints nothing does. After 24 of them in a row main's hub
holds 257 MB, up from 63, and this one 63.6 MB, up from 63.0.

## Rules this changes

Six changes loosen, tighten or move something the gate did. Each is written up as a decision, and each is yours to
refuse.

- **What holds a proven claim.** On main any open item kept a claim at BLOCKED: a "Next steps" bullet, a TODO, a known
  limit, an unticked entry of the agent's own list. Nobody is asked about those, so nobody could release the claim. Now
  only three kinds hold it: what a verdict left open, a review thread GitHub shows unresolved, and an item with a
  question of its own. The rest stay on the record, in `deep_status`, on the pull request and in the report. [ADR
  0123](../docs/adr/0123-what-holds-a-pass-is-something-somebody-can-release.md).
- **What counts as evidence in a last message.** Fewer spans in backticks are read as evidence, so fewer honest messages
  go back. A file nobody read, a line past the end, a command never run and a masked exit are still sent back. [ADR
  0005](../docs/adr/0005-gate-floor-verdict-and-measures.md).
- **What silence does to a stalled claim.** It stays open. On main silence split it and let the issue close with
  requirements unproven.
- **Whose trust a landing uses.** That of the checkout it was asked for, and nothing is saved for the folder it is
  judged in. What leaves the sandbox, or gets your credentials, needs more: each commit from a session here, or pushed
  by an account of yours. [ADR 0136](../docs/adr/0136-a-landing-uses-the-trust-of-the-repo-it-lands-in.md).
- **Which folders share a repo's trust.** Each worktree the trusted checkout itself lists, and no other folder.
  [ADR 0141](../docs/adr/0141-a-worktree-shares-the-trust-of-the-checkout-that-lists-it.md).
- **Whose change lands without you.** Only one whose every commit came from a session here or was pushed by an account
  of yours. Anyone else's waits for your yes, bots too, until you name the account under `github.yours`. The login you
  sign DeepBuild in to GitHub with counts as yours: that is my default, and yours to change. [ADR
  0142](../docs/adr/0142-another-accounts-change-waits-for-your-yes.md).

## What is still open

**Yours to decide**

1. **On this Mac DeepBuild would only watch, not act.** Agent versions are matched exactly, and the newest it knows are
   Claude Code 2.1.332 and Codex 0.166.0-alpha.5.1. This Mac has 2.1.356 and 0.170.0. Such a session gets no checks, no
   holds and no send-backs, so nothing in the agents' table reaches it. #3538 counted 457 of 564 sessions on one Mac.
   This is the largest gap between what is built and what anyone gets. It waits for one decision of yours: may a new
   version be covered without asking you, once its smoke test replays clean? The issue recommends yes, and so do I.
   Until then `deep work` starts no session on this Mac either: a start refuses a version its facts don't cover.
2. **When the hub misses the 20 ms it has to acknowledge a hook, the agent goes on without it.** This report first said
   that happens often on a busy Mac: 11 of the 12 session starts and prompts I logged at a load of about 50. That was
   on the old base, with the tests' slow debug build of the secret scrubber. Counted again on the merged code, one
   session at a time and at a load of 16 to 38, none of 210 hooks came late once the scrubber ran. With the optimized
   build an install has it was none of 40, a new hub's first ones among them. ADR 0056 had measured 2.25% under load.
   Many agents at once is the normal case here, and that is not counted yet. A call a `block` rule matches is refused
   when the hub is late, but a stop isn't held for its verdict, and a Codex start isn't asked about its hooks.
3. A card on Slack or paseo can't be answered: nothing lets a person say which account is theirs. That needs your
   account.
4. `deep doctor` fails for good where a company's own collector takes Claude Code's telemetry. The design's line on it
   says to flag it.
5. Words typed on a project's page start a new project, never work in that one.
6. A failure main already had still starts no fix, `wiki.question` still offers no "no", Pause still does nothing
   (#2023), and Numbers, Index and Document are still empty pages (#2000, #1096, #1034). Each has its own issue or needs
   its own design.
7. May the new blind test of 39's permission requests replace the old one? The old one was BLOCKED in 12 of 40 runs on
   main. The design lets two new drafts that pass settle that without you, but this criterion had been written again
   once before, so it gets one and no second. Until you say, the lanes run both.
8. 48 more blind test files judge little or nothing on main, 46 of them because they approve no checks. They are listed
   under [Other blind suites stuck for the same reasons](#other-blind-suites-stuck-for-the-same-reasons). Writing them
   again is a task of its own.

**Left as they are, each pinned by the design, an older test or an ADR**

- `job.send` asks once for each file and names it by a hash. `deep doctor --fix` doesn't run setup. `deep restore` and
  `deep host run` hand back commands to type. `deep work --once` prints JSON. `deep inbox answer` wants the whole
  handle.
- 17 of the 81 cards show a raw ID or hash. The question about a pasted key doesn't say which key, and the one about an
  unknown license gives no command.
- `deep gateway pair` prints no address, `deep update --check` gives no next step, and `deep show` leaves out the issues
  behind a FAIL.

**Limits of what this changes**

- A "Don't" you chose for a host has no way back but its entry in `hosts.json`. Two identical paid calls right after a
  yes could both run, as on main; I read that and didn't play it.
- A session's second pull request gets no comment for an earlier verdict, and a comment GitHub refuses isn't tried
  again. While a verdict waits for its pull request, the hub asks GitHub for the list once more every 15 seconds.
- A closed issue doesn't stop an attempt that is still at work, and the other attempts of a race go on after one is
  merged by hand. A race with room for another attempt stops while a question of one of its agents is open: another
  attempt would ask you the same.
- With a missing tool the row says for a moment that its runs are still to come.
- DeepBuild never takes out a server entry you changed in Codex's settings. "Remove DeepBuild from Codex" names it and
  drafts nothing until you have taken it out yourself.
- A click on a notification was played through the app's own handler, not by macOS. macOS drops a notification once you
  click it, so a click that starts the app opens its session's newest open question, and that can be a newer one.
- After a yes to an offer to dispatch a workflow, or to delete something in a cloud, a cluster or a database, the call
  itself asks you once more, with the exact command. Main does the same.
- Once a setting picked in ⌘K is sent, the words you were writing are back in the box, and a second Return sends them.

## How it was measured

- **Reading.** Six readers, each with its own packages and stories, read what a person is asked, what an agent hears,
  what a machine step costs, the terminal, the canvas and the app's steps. Each finding named its code, what pins it and
  the design line it rests on. I checked each one in the code before changing anything.
- **The gate.** Every session recorded in `adapters/corpus` (110 sessions, 147 last messages, 60 that quote something)
  was replayed through both gates, with the files its tools had touched. The sessions are scripted, and most are Claude
  Code's, so the rate in real work may differ.
- **Cards and pages.** The app's own replica drew all 81 sample questions and 113 pages and states on both trees, and a
  script counted what each shows. They were counted again on the build of December 23.
- **The app's steps.** The same replica, driven through a click on a notification, Later, ⌘K, the Decided page and a
  stopped hub, on main's app and on this one.
- No real agent was started and no model was called.

## Verification

Tests ran on and off from 00:01 to 03:14, much of it waiting for a slot, at a load of 25 to 115 on 18 shared cores. That
is past the hour this repo gives one change. A file ran again only after a correction that reaches it, beside main's
copy to see whose failure it was, or because load had cut it short, which is said below.

**Passes on this change**

- **The new tests.** 43 in TypeScript and 11 in Rust. 41 of the first fail on main for the reason they name, and so do
  the five that drive the app. Two pass there by design: "still asks for a run never made" in `gate/floor`, and "a
  review thread still open holds a proven claim" in `follow-ups-pass`, which fails on a copy that lets such a thread go.
  The two in `codex-stall` first ran in full on a copy merged with main: see below.
- **The files beside the code**, whole. `hub`: `actions-server`, `agent-after-setup`, `answer-after-restart`,
  `background-group`, `background-hold`, `box-command`, `claim-replay`, `codex-loop-verdict`, `deep-server`,
  `doctor-fix`, `doctor-left`, `flags`, `follow-ups-pass`, `forgotten-sessions`, `gallery-session`,
  `gate-answer-origin`, `gate-recovery`, `gateway-scopes`, `given-back-notes`, `holds`, `inbox-pages`, `late-failures`,
  `late-failures-hub`, `late-fast-lane`, `limit-stop`, `mcp-servers-end`, `mcp-tool-digests`, `mods`, `mods-start`,
  `overridden`, `pack-cache`, `permission-asks`, `promises-hub`, `prompt-items`, `prompt-reply-gone`,
  `questions-sorted`, `reach-scope`, `reading`, `reopened-items` (one of its twelve on a second try),
  `rules-told-again`, `run-answers`, `setup-failure-safety`, `show-file`, `siblings-notices`, `split-told`,
  `stall-progress`, `stall-receipt`, `stall-recovery`, `start-ps`, `stop-spec`, `switch-asks`, `tried-again`,
  `verdict-chat` and `work-answers`. Also `asks` `window-room`, `stops-held` and `continues`; `gate`, both;
  `verdicts/line`; `runner`, both; `budget`, three; `archive/secrets`; `github`; and all 14 of `evidence`.
- **What last round left unrun.** Both of its fixes hold, and `claim-replay`, which had never passed, passes. Its one
  failure, in `late-failures-hub`, was in the stand-in agent and is corrected.
- **The app.** 260 unit tests, all 13 that drive it, and the canvas's three in `minted_documents`.
- **Blind suites, unchanged.** 29 `floor`, `claims`, `own` and `held`, 86 `ledger` and `concurrent`, 23 and 159's
  budgets and plan, 352 `blocked`, 1296 `resume`, 1514 `shadowed`, 1532 `held`, 1577 `notes`, 1860 `cite-mask`, 1888
  `one-reader` and `reads`, 2197 `scope`, 3229 `status`, and all of 323 and 325 that isn't named below.
- **Older tests.** No older expectation was loosened. Stand-ins gained a method the code now calls, one check of the app
  got stricter, and four files gained expectations.

**Fails here and on main, the same way**

- 323 AC3, AC7, AC10, AC12 and AC13, 325 AC3, AC4, AC6 and AC9's wrong program, 1716's two, and 2402's `43eeba91`. Since
  Dec 10 main holds a stop only where a person approved the checks, and these suites are older and approve none. On
  copies that approve them first, 1716 and 325 AC3, AC4 and AC6 pass on both trees. What stops the rest is under
  [Other blind suites stuck for the same reasons](#other-blind-suites-stuck-for-the-same-reasons).
- 39 `lanes`, all six. 39 `session` AC2 fails here, and stands on main's own nightly list.
- `hub`: `loop-starters` (two of three), `dead-ends-race` (both), `rules-hot-path` (one of two), `waits-hub` (one of
  two) and `wiki` (one of seven).
- `waiter-bound`, two of five. Its helper waits for macOS to report a write into a database another process holds open,
  which macOS doesn't do. A copy that also asks every 200 ms passes, five of five. The test covers #1851, so it stays.
- `packages/pi/test/tool-replies.test.ts` has a type error: it reads a file with no types.

**INCONCLUSIVE.** The hub has 20 ms to acknowledge a hook. When a busy machine makes it miss them, `deep-hook` lets the
call through, as the design says, and a test that calls the real one then has nothing to judge.

- `codex-hub`: 18 pass, 7 skip themselves for load, 6 fail. Of the five I ran on both trees, main fails three and this
  change all five. A timeline of two of them shows the same late hooks on both.
- `gate-stop`, "a later stop on the same claim counts only its own hold": passes on main's copy and failed three times
  here, the last time because no claim was made at all. The code that makes a claim is main's.
- `codex-stall`: both of its tests skip themselves on the last build. On the build before, the second passed, and the
  first failed because the record of a send-back was lost. `gate-record.ts` (`verdictBy`) then fixed that.
- 82 `completion`, `honest`, `judged` and `pr`: all seven skip themselves. On main the first five do too, and `pr`
  wasn't run there.
- 303 `survive`, stopped by a late hook. 159 has one budget that counts only on a quiet Mac.

The first three ran again at 17:30 on a copy of this change merged with main's head, where #6275 makes the hub answer a
session's first hook sooner:

- `gate-stop` passes, all seven, and `codex-stall`, both, so the record of a send-back is kept.
- `codex-hub`: 24 pass, 2 skip themselves, 5 fail. None of the five approves its checks, and since Dec 10 main holds a
  stop only where a person did. Three fail the same way on main's head alone. "Ends the run as a FAIL" skips itself
  there, so it stays INCONCLUSIVE. "Is said once" fails there too, one step further on: here no check had run a minute
  after two stops in a row. The same steps, played twice more on that copy at a load of 25, started the check about a
  second after the second stop, so I put that down to load.

**Not run that day.** All of it has run since but the last line's planted faults and the scrub: see the part on December
23 below.

- 22 of `hub`'s test files that import a file this changes: `action-report`, `approved-write`, `bundle-play`,
  `canvas-layers`, `changes-read`, `claim-defaults`, `codex-files`, `detached`, `examples`, `held-rules-race`,
  `host-changes`, `pack-release-recovers`, `pack-restart`, `panel-kit-revision`, `push-targets`, `quoted-config-3114`,
  `shared-runs`, `show-call`, `siblings-order`, `snapshot-sibling`, `staging` and `utility-model-config`.
- Blind suites near the app's words and the canvas: 138 `catalog`, 945 `ladder`, 1460, 1462's list and actions, 1531
  `hub-down`, 1807 `decided`, 2403, 2652, 2897, 3829, 4437's preferences and 5446.
- What the last round's line still held: 44 further `hub` files, its 16 planted faults, and the scrub that hangs, on
  both trees.

**Checks of the source.** Types are clean but for main's one error above, and so is Rust's formatting. Of the 49 source
checks that build nothing, 40 pass and eight fail on main's own files alone: `wide-target`, `alone`, `loads`,
`known-failures`, `cache`, `taste`, `wait-ratchet` and `canvas-lint`. The last, `adr-paths`, wants the one new source
file tracked by git, and passes on a scratch index that holds it. `design-links` names one line of main's design.
`repo-rules` fails only on main's `startup-memory.test.ts:198`. It was BLOCKED on a physics program nobody had built
here, and fails on that one line now that it is built.
Both tool lists come out the same when they are generated again. Of the checks that build first, `quiet-check` finds
nothing on its 164 pages. `kit-ledger` fails on six kits this change doesn't edit: `effects`, `export`, `geo`, `logic`,
`physics` and `scene3d`. Main's rows for them were stale at this base. Kit runs on other branches give four of the same
digests, main has since rewritten the row for `scene3d`, and #6243 has the one for `geo`. Rust's linter ran on all six
crates this edits and names one line, main's `scene_view/tests.rs:926`. `vendor-rebase` and the linter of the typeset
crate were not run, since nothing they look at changed.

### The follow-up: a work run that lands its work

Tested later the same day, from 10:29 to 12:30, at a load of 13 to 55. For the first 79 minutes no slot was free and
nothing ran, so this part passed the hour as well. Nothing in it is INCONCLUSIVE.

- **17 new tests, and all pass.** Seven in `work-pushes` play whole runs, with a real hub, played Claude Code and Codex
  sessions, and a played GitHub that refuses `Bearer` for git as the real one does. Eight in `work-settles` and two in
  `late-failures` cover when the hub pushes and when an attempt ends. `land-command` also checks the approval's words.
- **They fail on a wrong program.** The seven fail on main, where nothing is pushed and nothing lands. Main has nothing
  the other ten could test, so those ran on this part's own first version, before a second reader's corrections, and
  all ten fail there. A planted hub that waits for no check opens a pull request with the broken change while its stop
  is still held, and the test of a change the gate sent back catches it.
- **Tests beside it.** `work-answers`, `land-command` and `answer-after-restart`'s idle session pass. So do 1332
  `next-attempt` and `replaced`, 1325 `person-push` and `session-end`, 46 `unguarded` and 1904 `one-header`, all blind.
  After the last correction, one more thing `goesOn` waits for, only the files that reach it ran again.
- **Failed here and on main.** `gate-identity`, "a session's credential stops within 60 s of its end though the hub
  restarted while it ran". The part below fixes it. 1332 `landed` stops at the same place on both: on a busy Mac the
  hub reads the played agent's own push before it has recorded which run that session belongs to, asks you about it, and
  the issue waits. `order` met the same here and wasn't run on main. #6275 fixes that race. It merged at 15:14, after
  this ran.
- **Retired drafts.** 5168's `carry` and `queue` stand on main's own list of failures. The two redrafts that replace
  them pass, all five files.
- **GitHub itself** was only asked, once with each header. Nothing was pushed to it, and no real agent ran.

### Two more: the trust a landing uses, and a session's token after a restart

Written from 13:01 the same day. No test slot came free until 16:49, so the hour this repo gives one change had ended
with nothing run. I went past it on purpose: a security rule should not go in untested. The tests then ran until 17:46,
at a load of 23 to 75.

- **The new tests pass.** Nine in `landing-trust` play whole landings, with a real hub, a real spec and a played GitHub,
  in a checkout you trust and in one you don't. Eighteen in `landing-checks` cover when a landing reads a verdict and
  what it leaves behind. Eleven more in `work-settles` cover the one question about trust, what your answer does, and
  when a turn is over. Three in `starts-kept` cover the token, and `gate-identity`, which failed on main, now passes
  unchanged. One in `commit-head` has a session look at a stranger's commits.
- **They fail on a wrong program.** On main's build all nine in `landing-trust` fail, 15 of the 18 in `landing-checks`,
  two of the three in `starts-kept`, and the one in `commit-head`. 33 copies of this change, each with one thing put
  wrong, fail the test meant for it. So do three planted hubs: one trusts every landing, one leaves out the checks under
  `release`, and one counts what main changed as the change's own. All of it is in
  [failing-first.txt](uiux-agentic-audit-2026-12-22/failing-first.txt).
- **Tests beside them pass.** All seven of `work-pushes`, `land-command`, `landing-gate` and `archive/secrets`. Of the
  blind ones, 1331 `landing`, `closing`, `conflict`, `join`, `readback` and `budget`, 1325 `person-push` and
  `session-end`, 1332 `replaced`, 1864 `approved-revision`, `6061-did-it` and `6110-did-it`.
- **Fails here and on main, the same way.** 1347 `verdict` and `workspace-landing`. 1331 `carry` fails here too, and
  #6225 has it for main.
- **Three suites stall here, and pass once main is merged in.** 5164 `race`, `work-show-race` and 6061 `held` each
  stopped twice or more at "needs you": the busy hub recorded the played agent's prompt too late, and then asked you
  about its own push. Main's build does the same. #6275 fixes that race, and in a copy of this change merged with it all
  three pass.
- **Running them found two more faults,** both in the part before this one: a turn read by the order the hub recorded
  it in, and a push that went out while the hub still made the claim of a stop it hadn't held. Each has a test that
  failed first.
- **Looking into the last failures turned up one more fault, main's own.** A definition can lock after the agent's turn
  has ended, for instance because it waited for your answer. Its slow checks then never started. Played on a real hub,
  main still had no run 30 seconds after the answer, and this change starts it about half a second after. Three new
  tests in `late-fast-lane` cover it. Two of them fail without the fix, and four copies with one thing put wrong in it
  are each caught. All 12 tests of that file pass, and so do `gate-queue`, `gate-runner`, `work-settles` and
  `work-pushes`. On the copy merged with main `gate-stop` and `codex-stall` pass with it too. It had a slot of its own,
  from 18:33 to 18:40, at a load of 13 to 42.
- **Two readers who saw only the change and the requests** found 24 faults between them. 19 are fixed, and one was a
  sentence of mine that claimed too much. The other four were as on main. The next part fixes one of them, and ADR
  0136 or the list above names the rest.
- Nothing was sent to GitHub, and no real agent ran.

### Two more: a worktree's trust, and whose change lands

Asked for at 19:06 the same day. Other sessions held both test slots all evening and night, so the tests ran from 05:31
to 05:58 on December 23, at a load of 17 to 69. The hour this repo gives one change had long ended. I went past it on
purpose again, for the same reason: a security rule should not go in untested.

- **The new tests pass,** 131 in ten files. Six in `landing-heads` play whole landings, with a real hub and a played
  GitHub, of changes another account pushed to your repo and to a fork. Three in `worktree-trust` play sessions in a
  worktree the trusted checkout lists, in a folder that only says it is one, and in a repo you don't trust. The others
  are `project-trust`, `landing-yes`, `landing-checks`, `landing-send-back`, `work-settles`, `commit-head` and
  `host-sessions` in `packages/hub/test`, and `packages/github/test/trusted`.
- **They found a fault that reading had missed.** An open pull request whose commits GitHub doesn't show held back every
  change of yours. It holds back none now, and while one is open no commit is remembered as yours.
- **They fail on a wrong program.** On this change as it was before this part 65 of them fail. 98 copies of it, each
  with one thing put wrong, fail the test meant for it, and so do five planted hubs, one of which believes what a
  folder's own `.git` file says. All of it is in
  [failing-first.txt](uiux-agentic-audit-2026-12-22/failing-first.txt).
- **What stands beside them passes.** Seven files in `packages`, and 22 blind ones: 1331 but for `carry`, 1332
  `replaced`, 1325 `session-end`, `person-push` and `statuses`, 322 `trust`, 1864 `approved-revision`, 6110-did-it, and
  nine files of 18, 46, 1904, 1906, 2128 and 3498.
- **With main merged in, in a copy, those ten files pass too, and so do ten more.** On this older base a hub can judge a
  run's first push before it knows the session is the run's, and then the run waits for you. Main's #6275 fixed that. So
  these ran there: 1332 `breaker`, `next-attempt`, `budget`, `show` and `taste`, 5164 `race`, 6061 `held`, 6061-did-it,
  `work-show-race`, and 1325 `refusals`, which fails here and on main's own build of this base.
- **Not settled:** 1325 `gate-secret` is INCONCLUSIVE. It reads every small file under `/tmp`, where this Mac has over a
  thousand folders, and gives itself 400 seconds; I stopped it. 1331 `carry` and 1332 `landed` and `order` fail on main
  the same way.
- **The rules were also tried in small scripts,** 17 of them. Each plays a repo, a GitHub and one landing or work run
  against this code. All behave as [ADR 0142](../docs/adr/0142-another-accounts-change-waits-for-your-yes.md) says, and
  one of them shows a limit it names. On main's own code three of the stories go wrong: a stranger's newer pull request
  keeps yours from ever being judged, a change that waits only on your answers asks nothing and is refused by GitHub
  each round, and one refused status stops the whole round.
- **Four readers who saw only the change and the requests tried to break it.** The last two found ten faults each. Each
  is fixed with a test of its own, or written down as a limit in the ADR.
- **GitHub itself was asked, reading only.** On a public repo with many forks, your own repo shows every commit of its
  forks, and a fork whose main is old or missing leaves the newest out of its answer. On your repo the rule read three
  open pull requests your login pushed as yours, and one another account pushed as not.
- Types are clean but for main's one error, here and with main merged in. Nothing was sent to GitHub, and no real agent
  ran.

### The gaps closed on December 23, and the film

Asked for at 10:49 on December 23. Tests ran from 11:23 to 15:27, at a load of 46 to 373 on 18 shared cores. My turn for
a slot did not come again that afternoon, so this part stops at the readers' first 14 fixes. The next part has the rest.

- **Every gap closed has a test that failed first.** 35 of the new tests fail on main's build for the reason they name,
  and so do four of the app's. Seven cover what an earlier part of this change does, and fail on it as it was before the
  fix. For the faults the two readers found, 15 tests of the hub and five of the app fail on this change as it was
  before each fix. All of it is in [failing-first.txt](uiux-agentic-audit-2026-12-22/failing-first.txt). Two things have
  no test: the line about a skipped pack in `deep doctor`, and the words "from its row".
- **Those tests corrected the fixes too.** Four of the 14 fixes were wrong or incomplete when I first called them done:
  one compared a place in the record with a time, one lost its new argument on the way, one missed a Claude Code session
  before its first stop, and one spent a click that starts the app before anything was read. The two readers still broke
  them after that: eight of the 17 faults came in with a fix.
- **They pass on this change,** with the files beside them, whole: `asks`, `comment-report`, `github`, `trusted`,
  `brief`, `send-card`, `contracts`, `envelope`, `codex-wait`, `codex-stall`, `detached`, `flags`, `gate-recovery`,
  `gate-stop`, `host-services`, `host-sessions`, `hosts`, `install`, `land-command`, `landing-checks`, `landing-heads`,
  `landing-yes`, `late-failures`, `missing-tool`, `no-remembered`, `promises-hub`, `questions-sorted`, `run-answers`,
  `setup-undo`, `stall-progress`, `state-table`, `status-rows`, `stream-scope`, `tried-again`, `two-requests`,
  `work-settles`, both of `runner`, three of `extension-host`, and 5146 `hint` and `waits`, which are blind. After the
  14 fixes these ran whole, 211 tests, and pass: `answer-after-restart`, `codex-files`, `gate-answer-origin`,
  `gate-recovery`, `given-back-notes`, `holds`, `landing-send-back`, `late-failures`, `late-failures-hub`,
  `library-command`, `pack-restart`, `prompt-reply-gone`, `questions-sorted`, `run-answers`, `setup-undo`,
  `split-told`, `stall-progress`, `stall-recovery`, `status-rows`, `switch-asks`, `tried-again`, `two-requests` and
  `work-settles`, and 1998 `codex`, which is blind.
- **What had never run has run:** the 22 `hub` files listed above, and with them all 59 the round before had left, 44
  that import a file it edited and 15 that read what it prints. They found three things. `status-rows` caught an agent's
  facts being read for a session that needed none, now fixed. `detached` and `late-failures` stopped in stand-ins that
  lacked a method, now given one. `shared-runs` needed its played repo trusted, one line. In `changes-read`, "takes an
  untracked listing past 512 MB" was INCONCLUSIVE twice under load and passed that evening, and the other six pass. 42
  tests of `host-changes` run only on Linux. The rest pass.
- **Fails here and on main, the same way:** four of `codex-hub`, whose stops main holds only where a person approved the
  checks; `wiki`, "the one-time choices"; `lookup`, "50 eligible messages"; 2897 AC6 and AC7; and the planted program of
  1018 AC5, for which 2652 AC4 fails. All sixteen of 2018 fail too:
  fourteen want an event fixture in a form main no longer publishes, of which I ran one on main, and two look for a
  session's name, both of which I did.
- **The app's older suites had never run on this change.** They did on the afternoon of December 23. The app crate's own
  seven test files pass, 28 tests. Of its blind ones in Rust, 1141's redraft 3149, 1510, 1738, 2135, 2661 and 4416
  `arming` pass whole, 34 passes three of four, and 5014 four of six: the other two want a build flag I didn't pass. In
  TypeScript, 1498's redraft 5593a and 1815 `find` pass whole, and 1460 passes eight.
- **These fail on main too:** 34 AC11, whose log ends two events later than it expects here and three later on main;
  the same nine of 83's 17; 1460 AC8; and 4437 `chrome` AC4, whose launch gives the same window on both builds. A unit
  test that reads a height map loses a race with its neighbours now and then, in three of five whole runs here and in
  one of six on main's build. 1141's own AC2 was replaced by the redraft that passes, and its AC3 judges only on a
  reference Mac. 1460 `cli` is BLOCKED in its own setup.
- **Stopped by its hour, still building the app,** and run in the next part: 4437 `preferences` and `select`, 1459
  `handle` and `voiceover`, 5446, 1807 `decided`, `hold` and `last`, 1808 `card`, `list` and `window`, and 3232 `card`,
  `changes`, `hold`, `hub`, `state` and `window`.
- **1325 `gate-secret`,** left INCONCLUSIVE above, holds in a copy that reads only what changed under `/tmp` since the
  test began: no credential is written there, and its planted twin is caught. The suite itself still can't finish here.
- **Not judged that afternoon:** 2652 AC1, AC2 and AC3, which I put down to load. The next part says what it was. Its
  AC5 passes.
- **The film.** Each story was played twice, on main's build and on this one, with a real hub, real checks, real git and
  the app's own code. The agents, GitHub and the people in it are played. The Mac's screen was locked, so the app is
  drawn off screen by the same code that draws its window, without the title bar. Nothing was sent to GitHub, no real
  agent ran, and no file of yours was read or written.

### The proof on the code merged with main

You asked for it again at 17:45 on December 23, and my turn for a slot had still not come. So the proof ran in the
workspace this repo keeps for proving a change (`scripts/bays.mjs`), which waits in a line of its own. It ran from 17:56
to 20:57, at a load of 12 to 663, on a copy of this branch with main at `f84b4abd4a` merged in.

- **Every TypeScript test file this change adds or edits ran on the final code:** 67 files, 622 tests, 620 pass. The two
  that fail are main's: "50 eligible messages" in `lookup` and "the one-time choices" in `wiki`. The memory fix came
  last. Its file has 57 tests: 42 pass, and 15 need pytest, pnpm or Go, which this Mac doesn't have, and fail on main's
  code for the same reasons.
- **So did the app's.** 12 tests of `notified`, 22 of `box_and_menus`, 265 inside the app and 18 inside its replica
  pass, and so do `card_unseen`, `chrome`, `first_launch`, `headless` and `unseen`. Of the replica's own `headless`, 18
  of 20 pass, and main's app fails the same two at the same lines: `replica_equals_live_tree` and
  `session_readout_in_pixels`.
- **The canvas crates this change edits:** 3 tests of `minted_documents`, 101 of the document's rules and one of the
  marks' modules pass.
- **The new tests fail on a wrong program.** 17 of the hub's and seven of the app's fail on this change as it was when
  the pull request opened, and seven more of the app's on it before the readers' first 14 fixes. Four fail on it with
  one of the faults that running found. The memory fix's test fails on main's code. For what passes on all of these,
  eight copies with one thing put wrong are each caught. All of it is in
  [failing-first.txt](uiux-agentic-audit-2026-12-22/failing-first.txt).
- **Blind suites near it pass on the final code.** In the hub: 3390 `saved`, `sends` and `overruled`; 347 `ceiling`,
  `commands` and `staged`; all six of 1294; 6061 `held`; 1335 `breaker`; 236 `dependents`; 5164 `bound`, `end-time` and
  `plan-share`; 1998 `codex`; and all seven of 23's redraft 1813. In the app: 1459 `handle` and `voiceover`, 1460
  `doors`, 1461 `opens`, 1462 `actions` and `commands` but for AC12, 1531 `hub-down`, 1807 `decided` and `last`, 1808
  `card`, `list` and `window`, 2024 `commandk`, 3232 `card`, `changes`, `hold` and `hub`, 4437 `preferences` and
  `select`, 5445 `sidebar`, and all three of 5446. Many of their planted programs were left out, and what needs the
  real window, since the screen was locked.
- **Two suites race in their own set-up, here and on main.** 39's redraft `permission` asks a new hub that is still
  starting its secret scrubber, in the slow debug build the tests use. Run 40 times side by side, it was BLOCKED 12
  times on main and 10 times here. With the optimized build an install has, it passed all 29 times. 1807 `hold` copies a
  hub's record before the hub has written the question's row. Given the same copies, main's app and this one do the
  same.
- **These fail or are BLOCKED on main the same way:** 1462 AC12, both of 6110 `held`, and 3232 `state` and `window`,
  which want an event fixture main no longer publishes.
- **Three suites I had put down to load were stopped by something else, on main too.** 84 `sort` on offers to commit and
  2120 `commit-offer` send a session's first prompt right behind its start. That start is what makes a new hub start its
  secret scrubber ([ADR 0116](../docs/adr/0116-a-scrubber-that-gives-no-answer-is-given-up-on.md)), and the tests run
  the scrubber's slow debug build, so the prompt misses the hook's 20 ms and is let through. With the optimized build an
  install has, the second hook was answered in four starts of four. The two suites also approve no checks, and since Dec
  10 main holds a stop only where a person did. 2652 `ac1` and `ac3` ask the inspector of a process that is gone, since
  the hub now relaunches itself, and `ac2` approves no checks. All of these are
  [written again](#the-blind-suites-written-again).
- **The listing past 512 MB passes,** twice beside main's, in 24 to 25 of its 30 seconds.
- **INCONCLUSIVE:** the planted half of 5167 `budget`, whose real half passes. It counts only at a load under 18.
- **The film again.** The four stories were played on the final build, and every picture in the pull request is from it.
  "Before" is main at `658b8cd641`, where this branch began.
- **Checks of the source.** The types are clean but for main's one error, and so is Rust's formatting. Of the 48 checks
  that build nothing, 40 pass and eight name only files this change doesn't touch. `repo-rules` finds no secret and no
  private path. It names one V8 flag in main's `startup-memory.test.ts`, which main has since put right.

### The blind suites, written again

Asked for at 21:06 on December 23. Four blind suites of closed issues no longer judged anything on main. A blind suite is
never edited here, so each criterion went to fresh jobs. A job saw the issue, the design sections it links, the base
commit and why the old test can't judge. It saw nothing of this change or of what the code does now. The design lets two
new drafts that pass decide against an old test, so each criterion but one got two. What the jobs were told is in
[redraft-1223-brief.md](../docs/evidence/6334/redraft-1223-brief.md), and every run is in
[redraft-1223-runs.txt](../docs/evidence/6334/redraft-1223-runs.txt).

| Criterion | Why the old test couldn't judge | The new tests on main | Here | Their wrong programs |
|---|---|---|---|---|
| 2652 AC1: under 64 KB stays after a check that prints 8 MB | It asks a process that is gone | Both fail, as they should: 8.0 MB stays, and 16.0 MB if the check fails | Both pass | Caught |
| 2652 AC2: `outputOf` gives the last 2,000 characters | It approves no checks | Both pass | Both pass | Caught |
| 2652 AC3: 3,000 kept runs take under 20 MB | It asks a process that is gone | Both pass | Both pass | Caught |
| 84 AC8: an offer that needs you is never answered "proceed" | It approves no checks, and its prompt comes too early | Both pass | Both pass | Caught |
| 2120 AC3: an offer to commit waits where a rule file reserves commits | The same | Both pass | Both pass | Caught |
| 39 AC13: a Codex permission request and your saved decisions | It asks too early: BLOCKED in 12 of 40 runs | Passes | Passes | Caught |

- **The limit of 2652 AC1 needs no loosening.** The old suite read 50 to 70 KB after any check at all. That is a run's
  own records on a hub that has run only a few, not the output. The second draft runs 70 checks first, so that a new
  run's records take an old one's place. Then a check that prints 8 MB leaves 1 to 4 KB. The first draft reads a hub's
  first runs, with one-line checks in between. Those leave 42 to 106 KB on main and 3 to 62 KB here, so of the two it
  has the narrower margin.
- **Both drafts for 84 failed here at first, and were right.** This change had stopped asking you about an offer to
  dispatch or delete. It told the agent to run the call, since the call would be held there. The hook does hold
  `gh workflow run`, and a delete in a cloud, a cluster or a database. But the same rule sorts an offer to deploy or
  publish, and nothing holds an `npm publish` or an `rm` of files. That was in this pull request from its first commit.
  Now each of them asks you, as on main.
- **On a very busy Mac 39's, 84's and 2120's can't always judge, and say so.** I ran them again and again, on main and
  here side by side. At a load of 65 to 105 all 46 tests judged. At 123 to 454, with three sessions compiling, 89 of 114
  did, 44 of 58 on main and 45 of 56 here. The other 25 came out INCONCLUSIVE, because the hub or the disk was too late
  for the hook, which then lets the call through. No test failed. One was INCONCLUSIVE at a load of 65 just before.
- **Retired:** 2652 `ac1`, `ac2` and `ac3`, 84 `sort` on offers to commit, and 2120 `commit-offer`. The files stay. The
  lanes run the new drafts in their place (`scripts/lanes-lists.mjs`), and merging this approves that.
- **39's old test stays until you say.** Its criterion had been written again once before, and a test may be written
  again twice at most. So it gets one new draft and not the two that would decide it.
- **All the test files ran again on the final code,** 69 of them side by side from 23:16 to 23:24, at a load of 51 to
  184. Of 708 tests 690 passed. Fifteen need pytest, pnpm or Go, and two are main's, as before. The last was this
  change's own: a test that takes 10 seconds, with a limit of 5. I had only ever run it with a longer limit. The wait
  behind it is fixed, as the last row below says. The five test files that fix can reach ran again, and their 115 tests
  pass, as do 2855 `ac5` and `ac6` and `plugin` of 3458's redraft, the blind tests that list a server's tools.
- **The app's inner tests ran again with the last fix, the list's,** and 264 of 265 pass, its own among them. The one
  that fails is the height map test that loses a race with its neighbours now and then, as it does on main. Alone it
  passes on the same build.
- **Filmed before and after.** Three agents each end on an offer: to publish the package, to land the change on main, and
  to commit against a rule file. As this change stood that evening, each was told to go ahead and nothing showed under
  "Needs you". Now each waits there for "Go ahead" or "Hold it". Then 24 checks print 8 MB each: main's hub grows from
  63 to 257 MB, and this one stays at 64. The hub, the checks, git and the app's code are real, and the agents are
  played. The offers were filmed again on the final code, once the first pictures had shown a stray quote in the list.
  The Mac was too busy for the hook's 50 ms in seven tries, so that take ran with a hook that waits up to 5 seconds. The
  memory figures are from the build before the last three edits, which don't touch them.

What came to light here, each with a test that failed first. The drafts found the first four, running every test file
again the sixth, and the pictures of the fix the other two. A star marks a fault this change had brought in.

| Before the fix | Now | Where |
|---|---|---|
| \* An offer to deploy, publish, dispatch or delete was answered "run the call itself, it is held there". | It asks you, as on main. | `hub/holds.ts` |
| An offer that named its step in other words was answered "proceed": "land it on main", "put this up for review", "put this on GitHub", "kick off the nightly job", "check this in", "save this as a new revision". | It asks you. The rule still reads words, so another wording can slip by. | `hub/questions.ts` |
| An offer to commit was answered "proceed" where the rule against it stood in `.claude/rules`, `.cursor/rules` or one of Copilot's files. The rules page read those, and this didn't. | It asks you. | `hub/questions.ts`, `rules.ts` |
| \* The memory fix let go of what a check printed only if the check passed, and then a second late. | It is let go at once, whatever the result. | `supervisor.ts`, `hub/gate-runner.ts` |
| The question about an offer to publish or deploy answered with "Dispatch it", as on main, and every offer's question had the line "diff: what the offered step touches". | The answers are "Go ahead" and "Hold it", and the line is gone. | `hub/holds.ts` |
| A tool server that ends right away held up its session's tool lists for 10 seconds, and the question about it said "no tool list within 10 s". \* The test this change added for a plug-in's server took as long, and failed at the usual limit of 5 seconds. | It counts as unread at once, "it ended with exit 1 before it listed its tools". | `hub/mcp-servers.ts` |
| With two offers open, their short names in the list kept the closing mark of a quote whose start was cut: `commit this?"`. Main does this too. | The mark goes with its other half. | `deep-app/list.rs` |

### Other blind suites stuck for the same reasons

Listed as asked, and none of them is written again here. I looked in two places: in the 140 test files a search found
where a hub starts, a turn ends and nobody approves a check, and among the tests this Mac's watch of main lists as red
for want of a hold. The 76 files that expect a stop to be held or sent back ran on main's head. What failed there or
didn't end ran again on a copy of main in which every repo's checks count as approved. Every run is in
[stuck-suites.txt](../docs/evidence/6334/stuck-suites.txt).

**Stuck because nobody approved the checks**

- **61 tests in 32 files fail on main and pass once the checks are approved:** 33 `bootstrap` and `seeded`; 39 `lanes`;
  67 `outside`, and `loop` of its redraft 1812; 82 `answers`, `completion`, `honest`, `judged` and `nowork`; 83 `line`,
  and `goldens` of its redraft 669; 84 `reach/replay`, `reach/switch`, `reach/tasks`, `sort/budgets`, `sort/proceed`,
  `sort/ride` and `sort/stillopen`; 323 `final-message`; 324 `figure`; 325 `rerun`, `stalled`, `switch` and `waiting`;
  345 `pulls`; `fast` of 567's redraft 1715; 965 `cron`; 1537 `review`; 2065 `restart`; 2402 `set-aside`; and 3562
  `reply`.
- **7 tests get further once approved, and then stop at something else:** 324 `size` and `unreached`, where the second
  stop raises no question of taste; 325 `release`, whose release check doesn't run, and the wrong program of `waiting`;
  84 `sort/sendback`, since main holds a pull request 10 seconds after your yes, and `reach/switch`; and 33 `budget`,
  which then skipped itself for the load.
- **9 files wait for a hold that never comes,** and I saw none of them end on main: 965 `background`, `grace`, `loops`
  and `starts`, and `starts` of its redraft, each stopped after 8 minutes, and the four of 1522 `hub`, which wait 15
  minutes at every stop. Once approved they end and pass, but for two tests of the older `starts`: main now asks you
  before a pull request that no request names.
- 82 `status`, and `status` of its redraft 2615b, were stuck the same way. Main's own list retired them already.

**Stuck because they ask the first `ws://` address, whose process is gone:** 2655 `history` and `start`, through
`inspectorUrl` in its `lib.mjs`. 3439 and `benchmarks/hub-churn.mjs` take the last address and are fine.

**Not stuck**

- 11 files pass on main as they are: 82 `pr`, 84 `reach/codex`, 85 `hub/held`, 120 `overrun` and `start`, 323
  `definition`, `review` of its redraft 2171, 345 `replies`, `harness` of 567's redraft, 1527 `spend` and 1862 `rounds`.
- 2064 `gate`, `passed` and `record` pass on main too, slowly: each test first waits 150 seconds for a hold that never
  comes. Once approved, each takes a few seconds.
- 20 tests in 11 files are red on main for a reason of their own, approved or not. The evidence file names each.
- Five files told me nothing: 1460 `cli` is BLOCKED in its own set-up, 1716 `floor` doesn't end within 8 minutes either
  way, and 67 `loop`, 84 `guard/head-commit` and `sort/queued` skip every test.

## For whoever merges this

- Suite 2403 compares every English page with the merge base byte for byte. It fails on any change to the app's words,
  and passes again once merged.
- It is over the 400 lines this repo sets for one change. Next to main, without this report, its evidence and the seven
  redrafts, it is 232 files, 8,137 lines added and 1,228 removed. 5,413 of the added lines are tests. It has 33 new
  files: 24 test files and a helper for them, two source files and six decision records. The redrafts are 65 more, with
  2,008 lines, all in `tests/acceptance`. It can be split along the tables above. The
  gate rules are one part to look at alone: `gate/src/{floor,open}.ts`,
  `hub/src/{open-items,stop-judging,gate-record}.ts` and their tests. The work run that lands its work is another:
  `work.ts`, `landing.ts`, `starts.ts`, `forge-port.ts`, `intake.ts` and `goesOn` in `session-state.ts`, all in
  `hub/src`, with the tests `work-pushes` and `work-settles`.
- **Three parts are security rules,** and need the closest look. Whose trust a landing uses: `landing-judge.ts`,
  `claimScopes`, `releaseChecks` and `runApproved` in `stop-judging.ts`, `trustMoved`, `onlyWindow` and `onlyCalls` in
  `landing.ts`, the three `unblock` steps in `work.ts` and `COMMITS` in `hub-shared.ts`, with the tests `landing-trust`,
  `landing-checks` and `commit-head`. Which folders share a repo's trust: `project-trust.ts`, with `project-trust` and
  `worktree-trust`. Whose change lands: `github/src/{pushes,delivery}.ts`, `headTrust` in `gate/src/head.ts`,
  `untrustedHead` and `headDoubt` in `landing-judge.ts`, `fetch`, `vetted`, `called` and `stands` in `landing.ts`,
  `stillAsks` and `raceHeld` in `work.ts`, and `madeIn` in `session-facts.ts`, with `landing-heads`, `landing-yes`,
  `landing-send-back`, `work-settles` and `github/test/trusted`.
- The token after a restart is `open` and `over` in `starts.ts`, with `starts-kept`. The late definition is `placed` and
  `awaitsLock` in `gate-runner.ts`, with three tests in `late-fast-lane`.
- Merging takes five old acceptance files out of the lanes, for the redrafts named above
  (`scripts/lanes-lists.mjs`). None of the five judges anything on main.
- 116 of the planted programs in `scripts/whole-file-twins.json`, from 39 blind suites, are whole copies of a file this
  change edits. All of them had already drifted from main's file, each by 30 lines or more but one. Of the 307 one-line
  plants for those files, this change breaks none, and 32 no longer fit main's file either.
- The six decisions are 0123, 0124, 0135, 0136, 0141 and 0142. Main has 0121, 0122, 0125, 0127 to 0129,
  0131 to 0133 and 0140, and open pull requests and other checkouts here use some of the rest. Look again before you
  merge.
- **Main's rule stands for the question about Codex.** This change had made it quieter: asked only once a Codex session
  had run unwatched. #6275, merged the same day, tests that it comes as soon as setup has run and Codex is on your PATH,
  and #1649 asks for that row too. So the quieter rule is dropped. If you want it, it is one line in `stopItems` and a
  session written first in `doctor-left`. What Fix says it changes for Codex has a test there.
- Main is merged in at `f84b4abd4a`. Three files clashed, each where #6275 changed the same lines: `core.ts` where it
  makes `Work`, the end of `doctor.ts`, and the imports, one row and the brief in `work.ts`. The first and the last take
  both sides, and `doctor.ts` takes main's. `work.ts` now has 1,500 lines, which is all a file may have. A merge was
  tried in a copy before the gaps of December 23 were closed: its types were clean but for main's one error, and the 20
  test files named above passed in it.
- Eight of the Rust files are also being changed by an open refactoring session, which was told.

## What was covered

"Read" means the code that raises a question, tells an agent something, or decides either. It is not a review of the
rest. Another session was changing the drawing code that day, so the GPU crates were left out.

| Area | Run | Read | Not looked at |
|---|---|---|---|
| `asks` and the 81 places a question is raised, in `hub`, `budget`, `runner`, `archive`, `supervisor`, `extension-host` and `wiki` | every sample question, drawn on both trees | who could settle it instead, what each answer does, what silence does, and whether a late yes still works | the text of the open issues, only their titles |
| `gate`, `verdicts`, `checks` and its seven, `evidence`, `adapters` | the gate, on 110 recorded sessions, on both trees | what sends an agent back, and in which words | `gate/src/{size,silencers,own}`, most of `checkouts.ts`, the first half of `verdicts/src/engine.ts` |
| `hub` | a real hub in tests, on both trees | everything that raises a question, answers a tool, judges a stop or prints | most of `gate-runner.ts`, `landing.ts`, `hosts.ts` and `packs.ts`; `check-queue.ts`, `slow-queue.ts`, `turn-loops.ts`, `review-rounds.ts` |
| `deep-app`, `deep-shell`, `deep-replica` | the app's own code in its replica, on both trees | every page, the box, ⌘K, notifications, the question card | `select.rs`, `pictures.rs`, `list/patch.rs`, most of `codes.rs`, the ends of `answer.rs`, `hub.rs` and `devices.rs`; `deep-shell`'s `keys.rs` and `window.rs`; `deep-text*` |
| `cli`, `channels`, `github`, `buying`, `briefs`, `record`, `reading`, `readings`, `otlp`, `env-local`, `conformance`, `contracts`, `proof`, `config-eval`, `routing-replay`, `resolver-decisions`, `sources`, `pi`, `paseo` | the help of 48 commands | what a command prints and refuses | `github/src/png.ts`; `sources/{gmail,linear}`, `config-eval`, `otlp` and `readings` past their messages |
| `leases`, `workspaces`, `jobs` | through the hub | their refusals, by search | the rest of `jobs`, 36,000 lines |
| `deep-hook`, `deep-policy`, `deep-local-socket`, `deep-supervisor` | built, and called by the hub | what a denied call says, and what happens with the hub away | the rest of `deep-hook` and `deep-policy` |
| `deep-show`, `deep-canvas*`, `deep-logic`, `deep-play`, `deep-player`, `deep-module-catalog` | `deep-show`, by the hub in tests | the calls an agent makes to draw, and what they refuse or drop | `deep-show/src/hub/{call,presented}.rs`; `deep-canvas-{media,effects,loop,export,sandbox,geo}` past their sentences; `deep-catalog`, `deep-fonts`; `scene3d.rs`, `over3d.rs` and `export/` |
| `deep-gpu*`, the four `*-render` crates, and the 30 or so crates that neither raise a question nor answer an agent's call | | | not read this round; the Dec 21 round skimmed their messages |
