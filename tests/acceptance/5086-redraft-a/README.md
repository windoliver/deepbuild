# #5086 acceptance, blind redraft a

Written blind from issue #5086, AGENTS.md and the code at origin/main 38fdb42f5 (`packages/hub/src/jobs.ts`,
`packages/hub/src/tools.ts`, `packages/extension-host/src/host.ts` and `job-kinds.ts`, `packages/jobs/asset-tools/index.ts`),
with `tests/acceptance/5130` and `tests/acceptance/1832/README.md` read for form only. `node scripts/design-section.mjs
--issue 5086` printed no section: the issue is closed and links none.

## Criterion

`#5086.0fba8e28`: with asset-tools installed, the listing names navigate's `links.drop.fall`, `tags` and `shapes` with
their types, read from the installed params schema; a planted hub that lists a hand-written copy fails when the schema
gains a field.

`ac1-kind-params.test.ts` starts two real hubs (`deep hub run`) in temp homes and talks to each through `deep mcp`.

- One installs `packages/jobs/asset-tools` as it is. `deep_job` `{op: "list"}` must give navigate's `links.drop.fall`,
  `tags` and `shapes` the types that the installed copy's navigate params schema gives them. The test reads that schema
  by loading the installed folder's `index.ts`, the folder the hub's `installed.json` names, with a stand-in that records
  each `registerJob`. The whole listed schema must equal the installed one.
- The other installs a copy of asset-tools whose navigate params schema gains one field. The field's name is derived
  from the schema itself (`grown`, or `grown_<n>` when that is taken), and its type is `string`. The copy's
  `index.ts` wraps the original, which is renamed `base.ts`, and adds the field to the `registerJob('navigate')`
  schema; its digest is recomputed. The listing must name the new field with its type and equal the grown installed
  schema.

## Twin

`twins/hand-written-navigate-params/lines.json` edits `packages/hub/src/jobs.ts` so `Jobs.list()` gives navigate a
hand-written JSON copy of today's navigate params schema in place of the installed one. The first hub still passes
because the copy matches today's schema. The grown hub fails at
`deep_job list names the field grown … the installed navigate params schema gained, with its type`.

## Running

`lane.json` runs the suite alone: two hubs each install asset-tools, and its tools qualify in the sandbox. The test
needs `packages/cli/dist/main.js`, which `npm run build --workspaces` builds.
