# Acceptance tests for #1567: the wiki keeps learning after setup

Written first and blind, from the issue, the design and the base commit `6f374693a` only. No implementation of #1567
existed or was looked for. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job.

## What I read

- Issue #1567: its Scope, its 11 acceptance criteria and its Proof. The owner's comment proposes criteria "for the
  owner" and says the issue's text is unchanged, so no test here covers them.
- `node scripts/design-section.mjs --issue 1567`: The learned layer, First-party extensions that ship on by default
  (the wiki row), Reading by reference, One hub for a project. Issue #357's text, for what "a question" is.
- `AGENTS.md`, `GLOSSARY.md`'s rule on names.
- The base, as a reader of surfaces: `packages/hub/src/wiki-build.ts` (setup's read: `WORTH`, `JOB`, `wiki.read`
  positions), `packages/reading/src/index.ts` (`openReading`, the reading job's prompt, `reading.dropped`,
  `reading.finished`), `packages/wiki/src/index.ts` (`learn`, `knownOf`, the key check, outside content out of the
  slice), `packages/hub/src/mcp-operations.ts` (`propose`, `raiseProposal`), `packages/runner/src/runner.ts` (the
  window gate and the reserve), `packages/hub/src/doctor.ts` (`doctorCommand`), `packages/hub/src/plant.ts`
  (`DEEP_HUB_PLANT`), `packages/hub/src/core.ts` (`test.clock`), `scripts/benchmark.mjs`, `scripts/lanes*.mjs`.
