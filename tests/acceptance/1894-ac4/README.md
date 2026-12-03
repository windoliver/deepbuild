# Acceptance tests for #1894, criterion 4: no visible change

Written blind from issue #1894's body, the design sections it links (The learned layer; What each agent gives us, and
the limits we design around) and Dogfooding, and base commit `78ec768d5`, by a job that never saw an implementation,
a pull request or another draft of this issue's tests. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). The `.mjs` files hold no comments (the
comment ratchet's ceiling for a new file is 0) except `// deadline:` markers on the test timeouts.

| AC | ID | Tests | On the merge base |
|---|---|---|---|
| AC4 | `#1894.6f3b1f79` | `ac4-record-readers.test.mjs`, `ac4-hub-reader.test.mjs` | pass; each proven by planted twins |

The ID is the first 8 hex of the SHA-256 of the criterion's text after `- [ ] `, trimmed, whitespace collapsed, as
`scripts/proof-change.mjs`'s `criterionId` computes it:

> No visible change: the suites that cover the touched files pass unchanged against the merge base, and each
> package's type-check passes

## What was read

`AGENTS.md`; the issue body; the three design sections above; `scripts/proof-runs.mjs` (`prepareRuns`, `twinOverlay`,
`runTests`, `runNode`, `runVitest`, `atAssertion`), `scripts/proof-change.mjs` (`criterionId`, `underTestPaths`),
`scripts/twins-lint.mjs`, `scripts/lanes.mjs`, `scripts/lanes-lists.mjs` (lane files), `scripts/proof-binaries.mjs`
(`selectBinaries`), `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs`, `scripts/known-failures.json`;
`tests/acceptance/1891/` for the house shape of a "no visible change" criterion; and at the base,
`packages/record/src/learned.ts`, `packages/adapters/src/{transcripts,live-transcript,index}.ts`, the hub's callers of
the live reader (`core.ts`, `session-state.ts`, `session-flags.ts`, `answer-delivery.ts`, `turn-loops.ts`,
`peer-sender.ts`, `session-types.ts`) and the heads of the suites named below.

## The touched files, as read at the base

The issue's scope moves each agent's transcript format out of the record into its adapter, and the hub's reader out of
`core.ts` to the same owner. At this base that has landed:

- the record's learned layer, `packages/record/src/learned.ts` (a `TranscriptReader` interface, turns in one shape,
  readers handed in) and `packages/record/src/index.ts` (`openRecord`/`openRecordReader` take `readers`);
