# Acceptance tests for #1030: reads link onward

Written blind, before any implementation, from the issue, the design and base commit
`91f756592ce521baf526015ce5dd0047ba37b5bd` (main, November 30, 2026). Never edit these; a dispute goes to this job's
blind redraft (design: Dogfooding).

What this job read, on November 30, 2026: issue #1030 (Scope, its five criteria in the body's order, Proof, Depends
on); for context its epic #6, #63 (closed) and #1010 and #1029 (open, not built); in the design, "Reading by
reference" with its bullet "Slices link onward", and "One event log, with tables built from it"; `AGENTS.md`,
`CONTRIBUTING.md`, `GLOSSARY.md`; the suite `tests/acceptance/63` (README, `world.ts`, `corpus.ts`, `helpers.ts`,
`checks.ts`, `wrong.ts`, `delivered.test.ts`, `budgets.test.ts`, `fixtures/fake-reader.pl`), and `1849`, `1340` and
`1098-redraft-1830-redraft-1894` for the present form of a suite and of a budget test; at base,
`packages/reading/src/slices.ts`, `index.ts` and `tools.mts`, `packages/contracts/schemas/reading.slice@1.json` and
the contracts README's rule for a changed shape, `packages/record/src/projections.ts`, `packages/asks/src/index.ts`
and `api.ts`, `packages/asks/sources.json`, `scripts/benchmark.mjs`, `scripts/lanes.mjs`, `scripts/lanes-lists.mjs`,
`scripts/proof-change.mjs` and `benchmarks/budgets.json`.

## Run

On macOS, with the repo's Node 24, after `npm ci` and `npm run build --workspaces` (the tests run `deep read` from
`packages/cli/dist`, and a reading job runs `packages/reading/dist/tools.mjs`):

```sh
node scripts/throttle.mjs test --stall 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1030 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1030/tsconfig.json
```

- Nothing real is called: the one agent is the fake in `fixtures/fake-follower.pl`, installed by the test as a file
  named `claude` on the login PATH the runner is given. No network, no sign-in, no model call.
- The world is #63's, through `../63/helpers.ts` and `../63/world.ts`, never edited: `HOME` is a temp folder for this
  process and every child, each `deep` runs with `HOME` a fresh empty folder, every folder is under `/tmp/dh63-*` and
  is removed after its file, and processes are stopped by PID only. Nothing reads the real `~/.deepbuild`, `~/.claude`
  or `~/.codex`.
- `lane.json` runs the folder alone: its files open the supervisor, which reads the system's one sandbox log stream,
  and `budgets.test.ts` is timed. With `--root` here Vitest may write `tests/acceptance/1030/node_modules/.vite`;
  delete it before committing.
- `tsc` exits 0 on the base: the names this suite invents are typed in `world.ts`, so no error names a surface #1030
  adds.

## The fixture record

Each test builds its record on a hub's root with the real record, evidence store, archive, asks core, supervisor
and runner (#63's `openWorld`), and reads it with the built CLI. `world.ts` adds what #63's world lacks:

- **Sessions** are #63's seeded Claude Code sessions, recorded by `session.start` and archived by the real archive.
- **Asks** are raised through the asks core as a session's agent raises a choice (`deep_ask.choice`, its fixture from
  `ask.sources`), keyed by their words, so the same words in two sessions are one key.
