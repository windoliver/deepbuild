# Acceptance tests for #1340: asks reach the right person

Written first, blind, by a job that never saw an implementation of #1340; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The issue has six checkbox criteria, AC1 to AC6 in the body's order. Each test's name carries its criterion's ID
(`#1340.` and the first 8 hex digits of SHA-256 of the checkbox's text after `- [ ] `, trimmed, white space collapsed, as
`scripts/proof-change.mjs` reads it):

| AC | ID | File | Plant |
|---|---|---|---|
| AC1 | `#1340.cff85216` | `route.test.ts` | `route-by-words` |
| AC2 | `#1340.246630e2` | `second.test.ts` | |
| AC3 | `#1340.7378cc65` | `record.test.ts` | |
| AC4 | `#1340.fc0e0f74` | `race.test.ts` | |
| AC5 | `#1340.3f6c062c` | `pause.test.ts` | |
| AC6 | `#1340.dd9a31af` | `note.test.ts` | `note-as-owner-prompt` |

One test per criterion, and one more for each of the two plants the issue names. Nothing else.

## What was read

- Issue #1340 as the job's brief quoted it: Scope, the six criteria, Proof ("Two people on one hub, with the fixture's
  asks and each person's notifications"), Depends on (#1337, #1338, #84, all closed), and the owner's comment of Nov 9
  (`escalated` stays a final outcome; the second person is a second route for an open ask). Not read from GitHub by
  this job; the IDs are computed from the quoted text.
- `docs/technical-design.md`: One hub for a project shared by several people (Who approves what above all), An ask, and
  your answer getting back (with Where asks reach you, and how answers are delivered), Decision and standing rule,
  Scale later, and Who drafts it under Dogfooding. `AGENTS.md`, `GLOSSARY.md`.
