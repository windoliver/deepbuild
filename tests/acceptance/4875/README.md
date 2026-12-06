# Acceptance tests for #4875: npm under a Node whose npm lives outside its install

Written first and blind, from issue #4875 and its design section (Sandbox and budgets), at base commit `c228d141b`,
by a job that saw no implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job.

## The layout

`helpers.ts`'s `homebrewLikeNode()` builds, in a temp folder, a prefix laid out as Homebrew lays out Node:

- `<prefix>/Cellar/node/<version>/bin/node`: an APFS clone (`cp -c`) of the Node running the tests, with any
  `.dylib` of its install's `lib` cloned beside it (Homebrew's Node links `libnode` by `@loader_path/../lib`);
- `<prefix>/lib/node_modules/npm`: a clone of that Node's npm package;
- `<prefix>/Cellar/node/<version>/bin/npm` and `npx`: absolute links to `npm-cli.js` and `npx-cli.js` there, as
  Homebrew's are, so npm's real file is outside Node's install (the keg);
- `<prefix>/lib/node_modules/other-tool` (a `package.json` and `secret.txt`) and `<prefix>/Cellar/node/0.0.1/secret.txt`:
  what a run must still not read.

`hub-run.ts` is the hub: started on that cloned Node (so its `process.execPath` is the keg's), through `ts-hooks.ts`,
it opens a record, asks and a real supervisor, as `packages/checks-command/test/regressions.test.ts` does, runs one
command check through `runCommandCheck`, and prints the run's outcome, test count, mask, failures and stdout.

## Criteria to tests

| ID | Test | What it asserts |
|---|---|---|
| AC1 `#4875.005d973d` | `AC1 #4875.005d973d under a Node whose npm's real file is outside its keg, …` | A checkout whose `package.json` runs `node --test` and whose one test passes: `npm test` under the cloned Node reads `passed` with 1 test run |
| AC2 `#4875.c6cea80e` | `AC2 #4875.c6cea80e reading "that folder's parent" as …` | Under the same Node, `npm test` of a checkout whose tests each assert that reading one file fails with `EPERM`: `other-tool/package.json` and `other-tool/secret.txt` beside npm's install, and `secret.txt` of another Node beside the keg. Passes with all 3 tests run |

**Reading of "that folder's parent".** The folder a fix newly lets a run read is npm's own install,
`<prefix>/lib/node_modules/npm`; its parent is `<prefix>/lib/node_modules`, which holds other global packages. Node's
install folder is the keg, whose parent `<prefix>/Cellar/node` holds other Nodes. The AC2 test covers both parents.

## Wrong programs

- AC1: the merge base, a fix's wrong program. `BASE-FAILURE.txt` holds its run.
- AC2: the planted twin `grants-npm-parent` (`twins/grants-npm-parent/lines.json`, tagged in `twins.json`): the run's
  read grant adds the parent of each hub tool's install folder (`dirname(dirname(dirname(real)))`, so
  `<prefix>/lib/node_modules` for npm). npm runs, so AC1 passes under it, and AC2 must fail on `other-tool`'s files.
  Its `find` is the base's grant line in `packages/checks-command/src/index.ts`; if the fix moves that line, the twin's
  `find` follows it, its `wrong` line keeping the parent grant.

## Run them

With the repo's Node (`.node-version`, 24.22) first on PATH:

```sh
npm ci && npm rebuild
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4875
node node_modules/typescript/bin/tsc -p tests/acceptance/4875/tsconfig.json
```

The hub needs `deep-evidence` and `deep-js-list` in `target/` and `packages/record/dist/fold.json`; without them the hub
stops or reads `evidence altered report` whatever its Node. macOS only: off macOS the tests fail `BLOCKED`, never pass. The lane is
in `lane.json`.

## Runs of this job

- At the base: both tests fail, `uncounted`, `evidence altered reads` (`reads: no trailer`), the run's stderr
  `…/bin/npm: Operation not permitted` (`BASE-FAILURE.txt`). AC2 fails there for AC1's reason: npm can't start.
- Under `grants-npm-parent`: AC1 passes, AC2 fails with each of its 3 tests `Missing expected exception`
  (`TWIN-FAILURE-grants-npm-parent.txt`).
- Under a trial grant of each hub tool's `installOf` (not kept): both pass. It shows the tests can pass; it is not the
  implementation.

## Not covered here

The issue's other proof, the gate kit's `masked-test-script` case on a Mac whose Node is Homebrew's, runs through the
kit, not this folder.