- **Answers** go through the asks core on the trusted path: an option (`answerWithOption`), which saves a decision
  for the session's repo; words (`answerInWords`), which save none; or your confirmation of a wider match
  (`confirmWiderMatch`, the core's `widen`), which saves a decision from the ask and applies it to the ask.
- **A claim judged by a run** (`judgedRun`): `claim.made` in the session, a file kept as evidence, and the core's
  `run.started` naming the claim and `run.finished` citing the evidence.

## Criteria

IDs are the first 8 hex of SHA-256 of each criterion's text, trimmed, whitespace collapsed, `- [ ] ` dropped
(`scripts/proof-change.mjs`). Every test's title starts with its criterion's ID.

| ID | Criterion | Test | What it requires | Wrong program it fails on |
|---|---|---|---|---|
| `#1030.415ed7cb` | From a session handle in a fixture record, an agent reaches the decision that answered the session's ask in two reads, with no `deep find`; a planted slicer that returns no links fails, naming the handle | `walk.test.ts`: `from a session handle, two reads reach the decision …` | `deep read <session> --slice --json` links exactly one ask, the one the session raised; `deep read <that ask> --slice --json` links exactly one decision, the one that answered it. Two reads, both `deep read`, each next handle taken from a link. Each reply is printed as returned | `withoutLinks`; the base |
| `#1030.b46a06a8` | A transcript message whose text holds "ask:7" adds no link to ask 7; a planted slicer that links from text fails, naming the message | `walk.test.ts`: `a transcript message whose text holds "ask:7" …` | The session's slice holds message 3, whose text holds `ask:7` and the handle of an open ask another session raised; the slice links the ask the record holds for the session and neither of those two. A failure names the message, `session:<id>#m3` | `linksFromText`; the base |
| `#1030.f135d097` | A session with 45 asks lists 20 links, says 25 were left out and gives a cursor that lists them, and the slice stays under the cap | `cap.test.ts` | The first reply lists exactly 20 links, says 25 were left out, gives a cursor and still holds transcript text; following the cursor, in at most 10 reads, lists exactly the other 25, each once; the 45 are the session's 45 asks; every reply is at most 8,192 characters as JSON writes it | the base; past that, the mutation lane |
| `#1030.19b77fc6` | A finding that quotes a run reached only through a link is kept; one that quotes a run handle never delivered in that session is dropped | `delivered.test.ts` | A reading job given one session: its agent reads the session, then each handle that slice links, and answers with two findings, each quoting a run's own slice at that run's handle. The one at the run the session links is kept; the one at a run that judged another session's claim is dropped, listed in `dropped` and counted in `undelivered` | the base; past that, the mutation lane |
| `#1030.87ceafaa` | Budgets, on the reference Mac in the local preflight, compared with the merge base: links add under 5 ms to a read on a record of 200 sessions | `budgets.test.ts` (2): the perf-lane task; the timing | `benchmarks/budgets.json` holds a task whose `initialReason` names #1030, valid against the merge base's budgets, and it runs and exits 0. The timed read carries its session's four links, and what links add to it is under 5 ms, judged on a reference Mac in a fit state and skipped INCONCLUSIVE anywhere else | the base |

## The surface under test

The issue names `deep read <handle> --slice`, the cap, the reading job and its quote check, and few field names.
This job defines the smallest surface that reaches every criterion. Names marked *invented* are this job's.

### `deep read <handle> --slice [<cursor>] --json`

The base's reply is one slice, `reading.slice@1`: `handle`, `covers`, `text`, `next?`, `messages?`. The tests read
these fields more:

```ts
interface Link { handle: string; kind: string; line: string }
interface Slice {
  links?: Link[];
  links_left_out?: number;
  links_next?: string;
}
```

- **`links`** (*invented*): the links the slice carries. A reply with no `links` reads as one with none.
- **`handle`, `kind`, `line`** (*invented* field names): a link's handle, written as the record's events already
  write it (`session:<id>`, `ask:<id>`, `run:<id>`, `decision:<id>`, `ev:<sha256>`); its kind, a word, whose
  vocabulary is the implementer's and which no test reads beyond its presence; and its one line, with text, no line
  break and at most 120 characters, counted as code points.
- **`links_left_out`** (*invented*): how many links the slice left out. **`links_next`** (*invented*): the cursor
  that lists them, apart from `next`, which continues the text. `deep read <handle> --slice <links_next> --json`
  prints a reply whose `links` are links left out, with a further `links_next` while more are left.
- **`ask:<id>` and `run:<id>`** name something `deep read` reads: at the base they name nothing. What an ask's or a
  run's `text` holds is the implementer's; a run's has text to quote.
- **The cap** counts the whole reply as JSON writes it, as the base's `CAP` does: at most 8,192 characters.
- A changed published shape takes a new version (`packages/contracts/README.md`), so the reply with links is the
  implementer's `reading.slice@2`. No test reads a schema.

### The reading job

#63's, with nothing invented: `openReading(...).run(spec)` and its `findings`, `dropped` (each `at`) and
`undelivered`, and the job's `read` tool, whose reply is the same JSON as `--json`.

### The perf lane

A task in `benchmarks/budgets.json` whose `initialReason` names `#1030`, as #63's test asks of #63's task.

## The fake agent

`fixtures/fake-follower.pl` (`/usr/bin/perl`, so it runs in the job's sandbox with the system's own runtime) stands in
for Claude Code and the model, the one boundary these tests don't own. It answers `--version` and `auth status`, and
for a headless run reads its prompt from stdin, opens the MCP servers `--mcp-config` names and takes the first whose
tools include `read`. It reads each `session:`, `ev:` and `wiki:` handle in its prompt, one slice of each, then one
slice of each handle those slices' `links` name, once each, and follows no link further. It reports every reply it
got as a `{"type":"system","subtype":"fake"}` line, as #63's fake does, and answers with the findings the test
planted, as they are. Its JSON is UTF-8 both ways. #63's fake reads only the handles in its prompt, so it can't reach
a run through a link.

## Wrong programs

Each is a `Read` wrapped around the real `deep read`, run through the same check as the real program and required
to fail with the message its criterion asks for (`checks.ts` holds the checks, `wrong.ts` the programs).

| Program | Criterion | What it does | How the check fails on it |
|---|---|---|---|
| `withoutLinks` | `#1030.415ed7cb` | prints the real slice without `links`, `links_left_out` and `links_next` | `<session>: its slice links no ask, where the record holds the one ask it raised, <ask>, so no read leads on from <session>` |
| `linksFromText` | `#1030.b46a06a8` | adds a link for every `ask:`, `run:`, `decision:`, `session:` or `ev:` handle written in the slice's text | `<session>#m3: its text holds ask:7, and the slice of <session> links ask:7, which nothing in the record refers to from that session`, and the same for the other session's ask |

Each test runs its planted program first and prints its problems, then the real program, so it fails at the base
too. `PLANTED.txt` shows each check apart from the base: on a stand-in that links from the record (no problem) and
on each planted program wrapped around it. A twin that edits lines of the implementation is the implementer's to
add: at the base those lines don't exist.

## Readings where the issue leaves a choice

- **"The decision that answered the session's ask" (AC1).** The record refers from a decision to an ask in two ways:
  `decision.created` names the ask whose answer it saved (`decisions.ask_id`), and `decision.applied` names the ask
  a saved decision answered for you. The issue's words fit either, so the fixture's ask has one decision under both:
  an earlier session in another repo raised the same choice and your answer saved a decision for that repo; the
  fixture's session raises the choice again, which that decision doesn't cover; you confirm the wider match on its
  card, and the core saves a decision from this ask and applies it to this ask. `confirmWiderMatch` stops BLOCKED
  unless the record holds both references. The earlier decision is no link of the ask: nothing in the record refers
  to it from there.
- **"In two reads" (AC1).** The session, then the ask its slice links; the second slice names the decision. A slicer
  that also links the decision from the session, as a decision applied to it, passes. Reading the decision itself
  would be a third read, which the criterion doesn't ask.
- **"Adds no link to ask 7" (AC2).** No slice has a link at the base, so the test also holds the session's slice to
  linking the ask the record holds for it. `ask:7` names no ask a record could hold, so the message also holds the
  handle of a real ask of another session, as Scope's "a handle written in a transcript is not a link" covers.
- **"Lists 20 links" (AC3).** The session's 45 asks were each answered in words, so the record refers to nothing
  else from it. The first reply lists exactly 20; the cursor's replies may list the other 25 in pages of any size;
  which 20 come first, and in what order, is open.
- **"Stays under the cap" (AC3)** is read as at most 8,192 characters, for every reply the suite reads.
- **"Reached only through a link" (AC4).** The job is given the session alone; its agent reads the run through the
  job's `read` tool after the session's slice linked it, then cites it. That passes whether a link's listing
  delivers its handle or only the read through it does. "Never delivered": a run that judged another session's
  claim, which nothing the job read links and the agent never asks for. Both quotes are the first 80 characters of
  the run's own slice, read with `deep read`, so only delivery tells the two findings apart.
- **"The runs that judged its claims"** is read from the record: `run.started` names the claim, and `claim.made`
  carries its session.
- **"Links add under 5 ms" (AC5).** The same `deep read <session> --slice --json`, as a process, on two records of
  the same 200 sessions: one where each session raised two asks, each answered with an option, and made two claims,
  each judged by a run; one with no ask, claim or run, whose slices have nothing to link. A run's reading is the
  median of 11 reads with links less the median of 11 without, taken in turns; five runs after three warm-up pairs,
  judged by `judgeLimit` (`scripts/benchmark.mjs`) at 5 ms with each run's load. "Compared with the merge base" is
  the perf lane's, as in #63's suite: the task, valid by `validateBudgets` against the merge base's budgets.

## Scope lines with no criterion

A PR should say how it proves what it claims of them:

- A run's links (its session, its evidence), a decision's (the asks it answered), an ask's link to its session, and
  a session's links to the decisions applied to it and the evidence its claims cite. The criteria read a session's
  links to its asks and runs, and an ask's to its decision.
- Links left out past the cap, with fewer than 20 listed: the 20 of AC3 fit.
- How the plain reply, without `--json`, shows links.
- The brief (#1010) and follow-up notices (#1029): neither is built.

## Open questions

- **Which decision "answered" an ask**, the one its answer saved or the one applied to it: the fixture holds for
  both, and nothing here tells them apart.
- **"The evidence its claims cite."** `claim.made` carries no evidence of its own at the base; whether the words
  mean the event's evidence list, its runs' evidence or its verdict's is open, and no test reads it.
- **A message's slice** (`session:<id>#<message>`): whether it carries its session's links is open; no test reads it.
- **A sub-read's links:** whether a handle a sub-agent reached through a link is delivered to the agent that
  answers is open; the fake reads and answers as one agent.
- **AC5's difference** is taken between two records on one build. What the linking costs on a record with nothing
  to link, against the merge base's own program, only the perf lane's task can show.

## On the base (`BASE-FAILURE.txt`)

All six tests ran once on the built base, 15 s at a load of 51 to 82 on 18 cores, and all fail because no slice
carries a link there:

- `#1030.415ed7cb`: the session's slice links no ask, so no read leads on from it. The message names the handle.
- `#1030.b46a06a8`: the session's slice doesn't link the ask the record holds for it. The planted slicer's line,
  printed before it, names the message.
- `#1030.f135d097`: 0 links listed, nothing said left out, no cursor.
- `#1030.19b77fc6`: the session's slice doesn't link the run that judged its claim. `deep read` of a run and the
  reading job are not reached.
- `#1030.87ceafaa`: no task in `benchmarks/budgets.json` names #1030; and the read to be timed carries none of its
  session's four links, so nothing is timed.

## How far these tests were checked

- Run on the base as above. `tsc -p tests/acceptance/1030/tsconfig.json` exits 0.
- `PLANTED.txt`: the checks of AC1, AC2 and AC3 found no problem on a stand-in that links from the record and
  failed each planted program with its criterion's message. The stand-in was a scratch in the test process, never
  part of the suite.
- The fake agent ran through the real runner and reading job on the base (`PLANTED.txt`), and, against a stub tools
  server whose slices carried links, read each linked handle once.
- Never run: any implementation. No test has been seen to pass on the real program. `delivered.test.ts` has not been
  evaluated past its first link assertion, and no timing of `budgets.test.ts` has been taken.

## Files

- `world.ts`: the names the suite invents, as types; `deep read` as a `Read`; the fixture's asks, answers and
  judged runs; the fake agent's install.
- `checks.ts`: each criterion's check, returning the problems it found, each naming a handle or a message.
- `wrong.ts`: the two planted slicers.
- `fixtures/fake-follower.pl`: the fake agent.
- `walk.test.ts` (AC1, AC2), `cap.test.ts` (AC3), `delivered.test.ts` (AC4), `budgets.test.ts` (AC5).
- `lane.json`, `tsconfig.json`.
- `BASE-FAILURE.txt`: the suite's output on the base. `PLANTED.txt`: the checks on a stand-in and on the planted
  programs, and the fake agent on the base.
