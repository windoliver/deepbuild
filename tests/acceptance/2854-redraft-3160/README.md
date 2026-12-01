# Blind redraft of #2854 AC5 for #3160

#2854 AC5, `#2854.9225ef55`: "Claude Code's and Codex's facts each name the revision their client opens the handshake
with, for every covered version, with the recorded request beside it. With the held list cut back to lack a revision
the facts name, the conformance check fails, naming the agent and the revision".

It is redrafted because `DISPUTE.md` (this folder) disputes the first draft, `tests/acceptance/2854/ac5-facts.test.ts`:
through `handshakeFactsFailures` in `tests/acceptance/2854/helpers.ts` it fails any facts file whose `schema` is not
exactly `adapter.facts@9`, so a later facts version that keeps `mcpHandshake` as it is fails on the name alone.

Written blind by the job that sees only the issue, the design, the dispute and the base commit. The implementing agent
doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft.

## What this job read

- Issue #2854 (`gh issue view 2854`): its Scope, "Where the list, the facts and the check live" and the six criteria.
  Issue #3160 (`gh issue view 3160`) only for the dispute's context. `DISPUTE.md`.
- `docs/technical-design.md` at the base (`node scripts/design-section.mjs --issue 2854` answers BLOCKED, as #2854 is
  closed, so the design was read directly: What each agent gives us, Facts as data, Conformance tests), `AGENTS.md`,
  `GLOSSARY.md` and `docs/parallel-proof.md` (a suite's own lane file).
- The first draft's folder `tests/acceptance/2854/`: its README, `ac5-facts.test.ts`, `helpers.ts`, `twins.json` and
  `tsconfig.json`.
- At the base `91f756592`, through `git show`: `adapters/claude-code.facts.json` and `adapters/codex.facts.json`
  (`adapter.facts@9`, their `mcpHandshake` sections), `packages/contracts/schemas/adapter.facts@9.json` (`mcpHandshake`
  and `$defs/mcpHandshakeEntry`), `adapter.facts@10.json` and `@11.json` (paseo's line, no `mcpHandshake`),
  `packages/contracts/schemas/mcp.handshake@1.json`, the `mcpHandshake` case of `scripts/corpus.mjs`,
  `scripts/lanes-lists.mjs`, `scripts/lanes.mjs`, `scripts/alone-lint.mjs`, `scripts/twins-lint.mjs` and
  `scripts/proof-runs.mjs` (how `twins.json` and a twin's `lines.json` are laid), and sibling redraft folders for their
  shape. No other worktree, branch, pull request or diff was read; the working tree's own change was not read.

## The decision

The dispute holds. "`adapter.facts@9` is `@8` plus a section `mcpHandshake`" names the step #2854 took; the criterion
asks that each agent's facts name, per covered version, the revision and the recorded request, and that the check fail
on a cut-back list. A later facts version on the same line keeps that if its published schema still defines the section
the same way. So the facts file is judged at `adapter.facts@9` or any later `adapter.facts@N` (N ≥ 9) when
`packages/contracts/schemas/adapter.facts@N.json` exists and defines `properties.mcpHandshake` whose `entries` is a list
of objects that define and require `versions`, `revision` and `request` (local `$ref`s into `$defs` or `definitions`
followed). `adapter.facts@10` and `@11` at the base, paseo's line, define no `mcpHandshake`, so a facts file naming one
of them fails. Everything else the first draft asserted is kept.

## The test

One file, `ac5-facts.test.ts`, three tests. It imports `facts`, `FACTS_FILES`, `handshakeEntries`, `heldList`,
`copyCheckout`, `corpusCheck`, `cutBack`, `namesWord`, `ENTRY`, `AC` and `root` from `../2854/helpers.ts`, unchanged.

- `claude-code's facts ...` and `codex's facts ...` (one per facts file): `schema` is `adapter.facts@N`, N ≥ 9, with its
  published schema defining `mcpHandshake` as above; `mcpHandshake` has non-empty string `readBy` and `conformance`
  and a list `entries`; every covered version (`versions`) is in exactly one entry; that entry's `revision` is in
  `mcp.handshake@1.json`'s enum in the checkout; its `request` is `adapters/corpus/<file>/<version>/mcp-initialize.json`,
  which exists, is one JSON object with `method: "initialize"`, and names the entry's revision as
  `params.protocolVersion`. Each failure line names the file and the version.
- `with mcp.handshake@1's enum cut back ...`: the facts' entries name at least one revision, all held; a copy of the
  checkout is made (`copyCheckout`, the OS temp folder, removed after) and `node scripts/corpus.mjs check` runs there as
  it is; then for each named revision the copy's enum is set to the checkout's less that revision and the check runs
  again. It exits non-zero, and among the lines it prints that it didn't print before the cut, one names, as whole
  words, the facts' `agent` (`claude`, `codex`) of each file whose entries name that revision, one of that entry's
  versions, and the revision. The cut-back plant is laid by the test itself, in the temp copy, never in the checkout.

## Twins

`twins.json` names four planted wrong programs under `#2854.9225ef55`. Each is a `lines.json` the proof's before lane
lays over a temporary copy of the change (`scripts/proof-runs.mjs`, `twinOverlay`), never the repo. They edit
`adapters/codex.facts.json` and `mcp.handshake@1.json`, which the dispute doesn't say the change touches; their `find`
lines match exactly one place each at the base `91f756592`, and each result is still JSON. If the change rewrote those
lines, the lane says the twin is stale (BLOCKED), not that it passed.

| Twin | What it plants | The test that fails, and why |
|---|---|---|
| `facts-without-mcp-handshake` | codex's `mcpHandshake` key renamed `mcpHandshakeRemoved`: the facts have no `mcpHandshake` section | `codex's facts ...`: "has no mcpHandshake section", and each of codex's four versions has 0 entries |
| `covered-version-without-entry` | codex's entry for `0.166.0-alpha.5.1` removed; the version stays covered | `codex's facts ...`: `codex 0.166.0-alpha.5.1: 0 mcpHandshake entries name this version, not 1` |
| `request-names-another-revision` | codex `0.144.0`'s entry names `2025-11-25` while its recorded request names `2025-06-18` | `codex's facts ...`: its request names protocolVersion `"2025-06-18"`, not the facts' `2025-11-25` |
| `held-list-cut-back` | `mcp.handshake@1.json`'s enum is `["2025-11-25"]`, lacking `2025-06-18`, which every codex entry names | `codex's facts ...`: each version names a revision the entry doesn't hold; and the cut-back test: `2025-06-18` is among "revisions the facts name that ... lacks before the cut" |

The cut-back test's own plant is the criterion's second sentence: a check that passes on the cut list, or fails without
a new line naming the agent, a version and the revision, fails it at "the check names the agent, the version and the
revision the cut list lacks".

## Readings where the issue leaves a choice

- **Which facts versions count** (the dispute): `adapter.facts@9` or any later `adapter.facts@N` whose published
  schema defines `mcpHandshake` with entries of `{versions, revision, request}`. The schema is read for that shape, not
  compared with `@9` byte for byte, so a later version may add fields beside it.
- **"Held"** in the per-file tests is the checkout's `mcp.handshake@1.json` enum, not a fixed list, so the cut-back
  twin fails these tests too; the issue fixes that enum at `["2025-06-18", "2025-11-25"]`, which AC4's test holds.
- **`<agent>` in the request path** is the facts file's name (`claude-code`, `codex`), as the corpus folders and the
  first draft read it; the check's line names the facts' `agent` field (`claude`, `codex`), as the issue says.
- **"A line naming the agent and the revision"**: as the first draft, a line printed after the cut and not before it,
  naming the agent, one of the entry's versions and the revision, since the check may exit 1 on cases of its own.

## Lane

`lane.json` puts this folder in the unit lane's alone block, reason `shared: the OS temp folder's disk`. The first
draft runs in the parallel block: it has no `lane.json` and `scripts/lanes-lists.mjs` names no `2854` entry. A redraft
folder must say how it runs in its own `lane.json`, and `scripts/lanes-lists.mjs` adds every folder with one to `alone`
whatever its `alone` says, so `"alone": false` would leave the folder alone with no reason for `scripts/alone-lint.mjs`
to accept. The cut-back test's copy of the whole checkout, `node_modules` included, is the shared resource it names.

## Run

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/2854-redraft-3160 --testTimeout=900000
```

From the checkout's root, after `npm ci` (the check and the copy's workspace links read `node_modules`). Nothing is
built or started but `node scripts/corpus.mjs check`. Not run by this job: every test or build here waits for a
coordinator's GO, and the session that started this job runs the folder.
