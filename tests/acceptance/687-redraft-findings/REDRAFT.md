# Blind redraft of #687's AC1: a document check's revision line is a finding, not evidence

`tests/acceptance/687/ac01-session.live.test.ts` counts a `run.finished` as a check on the presented document only when
`data.evidence` holds a string starting with `doc:<id>@`, and then requires `data.findings` to be empty. On base `3362b4276`
no right program meets both:

- `run.finished`'s `evidence` holds the sha256 hashes of the run's stored stdout and stderr, nothing else.
  `docs/technical-design.md:136`: `evidence TEXT -- JSON array of sha256 hashes`. `packages/hub/src/runs.ts:503-507` fills
  `evidence` only with `(await this.o.stored(put, …)).sha256` of each output sink, and `finish()` (`runs.ts:573-576`)
  records that array as `data.evidence`.
- A document check's result names the revision it read as its record's evidence: `packages/hub/src/doc-checks.ts:40`
  `revisionLine = (doc, at) => \`doc:${doc}@${at.rev} ${at.hash}\``, and `docResult` (`doc-checks.ts:70-73`) sets
  `evidence = [revisionLine(spec.doc, at)]`, with `failures: []` on PASS. The file's header says so too: "the revision it
  checked among its findings".
- `runs.ts:516-518` builds `findings` from the failures and then pushes every evidence line of the kind's result that is not
  `stdout|stderr <sha256>` into `findings`. So a passing document check is recorded as `outcome: 'passed'`,
  `evidence: [<stdout sha256>, <stderr sha256>]`, `findings: ['doc:<id>@<rev> <hash>']`.

So the original fails a right program in one of two ways. Either it finds no `doc:` entry in `evidence` ("no check run on …
is recorded"), or, if a program also put the line in `evidence`, it fails it for "recorded findings". The original's
second test, `never_presented` → `BLOCKED`, is sound. It is here unchanged because the swap is by file.

The original is not edited or deleted. A person approves the swap.

## What changed

Only how the first test finds and judges the check runs on the presented piece. It still reads only the hub's record
(`events.read` through `allEvents`) and never the agent's reply:

- The presented document is each `doc.patched`'s `subject` (`doc:<id>`, `packages/hub/src/hub-canvas.ts:450`). With no
  `doc.patched` in the record the test is `BLOCKED`, as in the original.
- A `run.finished` is a check on the piece when one of its `findings` is a revision line of that document,
  `doc:<id>@<rev> <hash>`. At least one must be recorded.
- Each such run must have outcome `passed`. Any finding that isn't a revision line of the document is an error: a failure
  (`findingOf`, `<test> (<file>:<line>): <message>`), `uncounted: …`, `hub stopped`, and so on.
- Each revision line must name a revision the record holds, the `rev` and `hash` of one of the document's `doc.patched`
  events (`hub-canvas.ts:450-452`). So the check ran on a presented revision of the document, not on anything the agent said.

Kept as they are: both titles, the describe line, `liveHarness`, `AC`, `TIMEOUT`, `blocked`, `cleanup` and `Ev`, imported
from `../687/helpers.ts`, which is not copied or changed.

## Criteria to tests

| AC | File | Test (after `AC1 #687.0d96d98f`) | Planted twin it fails on |
|---|---|---|---|
| 1 `#687.0d96d98f` | `ac01-session.live.test.ts` | the session ends with the piece presented and every document check on it recorded with no error, read from the hub's record | a session that never presents (no `doc.patched`: `BLOCKED`); a check run on the document that records `failed` (or any outcome but `passed`); a check run whose findings hold anything but the document's revision line; a check whose revision line names a rev or hash no `doc.patched` holds; a record with no check run on the document |
| | | a session whose piece was never presented reads BLOCKED, never PASS | a harness that passes a session with no `doc.patched` (`--planted never_presented` reading anything but `BLOCKED`) |

The twins are not in this folder, because the base has no `energy-lesson` scenario and no `--planted` to plant from (as
`../687/README.md` says). The first test's judging was tried once on made-up records in a scratch file that was then deleted:
a right record (`passed`, findings `[doc:<id>@1 <hash>]`, and a matching `doc.patched`) gave no failures. Records with a
`failed` outcome, an `uncounted: …` finding, a revision line on rev 2 when only rev 1 was patched, or no check run each
gave a failure. A record with no `doc.patched` threw `BLOCKED:`.

## Run it

It starts a real Claude Code session on the owner's plan. It needs `DEEP_HARNESS_LIVE=1`, `CLAUDE_CODE_OAUTH_TOKEN`, `claude`
on `PATH` and a built `packages/cli/dist/main.js`. Without any of them both tests fail `BLOCKED:`, never skip.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/687-redraft-findings/tsconfig.json
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=… node node_modules/vitest/vitest.mjs run --root tests/acceptance/687-redraft-findings \
  --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 ac01-session.live.test.ts
```

`tsconfig.json` is the original's. Its paths are relative to the folder, which sits at the same depth. A run leaves
Vitest's cache in `tests/acceptance/687-redraft-findings/node_modules/.vite`; remove it. `lane.json` says the folder runs
alone, since it starts a real Claude Code session.

## Runs

At base `3362b4276` plus the original suite (`11ecdf9e0`), without `DEEP_HARNESS_LIVE`: `tsc` exits 0, and both tests fail
`BLOCKED: this test starts a real Claude Code session on your plan; …; this is not a pass` (vitest exit 1). Not run live: no
Claude Code session was started, so neither test has read a real record yet.
