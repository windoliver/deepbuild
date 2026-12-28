# @deepbuild/reading

## What it is for

Reading by reference (#63): when DeepBuild needs free text read, your own agent gets handles through the runner and reads them a slice at a time, answering only with findings that cite a handle and the exact quote; each quote is checked before the install writes what is kept to the wiki. Each slice links onward (#1030): it names the handles its source refers to in the record, each with one line, and a handle a job reached through a link counts as delivered to it. The hub and the CLI's `deep read` and `deep find` call it. ⌘K's and `deep open`'s lookup (#2024) reads the same record and archive: what a pasted reference names, and the words found for you.

## Where new code goes

- `src/index.ts`: the reading job and its checks; `src/slices.ts`: slices of what a handle names, the one reader of handles; `src/links.ts`: what the record refers to from a session, an ask, a run or a decision, and an ask's and a run's own text ([0039](../../docs/adr/0039-slices-link-onward.md)).
- `src/claims.ts`: claim IDs; `src/plan.ts`: plan usage between window readings; `src/tools.mts`: the job's MCP reading tools.
- `src/lookup.ts`: ⌘K's and `deep open`'s lookup; `src/lookups.ts`: that lookup run beside a replica, over a copy of the record ([0028](../../docs/adr/0028-commandk-lookup.md)).
- Regression tests go in `test/`; acceptance tests live in `tests/acceptance/63` and `tests/acceptance/1030` and are never edited.

## What it may import

The transcript readers come from `@deepbuild/adapters`. Other imports use the public entries of `@deepbuild/contracts`, `@deepbuild/evidence`, `@deepbuild/record`, `@deepbuild/runner`, `@deepbuild/wiki` and Node built-ins. A `session:` handle resolves through the record, never an agent’s or extension’s folder. This package never imports the hub, CLI or app.

## Deviations

- `src/tools.mts`: an `.mts` among `.ts` that imports only Node's own modules, so a reading job is granted Node and this file and nothing of the record, and Node runs the built `.mjs` with no package.json.
- `src/lookups.ts`: under the hub's plant variable set to `commandk-reads-agent-files`, which only a replica's planted build hands it and a release stage never reads, it reads each session's transcript from the agent's own file under your home: the wrong program #2024's second criterion names.
- `test`: several tests import `tests/acceptance/63`'s world by relative path, to run on the real runner, record and fake agent of that suite.