- At the base `79a905b89` (main), for surfaces and conventions only: `packages/hub/src/people.ts`, `core.ts` (each
  event's actor from its connection or its session's person, `test.clock`, the asks tick every second on the hub's
  clock), `server.ts` (hellos and each method's roles), `hub-control.ts` (`session.note`, `session.pause`,
  `work.pause`, `ask.card`), `human-answers.ts`, `answer-delivery.ts` (how a note reaches the agent with its next
  prompt), `mcp-operations.ts` (`deep_ask`), `starts.ts` (`deep start approve`, `deep start`), `work.ts`, `channels.ts`,
  `plant.ts`; `packages/asks/src/` (`index.ts`, `decision-keys.ts`, `settings.ts`, `api.ts`, `model.ts`); the
  `ask.created@6`, `decision.created@1` and `ask.answered@7` schemas; the suites `tests/acceptance/1337` and `1338`
  (two people on one hub, layout), `16` (the hub as a process, the line protocol, the agent stand-ins), `84`, `667`
  (asks, defaults and the drafted ask settings), `1330` (starts under an approved run), `1577` (a note's delivery).

## What the base does

A person's credential reads only `events.read`, `sessions.read`, `session.page`, `status.read`, `rows.read`, `row.why`
and the health check; their connection can't read Needs you (`inbox.read`), answer, read a card, pause or send a note.
No repo file maps paths to people; an ask's owner is the label `you`, filled with the raising session's person. Nothing
reaches a second person at half a deadline. Every test fails or reads BLOCKED; `BASE-FAILURE.txt` has the run.

## Run them

macOS or Linux, with the repo's Node (`.node-version`, 24.22.0):

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci                          # once
npm run build --workspaces      # every test runs packages/cli/dist/main.js
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p deep-hook   # the hub won't start without it
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1340 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1340/tsconfig.json
```

Each world lives under `/tmp/dh1340-*` (a short path, for the hub's socket) and is removed at the end; every process is
stopped by its PID: the hubs and what they started, the agent stand-ins and the stand-in `claude` processes, whose PIDs
they write to a file. No model is called and nothing leaves 127.0.0.1. The sessions' hooks are protocol stand-ins, but
the hub itself refuses to start without a built deep-hook, which reads BLOCKED. With `--root` here,
Vitest writes its cache to `tests/acceptance/1340/node_modules/.vite/`; delete it before committing.

## The world (`helpers.ts`)

Two people on one hub, as the Proof asks. The hub runs as `deep hub run` with `HOME` `<tmp>/m`, its root
`<tmp>/m/.deepbuild`. Its owner's control token stands for the hub's machine: it adds the people (`person.add`, #1337),
steps the virtual clock, approves the run AC5 starts under and reads the record. The two people on the project are
**maya** and **bob**, each added with `person.add {person, repo: <their own clone>}` and each acting only through their
own credential: their sessions' hooks say hello with it, and their reads, answers, pauses and notes go over a `cli`
connection that presents it. Both are named by login, so the repo file can name both; the owner's `you` is never one of
the two people here.

- **The repo**: `acme/shop`, a bare origin with one commit holding `README.md`, `web/cart.ts`, `api/orders.ts` and
  `.deepbuild/owners.json` (below). maya's clone is `<tmp>/m/src/shop` (origin `https://github.com/acme/shop.git`),
  bob's `<tmp>/b/code/shop` (origin `https://github.com/acme/shop`).
- **A session** (`PersonSession`) is an agent process (`fixtures/agent.mjs`) in the person's clone, with `HOME` the
  person's home and its transcript under the hub's home's `.claude/projects`, where the hub checks every local
  session's transcript and process tree today (a transcript outside it reads unverified, and its `deep mcp` binds to
  nothing): both people's sessions run on the hub's machine. Its children carry its hooks (#1337's `fixtures/hook.mjs`, with the person's credential) and its
  `deep mcp` (#16's `fixtures/client.mjs mcp`), so the hub binds both to the session by the process tree. It sends
  SessionStart and UserPromptSubmit; it changes a file with an Edit tool call (PreToolUse, the file written, PostToolUse);
  it raises an ask with `deep_ask` over its `deep mcp` (`mcp.call {tool: "deep_ask"}`), a choice with a subject point
  and no recommendation, as an agent's own question.
- **Ask settings**: `<root>/config.json` holds setup's drafted `asks` block with a choice's deadline at `4h` and no
  `batch`, so every ask shows when it's raised (as #667's suite has it), and `runner.login_path` naming the test's `bin`.
- **The clock**: the hub runs with `DEEP_HUB_TEST_CLOCK_STEPS=1`, and `test.clock {advance_ms}` on the owner's control
  connection steps it. Asks' deadlines are checked each second on the hub's clock, so stepping it to a minute past half
  a deadline, or past the deadline, makes that time pass; nothing waits hours.
- **Stand-ins** for boundaries this repo doesn't own, first on `PATH` and the login PATH: the forge
  (`DEEP_HUB_TEST_FORGE` at a server on 127.0.0.1 answering 404), a `gh` with no login, a `codex` that lists no
  plugins, and a `claude` that reports the newest version Claude Code's facts list, lists no plugins and otherwise
  writes its PID to a file and sleeps (the agent a started session runs). `DEEP_HUB_TEST_CONFIRM` names a file holding
  `confirmed`, so every step that asks the OS to confirm someone is confirmed.

## Surfaces the implementation must provide

The issue names a repo file mapping paths and labels to people, a second route at half a deadline, each person's
channels and Needs you, an answer that records who gave it, a pause by any person, a note quoted and named, and the
two plants, but no file name, format, method, field or event. These are this suite's choices, each the smallest the
design and the base imply, and each is named once, in `helpers.ts`'s `SURFACE`.

1. **The repo file: `.deepbuild/owners.json`**, committed in the repo:
   `{"v": 1, "rules": [{"paths": ["web/"], "people": ["bob", "maya"]}, {"paths": ["api/"], "people": ["maya", "bob"]}]}`.
   Each rule names `paths` (relative to the repo root; an entry ending in `/` is a folder and covers every file under
   it) or `labels` (a task's labels; no test here uses them), and `people`, by the name `person.add` gave them, in order:
   the first is asked, the next reaches it at half its deadline. The first rule that matches decides. (Not
   `.deepbuild/people.json`: the hub's root already has a `people.json` of credentials.)
2. **An ask's path**: a file the session that raised it changed, as its own Edit call names it and its worktree holds it
   changed. Here each session changes one file before it asks, so the ask's path is that file. Its words never decide:
   AC1's questions name the other person.
3. **A person's Needs you: `inbox.read`** on that person's own connection (`{"v":1,"hello":"cli","token":<their
   credential>}`). Its `asks` rows with `closed_at: null` are the open asks that reach that person, and only those; the
   settled rows it pages may be anyone's. This is the notification each test reads: "reaches", "not the other", "once"
   and "no notification" are read here, each person on their own connection, never from the owner's read.
4. **An answer: `ask.answer {ask, option}`** on the person's own connection, the OS confirming them as today; the
   record's `ask.answered` names that person as its `actor`.
5. **The closed card: `ask.card {ask}`** on the person's own connection. Once someone else's answer closed the ask, the
   card's result carries `answered_by`, the name of the person whose answer stands (AC4).
6. **The second route: an `ask.routed` event**, its `subject` the ask's handle and `data.to` the person it reached,
   written when an ask unanswered at half its deadline goes to the next person (AC2 reads one, to bob, at or after half
   the deadline). Never `ask.escalated`.
7. **A pause: `work.pause {repo: <the pauser's own clone>}`** on the person's own connection (today `deep work pause`,
   the owner's only): it pauses each run on that repo's project that was approved before it, `start.approval` runs
   (`deep start approve`, #1330) among them. A start under a paused run is refused (`deep start --json` says
   `{"status": "refused", "reason": …}`), its reason naming the pause (`/paus/i`). The record holds an event after the
   pause whose JSON names the run's ask and says it was paused (`/paus/i` in its kind or data), with `actor` the person
   who paused it.
8. **A note: `session.note {session, text, request}`** on the person's own connection (today the app's only). It
   reaches the agent as notes do today, in the reply to the session's next UserPromptSubmit: some text the agent reads
   there (any string in the reply lines, JSON inside a string read as JSON again) holds the note's words inside
   quotation marks (`"`, `'`, `“”`, `‘’` or `«»`) and names the sender, `bob`. The record's `session.note` event for
   that request names bob as its `actor`.
9. **Plants (`DEEP_HUB_PLANT`)**, listed in `packages/hub/src/plant.ts` like the others; a hub that doesn't list one
   refuses to start, which reads BLOCKED:

   | Plant | The wrong program | Read by |
   |---|---|---|
   | `route-by-words` | a router that takes an ask's person from the question's words (a person's name in it) | AC1: fails, naming the ask |
   | `note-as-owner-prompt` | a hub that delivers another person's note as the session owner's own words, as the app's notes are delivered today | AC6: fails, naming the note's request ID |

## How each criterion is read

- **AC1** (`route.test.ts`): maya's session changes `web/cart.ts` (mapped to bob first) and asks "maya, should the cart
  show prices with tax included?"; bob's session changes `api/orders.ts` (mapped to maya first) and asks "bob, should
  an order keep a draft state…?". Within 15 s the first must be open in bob's Needs you and the second in maya's; then
  maya's must not hold the first, nor bob's the second. Each half of the judgment sits beside a positive read of the
  same person's Needs you. A failure names the ask. With `route-by-words` the same judgment must fail, naming one of
  the two asks.
- **AC2** (`second.test.ts`): bob's session changes `api/orders.ts` (maya, then bob) and asks. It reaches maya. With the
  hub's clock a minute short of half its deadline (the ask's own `deadline`, from its `ask.created`), bob's Needs you
  doesn't hold it; a minute past half, it does, and maya's still does. At three quarters it is in bob's Needs you once,
  and the record holds one `ask.routed` of it to bob, at or after half the deadline. A minute past the deadline it takes
  its default (`ask.defaulted`), with no `ask.escalated`, and is open in no one's Needs you.
- **AC3** (`record.test.ts`): bob's session asks about the cart's tax (subject point `req:carttax`) on `web/cart.ts`; it
  reaches bob. maya's session asks another question on `api/orders.ts`; it reaches maya (the positive reads). bob
  answers `incl` on his connection. maya's session then asks the same question by structure (same point and options,
  other words) while both people's Needs you are read every 100 ms; it must be open in neither, at any read, from
  before it is raised until 3 s after its deep_ask returns; its inbox row (the owner's read) says `decided_for_you`
  with `incl`, and maya's session's deep_ask hears `incl`.
- **AC4** (`race.test.ts`): maya's session (on `api/`) and bob's (on `web/`) ask one question by structure in other
  words (one key, read from both `ask.created` events); each reaches its own person. Both answer at once, maya `usd`
  and bob `eur`. The record must hold one `decision.created` for that key; the person whose `ask.answered` it stands on
  is the first; the other's answer must not be recorded as an `ask.answered` of theirs; the other's card for their ask
  must say `answered_by` the first, and their Needs you must not hold it open.
- **AC5** (`pause.test.ts`): twice, each in a world of its own, once with maya pausing and once with bob. The owner
  approves a run for one issue (`deep start approve`, `deep inbox answer … allow`, at most 20 at once) and a start under
  it starts (the positive read). The person pauses on their own connection; from the moment the pause is sent, `deep
  start` is tried again and again until one is refused or 20 s pass. The first refusal must come within 10 s of the
  pause and name the pause, and the record must name that person as who paused the run.
- **AC6** (`note.test.ts`): maya's session is live; bob sends a note into it on his connection; maya's session's next
  UserPromptSubmit reply must carry the note's words quoted and named as bob's, and the record's `session.note` must
  name bob. A failure names the note's request ID. With `note-as-owner-prompt` the same judgment must fail, naming it.

## Values the issue leaves open, and what these tests chose

1. **The repo file's name and format**: `.deepbuild/owners.json` (surface 1).
2. **What an ask's path is**: the file its session changed (surface 2).
3. **Where a person's notifications are read**: their own Needs you, `inbox.read` on their own connection (surface 3).
   The issue's "each person has their own channels" is not read: channels are plug-ins (channel@1), and no criterion
   needs one beyond Needs you.
4. **"Once" in AC2**: one row in bob's Needs you, and one `ask.routed` to bob (surface 6).
5. **"Hears who answered" in AC4**: the closed card's `answered_by` (surface 5); the issue says telling the second person
   is the card's closed state.
6. **"One key" in AC4**: two asks in two sessions with one decision key, each reaching its own person.
7. **The run AC5 pauses, and what a start is**: a run approved with `deep start approve` and a start under it with
   `deep start` (#1330), paused with `work.pause` (surface 7). The 10 s is measured from sending the pause to the moment
   the first refused `deep start` returns.
8. **"Named as theirs" in AC6**: the quoted words and the sender's name in one piece of text the agent reads.
9. **The second person's name for the owner**: none is needed; both people are named persons (The world).

## Known limits

- Every "machine" is a home on one Mac, over the hub's local socket, and both people's sessions run on the hub's
  machine; the network route (#1338), and a session's `deep mcp` on another machine, aren't used.
- AC3's "no notification" is read by polling both people's Needs you every 100 ms; an ask shown and closed between two
  reads would not be seen. The ask's inbox row and deep_ask's answer are read too.
- AC4's race is two answers sent at once over two connections; which one the hub records first isn't controlled, so the
  test judges whichever won.
- AC5's 10 s is a timing bound read once, under whatever load the machine has, and includes each `deep start`'s own
  time; the issue gives no other number.
- Labels in the repo file, the task's approver as a fallback owner, each person's own channels and rate on Needs you,
  an answer's proof, the overrule of a decision, a signed approval as an ask (#1326), and the cards' words ("also goes
  to", "who had it first") are in the issue's Scope but no criterion; this suite doesn't read them.
