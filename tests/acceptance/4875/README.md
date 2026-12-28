# Acceptance tests for #4875: a check runs npm under a Node whose npm lives outside its install

Written first, from issue #4875 (its scope, two acceptance criteria and proof line), the design section it links
(`docs/technical-design.md#sandbox-and-budgets`) and the base commit `c93388e15` ("Merge remote-tracking branch
'origin/main' into claude/4361-mac-gate-verdicts"), by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

`AGENTS.md`; `packages/checks-command/src/index.ts` (`NODE_BIN`, `TOOLS`, `tools()`, `NODE_INSTALL`, `installOf`,
`linkPrograms`, the run's `bin/` links and its `grant`); `packages/supervisor/src/seatbelt.ts` (the profile: the
grant's `read` paths, and the hub Node's own loaded libraries when the grant covers `process.execPath`);
`packages/checks-command/test/regressions.test.ts` (how a run is driven through the real supervisor, `npm test`
checkouts, the shared-bin-folder peek); `scripts/proof-runs.mjs` and `scripts/twins-lint.mjs` (twins as
`lines.json`); `tests/acceptance/4631/` and `3550/` for shape.

At the base the run's `bin/npm` links npm's real file, and the grant reads only `NODE_INSTALL`, the folder above the
hub Node's `bin/`. With npm's real file outside that folder, Seatbelt refuses to start it.

## The surface these tests drive

`runCommandCheck` from `@deepbuild/checks-command`'s built entry, on a real supervisor (`@deepbuild/supervisor`,
`@deepbuild/record`, `@deepbuild/asks`), in a hub process (`run-check.mjs`) started on a Node laid out like
Homebrew's, so the hub's `process.execPath` is that Node:

- `<tmp>/deep-4875-brew-*/Cellar/node/<version>/bin/node`: a clone of the Node running the tests (with its `lib/*.dylib`,
  where its install has them, as Homebrew's keg does).
- `<tmp>/deep-4875-brew-*/lib/node_modules/npm`: a clone of that Node's npm package; the keg's `bin/npm` and `bin/npx`
  link `npm-cli.js` and `npx-cli.js` there by absolute path, as Homebrew's do.
- `<tmp>/deep-4875-brew-*/lib/node_modules/neighbour/secret.txt`: a package beside npm in its folder's parent.

The check's checkout is a `node --test` project whose `package.json` test script is `node --test`; the check's
command is `npm test`.

Where the layout can't be made (not macOS, no npm beside the running Node, packages not built, the cloned Node can't
run its npm outside the sandbox) a test fails with `BLOCKED: …`, never passes or skips.

## The tests

- `ac1-npm-outside.test.ts` (`#4875.005d973d`): `npm test` with one passing test reads `passed`, one test run, no
  mask, and no "Operation not permitted" in its output. The merge base is its wrong program.
- `ac2-parent-unread.test.ts` (`#4875.c6cea80e`): the same run, with a second test that asserts reading the
  neighbour's `secret.txt` throws `EPERM`, reads `passed` with two tests run and no failure. Its planted wrong
  program is `twins/grants-the-parent` (`twins.json`): `installOf` gives the parent of a program's own install, so a
  run that reads npm's install reads all of `lib/node_modules`.

## Running

Build first (`npm ci`, then `npm run build --workspaces`); the hub loads the packages' `dist/`.

    node scripts/throttle.mjs test --wait 120 -- npx vitest run tests/acceptance/4875 --no-file-parallelism

`lane.json`: alone, as each file starts a supervisor, which reads the system's one sandbox log stream.
