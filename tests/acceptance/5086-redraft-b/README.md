# #5086, blind redraft b: deep_job list carries each job kind's installed params schema

## What was read

- Issue #5086 (`gh issue view 5086`). Its body links no design section: `node scripts/design-section.mjs --issue 5086`
  prints none, as the issue is closed.
- AGENTS.md; `tests/acceptance/1832/README.md` for the twin line form; `tests/acceptance/3569/` for the form of a suite
  that starts a real hub, installs `packages/jobs/asset-tools` with `deep install` and calls `deep_job` over `deep mcp`.
- Code at the base: `packages/jobs/asset-tools/index.ts` (navigate's params schema), `packages/hub/src/jobs.ts`
  (`deep_job` op `list`), `packages/extension-host/src/host.ts` (install folder and `installed.json`).

## The criterion

`#5086.0fba8e28`: with asset-tools installed, the listing names navigate's `links.drop.fall`, `tags` and `shapes` with
their types, read from the installed params schema; a planted hub that lists a hand-written copy fails when the schema
gains a field.

## How each test maps to it

- `listing.test.ts`: a real hub, `deep install packages/jobs/asset-tools`, then `deep_job {op: list}` through `deep mcp`.
  "The installed params schema" is read by importing the `index.ts` of the folder `installed.json` names for
  `deepbuild/asset-tools` with a recording `deep`, and taking what it passes to `registerJob('navigate', …)`. The test
  asserts the listed `links.drop.fall`, `tags` and `shapes` each carry that schema's type, and that navigate's listed
  params equal that schema.
- `gained-field.test.ts`: the same, on a copy of asset-tools whose `index.ts` is wrapped so navigate's params schema
  gains one new top-level field, `gained_<random hex>` of type `integer`, added to whatever the schema holds when the
  package registers it. The test checks the installed copy's schema holds the field, then asserts the listing names it
  as `integer` and equals the installed schema.

## The planted twin

`twins/hand-written-copy/lines.json` makes `deep_job`'s list answer navigate's params with a hand-written copy of the
schema as it stands at the base, and every other kind with its own. `listing.test.ts` still passes on it (the copy is
right today); `gained-field.test.ts` fails at the assertion on the gained field's listed type, which is the criterion's
"fails when the schema gains a field".

## Running

`node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5086-redraft-b/` after
`npm run build --workspaces`. Each test starts its own hub, so the files may run beside each other; `deep-hook` is
built first through `scripts/throttle.mjs build` and `scripts/lease`. Run it with Node 24.22 or newer first on `PATH`.
