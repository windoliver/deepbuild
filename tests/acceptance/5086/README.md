# Acceptance tests for #5086: deep_job's list names each job kind's params

Written first, blind, from issue #5086 (criterion `#5086.0fba8e28`), the design sections on the `deep_job` tool, the
Extension API's `deep.registerJob` and `deep.registerJobTool` and the Asset job, `AGENTS.md` and base commit
`1dd40ad06`, by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull
request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

Both test names start `AC1 #5086.0fba8e28`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed.

## What was read

- The issue; `docs/technical-design.md` on `deep_job`, `deep.registerJob`, `deep.registerJobTool` and the job slot.
- At the base, for surfaces and conventions only: `packages/hub/src/jobs.ts` (`list()`: kinds with their tools, no
  params), `packages/hub/src/tools.ts` (deep_job's `op: list`), `packages/extension-host/src/job-kinds.ts` (a kind's
  `schema.params`), `packages/jobs/asset-tools/index.ts` (navigate's params schema, registered by `deep.registerJob`)
  and `tests/acceptance/1915` (a real hub with asset-tools installed), whose helpers were copied and cut down, never
  imported.

## The surface under test

- A real hub (`deep hub run` in a temp home), `deep install <folder>`, then `deep_job {op: "list"}` through `deep mcp`.
- The entry `kinds[i]` with `kind: "navigate"` carries `params` *(chosen)*: the kind's params schema as JSON Schema,
  as the installed package registers it with `deep.registerJob`. A field's type at a dotted path is read by walking
  `properties`: `links.drop.fall` is `params.properties.links.properties.drop.properties.fall.type`.
- The expected types are never typed by hand: the test runs the installed folder's `index.ts` default export with a
  recorder for `deep.registerJob` and reads navigate's `schema.params` the same way. At the base they are `number`,
  `object` and `boolean`.

## Tests

| Test | What |
|---|---|
| `…navigate's listed params name links.drop.fall, tags and shapes with the installed schema's types` | asset-tools as it is |
| `…a copy of asset-tools whose navigate params gain a field is listed with that field and its type` | a temp copy of asset-tools whose navigate params gain `gained: {type: integer}` after `shapes`, its manifest digest rewritten with `packageDigest`, installed into a second hub; the listing must name the gained field with the copy's type. A hub listing a hand-written copy of the params fails it. |

Each test starts its own hub; `lane.json` runs the folder alone (the sandbox log stream, as #1915's does).

## Run them

```sh
export PATH=<a Node 24.22.0 or newer>/bin:$PATH   # deep refuses an older Node
npm ci
npm run build --workspaces --if-present
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build -- cargo build --locked -p deep-hook
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/5086
```

Nothing missing passes: if the hub doesn't start, the package doesn't install or deep-hook isn't built, a test fails
with a line starting `BLOCKED:`.
