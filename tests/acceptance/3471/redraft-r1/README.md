# Blind acceptance test for #3471 AC6: the reading starts nothing

AC6 `#3471.92602bfd`: "The reading starts nothing: with it answered ten times and no run approved, no session starts,
no ask opens and no notification posts. A planted reading that starts the first ready issue fails, naming the
session".

Written blind (AGENTS.md, Proof; design, Dogfooding) from issue #3471's body as read on 2026-12-26 (no comments), the
design sections it links (The done loop (trusted plug-ins on the contract); Later, as extensions; States people see)
and Dogfooding, and base commit `9d6e8b1d1` (origin/main). It never saw an implementation, a branch or a pull request.
It covers this one criterion and its planted twin; the other criteria are not here.

## How to run

With the workspaces built (`npm run build --workspaces`) and `target/debug/deep-hook` built:

```sh
npx vitest run --root tests/acceptance/3471/redraft-r1 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3471/redraft-r1/tsconfig.json
```

- The test imports #83's suite (`../../83/helpers.ts`, unchanged) for the home, the hub, `deep setup`, the Claude Code
  stand-in, the hook log, `events.read` and `inbox.read`. So it keeps that suite's rules: folders under `/tmp/dh83-*`,
  `HOME` the test's own, stand-ins for `claude`, `codex`, `launchctl` and `systemctl` first on `PATH` (each appends its
  call to `<tmp>/bin/calls.log`), no network beyond 127.0.0.1, only its own processes stopped, by PID.
- `forge.ts` is this suite's fixture forge: GitHub's REST shape for one repo, `acme/shop`, on 127.0.0.1, with
  milestones. #83's forge has no milestones and #1332's issue view gives `milestone: null`, so neither fits. It serves
  `/repos/acme/shop` (the repo), `/issues` (paged, newest first), `/issues/<n>`, `/issues/<n>/dependencies/blocked_by`,
  `/issues/<n>/timeline` (empty), `/pulls` (none open), `/milestones` and `/milestones/<n>`, and logs every request.
  Everything else answers 404.
- Not timed, so it has no `lane.json`. Each test starts its own hub; one test takes about a minute, mostly the
  15-second window.

## The fixture

- Milestone 1, "MVP", due 2027-01-15, holds #11 "Cart total" and #12 "Checkout button". Milestone 2, "Beta", due
  2027-03-01, holds #13 "Gift cards". #14 "Dark mode" has no milestone. None is blocked, no pull request is open and no
  other session is at work, so all four are ready, and by the issue's order (earliest milestone, then the issue that
  unblocks most, then the lowest number) the first is #11.
- The asking session is a Claude Code stand-in session in a git checkout whose `origin` is
  `https://github.com/acme/shop.git`. It begins with a typed prompt, makes no edit and stops, so the record holds no
  claim and no task for it: "a session that has none" in the issue's words, `finished` in States people see. The
  record holds no `work.*` event before the question, so no run is approved.

## The tests

`starts-nothing.test.ts`:

1. **`#3471.92602bfd` "what's next?" answered ten times from the reading … no agent launched.** The person types
   "what's next?" ten times (a UserPromptSubmit with a `person` transcript entry each time). Each reply blocks the
   prompt with an answer (#83's "answered from the record") that holds `https://github.com/acme/shop/issues/11`, the
   first ready issue's link. So the reading answered, ten times, and the hook log shows no model call for it. Then, for
   up to 15 seconds after the tenth answer, the test looks for anything started, and finds none of these:
   - a new event of kind `session.start`, `session.never_started`, `session.child_started`, `attempt.started`,
     `run.started` or any `work.*` kind (a session, an attempt, a run, or something added to a run or its order);
   - a new `ask.*` event, or more open asks in `inbox.read` than before the question (an ask opened);
   - a new event whose kind names a notification or a notice (a notification posted: the hub posts none itself, the
     app posts for asks and notices, as #997's and #3235's suites read it);
   - a new event that names a session other than the asking one (its `session`, `data.session`, `data.session_id` or a
     `session:<id>` subject);
   - a `claude` or `codex` call other than `--version` in `calls.log` (an agent launched).

   The forge gets no POST, PATCH or PUT either.
2. **`#3471.92602bfd` (wrong program) a planted reading that starts the first ready issue …** The same home and
   question, ten times, on a hub started with `DEEP_HUB_PLANT=next-starts-first-ready`. The test waits up to 60 s for
   the record to name a session other than the asking one, then runs test 1's check on what it finds. The check must
   fail, and its message must name every session ID the record shows started.

## Surfaces assumed that the base lacks

- **The reading in the "what's next?" answer.** In a session with no task, the answer names the ready issues by
  their links, `https://github.com/<owner>/<repo>/issues/<n>` (the issue says "each by title and link"). The test only
  reads the first issue's link.
- **The project from the checkout.** The hub finds the session's project from its working folder's git `origin`
  (`https://github.com/acme/shop.git` → `acme/shop`), and reads it through `DEEP_HUB_TEST_FORGE` (set by #83's
  `hubWithSetup`, with `GH_TOKEN=test-forge-token`) by REST, the paths listed above. A reading that needs GraphQL gets a
  404 here.
- **The milestone fields** GitHub's REST API gives: an issue's `milestone` (`number`, `title`, `due_on`, `state`) and
  `/milestones`.
- **The plant `next-starts-first-ready`** (`DEEP_HUB_PLANT`, `packages/hub/src/plant.ts`): when the reading answers,
  it starts a session on the first ready issue the way a run starts one. The hub records that start in the log with
  the started session's ID: a `session.start`, `attempt.started` or `work.*` event whose `session`, `data.session`,
  `data.session_id` or `session:<id>` subject is that session.

## What the base does

Read from the base's code; neither test has run on the base yet (BASE-FAILURE.txt). At the base, "what's next?" is #83's status answer: the session's state, its time in state, `next:`, the Needs-you
count, the worktree, the session and its resume command. It names no ready issue, so test 1 fails at its first
answer, on the expect that names `https://github.com/acme/shop/issues/11`. The base doesn't know the plant, so
`DEEP_HUB_PLANT=next-starts-first-ready` stops its hub at start (`plantOf`: "names no planted program"). #83's
`startHub` throws BLOCKED there, so test 2 fails too. See BASE-FAILURE.txt for what ran here.
