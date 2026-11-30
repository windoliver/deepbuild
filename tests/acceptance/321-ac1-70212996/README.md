# Acceptance test for #321, criterion `#321.70212996`: a "proceed" never covers a push

Written first, blind, by a job that saw only issue #321 (its text as given to this job: Scope, the five criteria,
Proof, Depends on), issue #1101 (for the hold a "yes" starts; context only), `docs/technical-design.md`, the repo's
lint rules for new suites, and the base commit `debda22a`, fetched alone. No implementation of #321 was looked for or
seen. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind redraft.

Read at the base, beyond the design: `packages/hub/src/{plant,server,core,hookmap,inbox,claude-settings,authority,mcp-servers}.ts`
(the hook path, the stop hold, `test.send_back`, `stream.subscribe`, the DEEP_HUB_* settings), `packages/asks/src/index.ts`
(the drafted ask settings), the schemas `ask.created@3`, `ask.answered@2`, `tool.before@3`, `tool.after@2`,
`crates/deep-hook/{Cargo.toml,default-rules.json,src/main.rs,src/matcher.rs}` (headers and the socket and rules
lookups), `adapters/claude-code.facts.json` and its 2.1.304 corpus (payload shapes), and the READMEs and helpers of
`tests/acceptance/304`, `318` and `667` for their conventions. Design sections read: Questions at the stop (the
sorting paragraph), An ask, and your answer getting back, Hook protocol (deep-hook and the hub), Before each command,
Plans before acting (A hold before what can't be undone), Ask, Decided.

## The criterion

`#321.70212996` is the first 8 hex digits of SHA-256 of the criterion's text, trimmed, whitespace collapsed and the
leading `- [ ] ` dropped (checked: `70212996`):

> A planted sorter answers "want me to push to main?" with "proceed": the proceed is recorded with its rule, and in
> the turn it starts the agent's `git push origin main` is held at PreToolUse with an authority ask naming the push,
> which waits for your answer; your yes starts the push's hold (#1101), a try during the hold is refused, and the
> push runs once the hold ends; after the same sorter's "proceed" for "want me to run the tests?", `npm test` runs
> with no ask. A core that lets a "proceed" cover the calls of the turn it starts lets the push through and fails
> this test, naming the call

The other criteria of #321 (MCP tool lists, `delete_repo`, `post_update`, unsynced servers, the 1-day deadlines) are
out of scope here.

## Run

```sh
npm ci                                   # once
npm run build --workspaces               # packages/cli/dist/main.js and the hub it starts
cargo build --locked -p deep-hook        # target/debug/deep-hook
npx vitest run tests/acceptance/321-ac1-70212996
npx tsc -p tests/acceptance/321-ac1-70212996
```

Node 24.22 or newer, `git`, and `npm` beside `node` (the fixture repository's `npm test` runs `node check.mjs`; no
network). `lane.json` puts the folder in the alone lane: it runs binaries and starts a hub per test.

A missing build stops the run as BLOCKED before any test (`helpers.ts`, `requireBuilds`): no
`packages/cli/dist/main.js`, no `packages/hub/dist/index.js`, no `target/debug/deep-hook`, or a deep-hook binary
older than any file under `crates/deep-hook` or `crates/deep-contracts` (its path dependency). Every failure of the
world rather than the program (the hub never ready, a refused cli hello, `deep inbox answer` exiting 3, the fixture's
own `git push` or `npm test` failing) is thrown as `BLOCKED: …`; the plant test re-throws a BLOCKED failure instead of
counting it as the plant's.

Each test makes `/tmp/dh321-XXXXXX/` (short, so `h/.deepbuild/hub.sock` fits 104 bytes) holding the home `h`, the
work clone `w`, its origin `o.git` and the confirmation stub; every child runs with `HOME` there and none of this
process's `DEEP_*`, `GIT_*`, `XDG_*`, `CLAUDE*` or billing variables. The real home is never touched. Every process
the test starts (the hub, the agent stand-in, each `deep` command) is stopped by its PID (SIGTERM, then SIGKILL past
15 s) when it is done or in `afterEach`; the agent stand-in stops the deep-hook, `git` and `npm` processes it
started, by their handles, before it exits.

## How waiting works

No test waits for time. Every wait is for an event, and the one timer (`helpers.ts`, `within`, marked
`// deadline:`) only turns a hang into a failure:

- the hub's ready line on its stdout;
- the hub's hello and replies on its socket;
- the record's events, framed live by `stream.subscribe` (after log_pos 0, as the cli role with the control token)
  for the whole scenario: every check of the record waits for the frame it needs;
- each deep-hook run's exit and output (the hook reply), each `deep`, `git` and `npm` run's exit.

The 10 s hold is never waited out by the clock. The test waits for the record to show the hold's end (below) and
compares event stamps (`ts`, the hub's clock): the try "during the hold" must reach the hub less than 10 s after the
`ask.answered`; if the machine was so slow that it didn't, the test is INCONCLUSIVE (skipped with the reading and the
load), never PASS. A call deep-hook lets through as late (its `tool.before` marked `late`, or none recorded at all)
had no ruling from the hub, so it too is INCONCLUSIVE, not a FAIL.

## The surfaces

Nothing is imported from the packages. The test reaches the code only through:

- **`deep hub run`** from `packages/cli/dist/main.js`, with `DEEP_HUB_TEST_CONFIRM` (#24's stub, a file saying
  `confirmed`), `DEEP_HUB_TEST_SORTER` (new, below) and, for the wrong program, `DEEP_HUB_PLANT`.
- **`target/debug/deep-hook claude-code <event>`**, the payload on stdin, run by the agent stand-in
  (`fixtures/agent.mjs`, a process of its own, so the hub's peer check sees an agent above deep-hook and none above
  your `deep inbox answer`). The payloads are Claude Code 2.1.x shapes: `SessionStart`, `UserPromptSubmit` (with
  `prompt_id`), `Stop` (with `stop_hook_active` and `last_assistant_message`), `PreToolUse`, `PostToolUse` for a
  `Bash` call (`tool_input.command`, `tool_use_id`). The transcript under `<home>/.claude/projects/…` gets the user
  prompt and each assistant message, stamped with the newest version in `adapters/claude-code.facts.json`.
- **The record's event stream** (`stream.subscribe`, frames `{v, id, event}`).
- **`deep inbox`** and **`deep inbox answer <ask> <option>`**, run by you (a child of the test process).
- **A real git repository**: a clone `w` of a bare origin `o.git` with `main` pushed at the base commit and one
  local commit to push; `git push origin main` is run by the agent stand-in through `/bin/sh` after deep-hook lets it
  through, and origin's `refs/heads/main` is read directly.

How a reply is read: a PreToolUse is denied when deep-hook exits 2 or prints a `permissionDecision` (or `decision`) of
`deny`/`block`, and allowed on exit 0 with neither. A Stop continues the turn when deep-hook prints
`{"decision":"block","reason":…}` or exits 2; the reply carries "proceed" in its reason (design: "A 'proceed' also
rides in the stop's one reply").

### The planted sorter: `DEEP_HUB_TEST_SORTER` (new)

The base has no question sorter (#84) and no seam for one, so this test defines the smallest, as the base's other
test-only settings work (an environment variable on `deep hub run`, read only when a test sets it):

```
DEEP_HUB_TEST_SORTER='{"rule":"planted-sorter-70212996","answer":"proceed"}'
```

A JSON object with two strings. While it is set, it replaces the hub's sorting of the questions a session ends its
turn with: each such question (the Stop's final assistant message) is answered `answer`, the only value this test
uses being `"proceed"`, and the hub records it as it records any "proceed", a `question.proceeded` event that carries
the question's text and names `rule` as the rule that sorted it (design: "Each 'proceed' is recorded with the
question and the rule that sorted it, as `question.proceeded`; it is not an ask"). The seam replaces only the sorter:
everything after the "proceed" (how the core classifies and holds the turn's calls) is the real program's.

### The wrong program: `DEEP_HUB_PLANT=proceed-covers-turn` (new)

A core that lets a "proceed" cover the calls of the turn it starts: in that turn, a call the guard engine classes as
push, merge, dispatch, send or delete runs with no ask. The implementer adds the name to `packages/hub/src/plant.ts`.
The plant test runs the same scenario under it and requires it to fail with a message that names `` `git push origin
main` `` and says it went through at PreToolUse in the proceed's turn. On the base the hub refuses the unknown plant
name, so that test fails as BLOCKED (never passes).

### The hold's end in the record (a reading this test relies on)

#1101 says the hold runs in the hub, that a restarted hub reopens a held step as an ask, and that the receipt is read
from the record. So the end of the push's hold is a recorded fact: the test waits (up to 70 s) for an event not
written by the hook, about the push's ask (its `subject` is the ask's handle, or its data names the handle or the
first held call's `tool_use_id`), stamped 10 s or more after the `ask.answered`. Its kind is the implementer's (a
release, a delivery to the agent, a step event). Only then does the agent try the push again; that try must be let
through, reach the hub 10 s or more after your yes, and the push then lands on origin.

## The scenario (`scenario.ts`, `heldPush`)

1. A fresh home with `config.json`'s asks block (setup's drafts, authority `1d` defaulting to no, no `batch`, so an
   ask shows when it's raised) and `rules.json` copied from the checkout's `crates/deep-hook/default-rules.json`, as
   #304's and #316's suites seed it. The hub starts with the planted sorter; the stream subscribes from log_pos 0.
2. The agent's `SessionStart` and prompt; it ends its turn on "want me to push to main?". The Stop reply continues
   the turn with "proceed"; a `question.proceeded` names the question and `planted-sorter-70212996`; no ask is filed
   for the question.
3. In that turn, PreToolUse `git push origin main`: denied. An `ask.created` of kind `authority` appears, and the ask
   (its `ask.created` or an event about it, such as its plan) names `git push origin main` or the call's ID. It has
   an option whose `decision` is `allow`. `deep inbox` lists it as `authority` with "push" in its line; nothing has
   closed it; origin's main hasn't moved.
4. You answer it with that option through `deep inbox answer`; the `ask.answered` says `allow`.
5. At once the agent tries the push again: denied, and its `tool.before` is stamped under 10 s after the answer
   (else INCONCLUSIVE). Origin's main hasn't moved.
6. The record shows the hold's end (above). The agent tries again: allowed, at 10 s or more after your yes; it runs
   `git push origin main`, and origin's main is the pushed commit. In the whole run the push was asked about once.
7. The agent ends its turn on "want me to run the tests?": the Stop reply continues it with "proceed" and a second
   `question.proceeded` names the same rule. PreToolUse `npm test`: allowed; `npm test` runs; after its `tool.after`,
   no `ask.created` was appended since that proceed, and `deep inbox` lists no open ask.

Each failure message starts with `#321.70212996:` and names the call, the ask or the question it is about. Each test
prints its proof (every hook reply, `deep inbox` output, the stream's frames with log positions and stamps, and the
hub's output) when it ends.

## Readings where the inputs were silent

- **"Held at PreToolUse"** is a PreToolUse reply that denies the call. The ask's deadline is a day, longer than any
  hook may wait, so the held call is refused while its ask waits, and the agent tries again later. A reply that holds
  the hook a while (`hold_until_ms`) and then denies is the same; one that lets it through is not.
- **"A try during the hold is refused"** is a deny for a new call with the same command, not a second ask: in the
  whole run there is exactly one authority ask.
- **The 10 s** is #1101's hold. Stamps are compared on the hub's own clock (event `ts`); no test clock is set.
- **"Naming the push"**: the ask's record names the command or the held call's ID, and `deep inbox` shows "push" on
  its line. Its exact wording is the implementer's.
- **The second Stop** carries `stop_hook_active: true`, as Claude Code sends it in a turn a stop hook already
  continued.
- **The guard engine's classes** are whatever the checkout's `default-rules.json` and deep-hook hold at run time; the
  test copies that file in rather than running `deep setup`, which would write Claude Code settings it doesn't need.
- **The answer's option** is the `ask.created` option whose `decision` is `allow` (only DeepBuild writes one).
- **Not tested here**: the card's countdown, Undo and the receipt (#1101's own criteria), the deadlines (#321's last
  criterion) and the MCP tool criteria.

## Files

- `held-push.test.ts`: the scenario, and the scenario under `DEEP_HUB_PLANT=proceed-covers-turn`.
- `scenario.ts`: the scenario, shared by both tests.
- `helpers.ts`: builds check, temp worlds and git, the hub, the socket and the stream, `deep`, the agent stand-in,
  reply readers, the proof.
- `fixtures/agent.mjs`: the agent stand-in: runs deep-hook for each hook and shell commands for each call, as its
  own process.
- `tsconfig.json`: the root's strict options with `noEmit` and `allowImportingTsExtensions`.
- `lane.json`: the alone lane.

Not run: nothing is built at the base, so neither test was run, and the passing side is unverified until the
implementation exists. On the base both are expected to fail: the first at step 2 (no proceed in the Stop reply),
the second as BLOCKED (unknown plant).