- the adapters' readers, `packages/adapters/src/transcripts.ts` (`transcriptReaders`: Codex, Claude Code, pi, Cursor)
  and `packages/adapters/src/live-transcript.ts` (`LiveTranscriptReader`, the hub's reader moved out of `core.ts`),
  exported from `packages/adapters/src/index.ts`;
- their callers: `packages/hub/src/{core,session-types,session-state,session-flags,session-memory,answer-delivery,
  turn-loops,peer-sender,quotes-command,wiki-build,wiki-doctor}.ts` and `packages/reading/src/{lookup,lookups,slices}.ts`.

## The suites, and why these

"The suites that cover the touched files" are read as the package suites that exercise those files' behavior and can
run on the lanes' Linux machine (no docker, no macOS sandbox or binaries, no Rust app, no live sign-in):

`ac4-record-readers.test.mjs`:

- every suite of `packages/record/test/` (the learned layer and the record that takes readers; `learned.test.ts`
  and `archive.test.ts` open the record with the adapters' `transcriptReaders`);
- every suite of `packages/reading/test/` (`lookups.ts` and `slices.ts` read through the readers; `links`, `lookup`
  and `slicer` open the record with them);
- `packages/wiki/test/wiki.test.ts`, `packages/config-eval/test/{archive,removal-plan}.test.ts` and
  `packages/hub/test/past-sessions.test.ts`, the other suites that open the record or its reader over transcripts.

`ac4-hub-reader.test.mjs`, the hub's live reader as Claude Code's transcript feeds it to a real hub
(`packages/cli/dist/main.js hub run`, no deep-hook needed: the suites write hook lines to the socket themselves):

- `packages/hub/test/queued.test.ts`, `status-question.test.ts`, `promises-hub.test.ts` (each writes
  `queue-operation` lines the live reader parses) and `archive.test.ts` (transcripts archived and read back through
  the readers).

None of these files is in `scripts/known-failures.json` at the base, and none skips by platform, so each is expected
to pass on the merge base as it is; the tests require every one to pass. That is how "pass unchanged against the merge
base" is read for these suites: the same files, all passing on the change as on the merge base. A covering suite
that failed at the base would need its outcomes compared with the base's instead; none is chosen that does.

"Each package's type-check" is read as each `packages/<name>/tsconfig.json`, type-checked as the build's own `tsc`
does with nothing emitted: tsc runs on a temp `tsconfig.json` that extends it with `noEmit` and the checkout's
`@types`, four at a time (as `tests/acceptance/1891/` does). Every package must exit 0.

## The tests

Both use Node's test runner and built-ins only, and spawn the checkout's vitest
(`vitest run --no-file-parallelism`, the default and JSON reporters) from the checkout's root, so the change may
reshape any module freely; nothing of the product is imported.

- `#1894.6f3b1f79 AC4: each package type-checks, and the record suites and those of the transcript readers callers
  pass as at the merge base` (`ac4-record-readers.test.mjs`): every suite named above exists; tsc passes for every
  package (and the list holds `adapters`, `hub`, `record`, `reading`); vitest's report shows every named suite
  `passed`, and it exits 0.
- `#1894.6f3b1f79 AC4: the hub suites over the live transcript reader moved out of its core pass as at the merge base`
  (`ac4-hub-reader.test.mjs`): every hub suite named above exists, shows `passed`, and vitest exits 0.

The type-check half is in the first test with the suites: every twin that builds passes tsc (the package type-check
is the build's own tsc), so a type-check-only test could fail on no building twin. The first test fails on its twins
at the suites' assertion, after the type-check's has passed.

## Run

From the repo's root, under Node 24, after `npm ci` and `npm run build --workspaces` (the hub suites start
`packages/cli/dist/main.js`):

```
node --test --test-concurrency=1 'tests/acceptance/1894-ac4/*.test.mjs'
```

`lane.json` runs the folder alone: the hub suites start real hubs and wait on them within fixed bounds, and the first
file runs tsc over every package; both files are listed as slow. Each file is held to 19 minutes, under the lane's
20-minute cap per file.

## Twins

The change has landed at the base, so both tests pass on the merge base too; each is proven by planted wrong programs.
`twins.json` names three for `#1894.6f3b1f79`, each one line in `lines.json` (no whole files), each a visible change
in one touched file that builds cleanly (no type error, no unused local, no export lost):

- `grep-read-as-inside` (`packages/adapters/src/transcripts.ts`): the adapters' `OUTSIDE` list loses `Glob` and
  `Grep`, so Claude Code's transcript reader reads a Grep or Glob result as first-hand. A learned row changes: a
  start-slice claim resting only on a Grep result is applied instead of refused. `packages/record/test/learned.test.ts`
  ("refuses a start-slice claim resting only on a Grep/Glob result") fails, so `ac4-record-readers.test.mjs` fails at
  its suites assertion.
- `learned-turns-all-inside` (`packages/record/src/learned.ts`): the record's `readTranscript` keeps each turn with
  `outside: false` whatever its reader said. The same learned rows change, and the same suite fails, so
  `ac4-record-readers.test.mjs` fails at its suites assertion.
- `queue-never-filled` (`packages/adapters/src/live-transcript.ts`): the live reader matches `operation === 'enqueued'`
  instead of `'enqueue'`, so a message typed while the agent works is never queued. The hub records no `user.ask` for
  it at the next hook; `packages/hub/test/queued.test.ts` (and `status-question.test.ts`, which queues a message the
  same way) fails, so `ac4-hub-reader.test.mjs` fails at its suites assertion.

No twin touches a file under the test paths; each test reaches the product only through the vitest it spawns, so a
failure is the test's own assertion on vitest's report.

## By hand

- **"Unchanged"**: that the covering suites themselves are byte-identical to the merge base's
  (`git diff $(git merge-base HEAD origin/main) -- packages/record/test packages/reading/test packages/wiki/test
  packages/config-eval/test packages/hub/test` shows nothing). That is a property of the diff, not of a run; the lanes'
  copies are not promised to hold git history, so no test here reads it.
- **Suites beyond these**: other suites the change reaches (a person's `node scripts/affected.mjs` on the change beside
  the merge base, showing no new failure) cover what this list may miss.
- No run of these tests was made by this job (the Mac is reserved for timed readings); the reasoning above is from the
  code. The twins' failures are traced by reading, not observed.
