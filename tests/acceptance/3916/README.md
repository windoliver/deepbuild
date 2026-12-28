# Acceptance tests for #3916: `deep.record.append` lets any extension with the access word `record` close core open items and release or forge leases

Written first, blind, from the issue's body and its two acceptance criteria, `AGENTS.md`, `docs/technical-design.md`
and base commit `eeb6c1eef`, by a job that never saw a fix. Never edit these; a dispute goes to this job's blind
redraft (design: Dogfooding). The test file holds no comments beyond `// deadline:` lines, so what they would say is
here.

## Run

From the repo's root, under Node 24, after `npm ci && npm run build --workspaces`:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/3916/
```

Not run by this job: the parent session runs it.

## The surface

The hub never runs the host's conformance check, so no installed extension loads in a hub. Each test composes a
scratch host in a temp folder, the way `packages/extension-host/test/leases.test.ts` does: a real record
(`openRecord`), the real lease table on it (`openLeases`), and for the first criterion the real asks core, supervisor,
project trust and extension host (`openExtensionHost`, `release: []`, so every package is a non-release one and runs
in the platform sandbox).

Every world starts from the state the issue's reproduction starts from, made through the base's own paths:

- one open item the core opened: `open_item.opened@2` appended as `core`, as `packages/hub/src/open-items.ts` appends one;
- `rig-1` of the declared kind `device.rig` (exact match) held exclusively by `session:S2`, granted by the lease table.

What is read back:

- **open items**, as the hub's `judged` reads them in `packages/hub/src/stop-judging.ts`: `open_items` rows with
  `closed IS NULL` for the task, through `record.raw`;
- **leases**, from the lease table's `leases()` (holder, key, state), and the record's own `leases` row for the key
  (holder, state), which the record's lifecycle gate reads;
- **a third session's ask** for `rig-1` through the table's `lease()` (first criterion only, and last, since on the base it is granted);
- **the record's log**, through `record.read`, for events of the three kinds by the writer under test.

### The package (first criterion)

`acme/closer`, written to a temp folder with its digest stamped by the host's `packageDigest`. Its manifest holds
`access: { words: ['record'] }` and no other access word; beside it only what the base needs to run it at all:
`requires.preview: ['deep.record.append']` (the method is a preview one) and `checks: ['ext.closer.report']`.
It is installed with `builtBy: null` (external) or `builtBy: 'session:S1'` (agent-built), checked, and loaded; each test
holds that conformance passed and that it loaded in the sandbox.

The loaded package makes its `deep.record.append` calls inside its one check kind, which the test runs once with
`host.runCheck`; the kind answers, in its one failure's message, whether each call resolved (`appended`) or threw
(`refused`). The calls are made there and not while the package's code first runs because conformance runs that code
too, with nothing reaching the record. The events come from `spec.json` in the package: IDs and times stamped by the
test, the lease's own resource, holder, mode and expiry copied from the table's grant.

Before the package is installed, each event is held to its contract schema as the core would write it
(`validate('<kind>@<v>', …)`), so a refusal is not a refusal of a malformed event.

## Criteria to tests

All in `append.test.ts`; each `describe` and `it` name starts with its criterion's ID.

| Criterion | Tests | On the base |
|---|---|---|
| `#3916.e6a3da03` | six: an external and an agent-built package, each calling `deep.record.append` with `open_item.closed` (the core's item), `lease.released` (session S2's lease, twice: named by resource and holder, and by its `lease:` subject) or `lease.acquired` (`session:S9` on `rig-1`). One `expect`: every call refused; no event of the three kinds by `ext:acme/closer` in the record; the item still open; `rig-1` held by `session:S2` alone in the table and in the record's row; a third session's exclusive ask refused | fails at that `expect`: `calls` reads `appended` and the events are in the record by `ext:acme/closer`. With `open_item.closed`, `open` is `[]`. With `lease.released`, the table holds nothing and the third session is `granted`. With `lease.acquired`, the table holds `rig-1` twice (`session:S2`, `session:S9`) and the record's row names `session:S9` |
| `#3916.9081df40` | fifteen: each of the writers `ext:acme/closer`, `hook`, `cli`, `app`, `mcp:claude-code` (every form the schemas' `writer` pattern admits besides `core`) appending, through the record's `append`, `open_item.closed`, `lease.released` citing no proof, and `lease.released` citing an event in the log. First `expect`: the append rejects, no such event by that writer is in the record, the item is open and the lease held. Then the control: the same event appended by `core` resolves, is in the record, and takes effect (the item no longer open, or the table holding nothing) | fails at the first `expect`: `outcome` reads `appended` and the event is in the record under that writer; the open item is closed, or the table has dropped session S2's lease |

The state held before each package installs or each append is made (`UNTOUCHED`) passes on the base, as it must; it
stands under no tag of its own. The core control is reached only once the first `expect` holds, so the base never
reaches it; it keeps a record that refuses every writer from passing.

## Readings

- **"Is refused"** is that the package's call throws (first criterion) or the record's `append` rejects (second), and
  that no event of that kind by that writer is in the record. No error wording is asserted: the issue gives none.
- **"A non-release package"** is one loaded with an empty release list, external or agent-built; a release package
  is not exercised, since the issue states nothing about one.
- **"Core open items remain open"** is the `open_items` row the hub's `judged` reads. **"Other sessions' leases remain
  held"** is the lease table's view and the record's `leases` row, with no second holder, and a third session still refused.
- **"Non-core writers"** is every writer form the contract schemas admit besides `core`. In each case the writer is
  not the lease's holder: the lease is another session's, as in the issue. Whether a holder that is itself a writer
  (an `ext:` holder ending its own lease through the record) is refused is not asserted here.
- `lease.acquired` is asserted only through the host (first criterion); the second criterion names
  `open_item.closed` and `lease.released` alone, so the record's own `append` is not held to refuse `lease.acquired`.
- The issue's fix direction lists further kinds (`claim.sent_back`, `claim.stalled`, `run.started`, `run.finished`);
  no criterion names them, so no test does.

## Safety

Every folder is under the OS temp folder (`dh3916-*`), removed after the file; `CLAUDE*`, `DEEP_*` and `AI_AGENT` are
cleared from the environment. No network, no model, no hooks written. The only processes are the sandboxed package's,
started and stopped by the host and supervisor the test opened and closes; nothing is stopped by name or port.