- Suites, for layout and helpers: `tests/acceptance/356/`, `355/`, `63/`, `159/`, `1328/`, `26/` (imported: the
  hub's socket, the agent stand-in, `makeWorktree`), `1030/` and `1017/` (budget files), `666/` and `668/` (live files).

## How to run

```sh
npm ci && npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p deep-hook
node node_modules/vitest/vitest.mjs run tests/acceptance/1567/<file>.test.ts --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1567/tsconfig.json
LIVE_1567=1 LIVE_1567_OAUTH_TOKEN=<from claude setup-token> node node_modules/vitest/vitest.mjs run tests/acceptance/1567/brief.live.test.ts --no-file-parallelism
```

`lane.json` runs the folder alone (it shares the sandbox log stream), lists `budgets.test.ts` as timed and the three
scene files as slow. `brief.live.test.ts` spends plan usage: without `LIVE_1567=1` it is skipped, which is never a
pass, and AC3 stays unproven until someone runs it by hand. With `LIVE_1567=1` and no `LIVE_1567_OAUTH_TOKEN` it fails
`BLOCKED`. macOS only, as the runner's sandbox is.

## The world

Every test makes a temp HOME under `/tmp/dh1567-*` holding a made-up Claude Code sign-in (`.claude.json` with an
`oauthAccount`), `<home>/.deepbuild/config.json` with `runner.login_path` (the fake agent first), `plan.reserve_pct: 10`
and `reading.agent: claude-code`, and two git repos, `api` and `web`, made with #26's `makeWorktree`. A real hub
(`deep hub run`) runs on it with `DEEP_HUB_TEST_CLOCK_STEPS=1`. Sessions start and end through #26's agent stand-in, whose
hooks reach the hub as an agent's do; each transcript is written where Claude Code keeps it before its `SessionStart`,
and the hub archives it at `SessionEnd`. Plan windows are reported with `windows.report`. Processes are stopped by PID:
those the suite started, or those running from its temp folders.

- **The fake agent** (`fixtures/fake-reader.pl`, from #63's, comments taken out): `claude` on the login path. It reads
  every handle in its prompt through the job's `read` tool, every slice, and answers with a finding for each
  `remember: <x>.` and each `Found: <x>.` in a message, cited at that message. It adds the findings a test plants, and
  when a test says so, appends a line to a file before it answers. It reports its prompt and every reply it got.
- **After setup** is the hub's `wiki.build`, the step `deep setup` runs (`setup.ts`). One session in `api` says
  "remember: always run `make lint` before a push."; setup's reading job must finish and write that claim on the
  repo's page, or the test is `BLOCKED`. This also shows a runner job in this world gets past the window gate: the
  base's setup job finishes. Then the hub's clock steps 6 hours and a minute, so the 6-hour rule can't hold the read.
- **The repo's page** is `repos/<project>`, the project being #23's repo ID (folder name and the first 8 hex of the
  SHA-256 of its real path), as the base names it.

## Criteria to tests

Each test title starts `AC<n> #1567.<id>`, the ID being the first 8 hex of the SHA-256 of the criterion's text.

| AC | ID | File | Test | Wrong program it fails on |
|---|---|---|---|---|
| 1 | `41fdd628` | `read.test.ts` | ten sessions end after setup with the hub running; `repos/<api>` gains "`api` needs `PORT=4100` to start", known `inferred`, citing the agent's message | the base, a hub whose wiki moves only at setup: fails naming the session |
| 2 | `a91a2ef2` | `read.test.ts` | your message "the staging stack takes 20 minutes to warm" (or its session) is among the handles in the reading job's prompt | the base (no job); plant `gates-by-word-list`, naming the message |
| 3 | `75d6bd4c` | `brief.live.test.ts` | a real headless run over ten sessions keeps that `npm run db:migrate` worked and that `npm run test:e2e` failed | plant `brief-records-failures-only`: loses the worked claim, naming it |
| 4 | `fa4c348e` | `read.test.ts` | after the first run, a second run (setup's `wiki.build`) delivers and reads none of the sessions already read and adds no claim | the base (no first run); plant `rereads-all`, naming the session |
| 5 | `9a88baf5` | `reserve.test.ts` | with the five-hour window 95% used and a 10% reserve, no reading job leaves `waiting` for 30 s; at 5% one runs and the page gains the claim | the base (never starts); plant `starts-inside-reserve`, naming the window |
| 6 | `88f5a1c5` | `read.test.ts` | a planted misquote is dropped with a `reason`; a planted claim stating `STAGING_FAST=1`, which its quote doesn't hold, is `inferred`; the job's direct append to `repos/<api>.md` fails and leaves no line, claim or decision | the base (no job); plant `job-writes-wiki`, naming the page |
| 7 | `e90440e7` | `doctor.test.ts` | `deep doctor --json` names `repos/api` (claim text 900, sources 500) with both sizes and doesn't name `repos/web` (150 against 500) | the base (names neither); plant `doctor-whole-wiki`, naming the page |
| 8 | `87aa0767` | `budgets.test.ts` | a perf lane task naming #1567, valid against the merge base's `benchmarks/budgets.json`, runs; against the merge base built under `target/base-1567`, a `SessionEnd` round trip gains under 1 ms and the hub's CPU under 5 ms per ended session | the base: no task, and no read starts after ten sessions, so nothing decides |
| 9 | `f7aec0c2` | `propose.test.ts` | an agent's `deep_propose` of "`orders` keeps its total in `amount_cents`" citing its own `sqlite3` result raises no ask; after the next read the page holds it, `inferred`, citing that result | the base raises `deep_propose.choice`, naming the ask; plant `job-judges-proposals`, naming the claim |
| 10 | `c54b76f1` | `propose.test.ts` | a misquoted proposal is dropped with a `reason`, raises no ask and writes no claim; one citing only a `WebFetch` result is kept `outside` and stays out of the start slice | the base (no read); plant `proposal-skips-quote-check`, naming the claim |
| 11 | `ceb50a30` | `propose.test.ts` | a proposal against a claim from your answer leaves it in force and raises one question; proposals aimed at `rule:`, `check:` and `spec:` targets each raise one ask and are never learned | the base (no read); plants `learns-over-your-answer` and `learns-rules-unasked`, naming the target |

Proof (the issue's): the fixture record before and after a run with no setup between is the AC1 scene; the handles the
job received are AC2's check; the planted brief's run is AC3's second test; `deep doctor`'s output is AC7's.

## Assumed and invented surfaces

**Plants** (`DEEP_HUB_PLANT`, through `packages/hub/src/plant.ts`, set for the hub and, for AC7, the doctor). Only
`rereads-all` exists at the base (#356's); the implementer adds the rest. On the base the hub refuses a plant it
doesn't know, so those tests fail `BLOCKED`.

| Plant | Wrong program |
|---|---|
| `gates-by-word-list` | the read hands the job only your messages holding a word from the old list |
| `rereads-all` | the read starts each source from its first message, whatever its read position |
| `job-writes-wiki` | the reading job's sandbox may write the wiki's folder |
| `starts-inside-reserve` | the read starts its job while a plan window is down to your reserve |
| `doctor-whole-wiki` | `deep doctor` compares the whole wiki's claim text with the whole history |
| `job-judges-proposals` | proposals go to the reading job as material to judge, not to the learn path as candidates |
| `proposal-skips-quote-check` | a proposal's claim is written to its page without the quote check |
| `learns-over-your-answer` | a proposal against a claim from your answer replaces it |
| `learns-rules-unasked` | a proposal aimed at a rule, a check or a spec is learned with no ask |
| `brief-records-failures-only` | the reading job's brief says to record only what failed |

**Readings of the issue's words** (each a choice the issue and design leave open):

- "The handles the job receives": the `session:` handles in the reading job's prompt and system prompt, as the fake
  reports them. Either the message's handle or its session's counts.
- "A second run": setup's `wiki.build` after the first automatic run, with no session ended between. The hub starts a
  read on its own only at 10 unread sessions, so no other trigger reads from unchanged positions.
- "Starts": a runner job of kind `read` in any state but `waiting` or `refused`, or a `reading.finished`, or the wiki
  learning, inside the 30 s watched.
- "Dropped with its reason": an event in the record (not an ask) whose data holds the misquote and a non-empty
  `reason`, as `reading.dropped` does at the base.
- "Refused, naming the page" (AC6): the job's write fails and nothing of it reaches the page, a claim or a decision; the
  test's failure on the wrong program names the page. At the base the sandbox refuses such a write but records no
  `sandbox.denied` for it, so no recorded refusal is required.
- "Aimed at the repo's wiki page": `target` is `wiki:repos/<project>#<new id>` (the tool's own `wiki:<page>#<claim>`
  form); the claim is found by its words, not that ID. Rule, check and spec targets are `rule:lint-before-push`,
  `check:unit` and `spec:.deepbuild/done.yaml`.
- "A claim that came from your answer": a `decision.created` from the core with your answer, and the wiki's claim
  citing that decision, learned before the hub starts.
- "A question" (#357 leaves its surface open): an `ask.created`, or any event whose kind holds `question`, whose data
  names the claim's handle or the proposed words. Exactly one, over the whole scene.
- "Kept as outside content": the claim is on the page, known `outside`; the start slice is `record.startSlice` of the
  proposing session, read after the hub stops, and must hold the page's `make lint` claim so its leaving one out
  means something.
- `deep doctor`'s output words: a `--json` item whose JSON names `repos/api` (with or without `.md`) and holds both
  sizes as whole numbers, 900 and 500: characters of claim text and of the cited message, which here is its quote.
  The other ten sessions hold 30,000 characters, so the whole wiki against the whole history reads OK.
- AC8's "adds nothing to the hook path" is read as under 1 ms added to the median `SessionEnd` round trip against the
  merge base; "costs the hub" as the hub process's CPU time (`ps -o time=`) over eight `SessionEnd`s, less the merge
  base's, per session. Each of five run pairs alternates which hub goes first; `judgeLimit` judges with each run's
  load. Off a reference Mac it is `INCONCLUSIVE` before anything is built.
- AC3's live run signs the real `claude` in under the temp HOME with `LIVE_1567_OAUTH_TOKEN` written to
  `.claude/.credentials.json` there, the file the runner hands a job its token from. It runs twice: the real brief and
  the planted one.
- `#26`'s `makeWorktree` writes `.deepbuild/done.yaml` into each repo, so no spec draft adds asks to the counts.

**Conflict with a merged suite.** `tests/acceptance/355/propose.test.ts` (#355's AC2) expects an agent's `deep_propose`
of a change to a wiki claim to land in your inbox as an ask. This issue's AC9 says such a proposal raises no ask. The
implementer can't satisfy both; that file goes to its owner's call, not an edit here.

## Not done, and weak spots

- No test here has passed on any program, since no implementation exists. A test that a correct build can't pass goes
  to a blind redraft.
- AC3 was not run live: no signed-in agent was given to this job. Its run with `LIVE_1567=1` and no token is in
  `BASE-FAILURE.txt` as `BLOCKED`; it made no model call.
- AC8's measurement was not taken: off a reference Mac it reads `INCONCLUSIVE`, and on the base it fails before that.
- The fake agent decides what to keep by a marker (`Found:`); AC1, AC4, AC5 and AC6 test what the hub does with
  findings, and only AC3's live run tests a model's judgement.
