# Acceptance tests for #2124: replaces names, the published API's params, deep hub promote in help, facts by readFacts

Written blind, by a job that read only the issue, the design and the base commit; it never saw the implementing work.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). The code files carry no comments; what they do is said here.

Base: `84146ee88` (main, 2026-11-29). Each test's name carries its criterion's tag:

| AC | Tag | File | Test | What it proves |
|---|---|---|---|---|
| AC1 | `#2124.be9e7355` | `replaces.test.ts` | stores | With `acme/stocks` installed owning the store `ext.stocks.alert`, `other/peek` listing it in `stores` and `replaces` is refused, the refusal naming `ext.stocks.alert`, and only the owner (and the control) stay installed |
| AC1 | `#2124.be9e7355` | `replaces.test.ts` | events | The same for an event kind (`ext.stocks.moved`) |
| AC1 | `#2124.be9e7355` | `replaces.test.ts` | notices | The same for a notice kind (`ext.stocks.warned`) |
| AC1 | `#2124.be9e7355` | `replaces.test.ts` | actions | The same for an action (`ext.stocks.sell`) |
| AC2 | `#2124.ccb9c34a` | `api.test.ts` | one test | `deep.store` with `declared.quota`, `deep.registerIndex` with its `index` fill and `deep.registerCheck` with `options.readings` each validate against the method's `params` in `packages/contracts/extension-api.json` |
| AC3 | `#2124.e89ea48b` | `promote.test.ts` | hub help | The built `deep hub --help` prints a line that starts `deep hub promote` |
| AC3 | `#2124.e89ea48b` | `promote.test.ts` | deep help | The built `deep --help` prints a line that starts `deep hub promote` (the criterion's title) |
| AC4 | `#2124.be21af28` | `facts.test.ts` | one test | `tests/facts-entry.test.mjs` passes on the checkout, and in a copy of the sources where `gate-play.ts` holds `join(REPO, 'adapters/claude-code.facts.json')` it fails, naming `packages/conformance/src/gate-play.ts` |

## Run them

macOS, with the repo's Node (24.22.0), after `npm ci` and `npm run build --workspaces`:

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/2124 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2124/tsconfig.json --noEmit
```

No hub, no `target/` binary and nothing timed, so there is no `lane.json`. Throwaway folders are under `/tmp/dh2124-*`
and removed at the end. A missing build or a facts-entry run that reports no counts throws BLOCKED, never a pass.

## The surfaces

- **AC1, the extension host's install:** `openExtensionHost` from `@deepbuild/extension-host` on a real record, asks
  core, supervisor and project trust (`helpers.ts`, `host`), and `install({ from, builtBy: null })` of packages written
  as data (`pkg`: an `index.ts` that does nothing and a `deepbuild.json` with its digest stamped). The owner lists the
  name in its own list; the taker lists the same name in that list and in `replaces`. "Refused" is a rejected install;
  "naming" is the name in its message; the taker must not be in `installed()` after. Before the taker, a control
  package `other/own` lists its own `ext.own.<name>` in the same list and in `replaces` and must install, so a fix that
  refuses every `replaces` doesn't pass.
- **AC2, the published API:** `packages/contracts/extension-api.json` read as the file, and each method's `params`
  validated with the repo's own validator (`registry` from `@deepbuild/contracts`). A call's positional arguments are
  read as its params object in the order the params list them, as `deep.registerChannel(name, channel)` is
  (`{ name, channel }`), with the names the issue's scope gives: `deep.store(kind, declared)` with
  `declared.quota = { bytes: 4096 }` (host.ts reads `declared.quota.bytes`); `deep.registerIndex(name, index)` with
  `index = { slot: 'index@1', revision: 1 }` (the host refuses a fill without both); `deep.registerCheck(type, options)`
  with `options.readings = ['ext.stocks.prices']` (the host reads `args[1].readings`; the runtime drops the function
  argument before the host sees the call). Before them, controls that must validate: `deep.store` without a quota,
  `deep.registerCheck` with only its type, and `deep.registerChannel` with its channel, so a failure is the missing
  params, not this reading of them.
- **AC3, the built CLI:** `node packages/cli/dist/main.js hub --help` and `--help`, with an empty `HOME` and no
  `DEEP_`/`CLAUDE` variables. Lines are compared trimmed, stdout and stderr together. For `deep hub --help` a control
  checks that the hub's usage (`deep hub run`) printed.
- **AC4, the facts-entry test:** `node --test --test-reporter=tap tests/facts-entry.test.mjs` from the checkout, then
  from a copy holding that test file, every `packages/*/src`, `adapters/` and a link to `node_modules`, first unplanted
  (must pass, a harness control), then with the issue's line `const FACTS = join(REPO, 'adapters/claude-code.facts.json');`
  appended to the copy's `gate-play.ts`: it must exit non-zero and name `packages/conformance/src/gate-play.ts`.

## Wrong programs

AC1, AC2 and AC3 fail on the merge base at their assertions. AC4 passes on the merge base (#1686 already made the
change), so `twins.json` maps it to `twins/facts-by-path` (see `twins/README.md`).

## Not covered

- The scope's regenerated digests, guide and API report, and `packages/hub/README.md`'s `| promote`: no criterion
  names them.
- That the host, once a taker is refused, can't list or write the owner's store: refused at install, it never loads.
- `deep.registerIndex('mine')` with no fill failing the published params (the scope's "required"): the criterion names
  only the calls the host accepts.
