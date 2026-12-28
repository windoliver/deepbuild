# Acceptance tests for #5323: a send's host is granted from its first refusal, on the trusted path

Written blind, by a job that saw only issue #5323, the design section it links and the base commit `ded4ab3592`,
never an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to this
job's blind redraft (design: Dogfooding).

## What was read

- `gh issue view 5323`: what happens now, the scope and its four acceptance criteria.
- `docs/technical-design.md`, Threats to checks, approvals and the machine, the Malicious extensions row: grants "are
  approved once on the trusted path, from the denial itself".
- `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces only: `packages/extension-host/src/sends.ts` (`Sends.send`, its host check, the
  `action.send` authority ask a send no standing rule covers raises), `host.ts` (`install`, `grantStillValid`),
  `host-api.ts`, `plants.ts`; `packages/hub/src/trusted-actions.ts` (`install`, which calls the extension host's
  `install` with `{ from, builtBy: null, digest }` and a grant only for the hosts a package's library sources name),
  `packages/hub/src/plant.ts`, `core.ts` (which extension-host plants the hub passes on); `packages/asks`
  (`answer`, `card`, `inbox`, `ask.created`); `packages/hub/test/install.test.ts`; suite `365/` (its world, its
  providers and its brief package's send action), for conventions.

## How to run

With the repo's Node (24.22.0) first on `PATH`, after `npm ci` and `npm run build --workspaces`:

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/5323 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5323/tsconfig.json
```

The extension runs as a sandboxed process the supervisor starts, so the shell must be one that may start the platform
sandbox. `lane.json` runs the folder alone.

## The world

- The surface is the extension host's public entry, `packages/extension-host/src/index.ts`, on a real record, asks
  core, supervisor and project trust (`helpers.ts`, `openWorld`). The issue names `deep install`, `deep.send` in
  `sends.ts` and an ask on the trusted path; the hub's `deep install` reaches outside hosts only through DNS, so the
  mail provider can be stood in for only through the extension host's `http` seam. "Installed with a plain `deep
  install`" is read as what the hub's install does for a package with no library source: the host's `install` with
  `builtBy: null`, the package's digest and no grant, then `check` and `load` (`installPlainly`).
- `fixtures/stocks` is the `stocks` package, `test/stocks@1.0.0`: its one action `ext.stocks.send_summary` (action
  names take no hyphen; the issue's `send-summary`), declared `send`, calls `deep.send` with kind `email` through
  `api.mail.example`, path `/send`, its key and recipient the call's input. `index.ts.fixture` loses its suffix on
  copy. `stocksPackage(n)` writes `copy.txt` holding `copy n`, so copy 2 is a changed copy with a new digest.
- `api.mail.example` is a local HTTP server on 127.0.0.1 (`mailProvider`) keeping every request it gets; the host's
  HTTP client routes that name to it and refuses every other name before any socket.
- A send also needs your standing send rule or your yes to its own `action.send` authority ask; that is not this
  issue's ask, so each world sets the rule "my stocks summary, to me" on the trusted path first. Every ask the tests
  count is an `ask.created` in the record whose data names `api.mail.example`.
- You answer on the trusted path through the asks core, as the app's connection (writer `app`), choosing the card's
  option whose decision is `allow` (yes) or `deny` (no).
- HOME and every folder are under `/tmp/dh5323-*`, removed after each file; `CLAUDE*`, `DEEP_*` and `AI_AGENT` are
  taken out of the environment. Nothing reaches the network.

## Readings

- "Raises one ask ... on the trusted path, naming the package, its version and the host": exactly one `ask.created`
  naming `api.mail.example`, its `may_answer` `trusted_path`, its data or card naming `test/stocks`, `1.0.0` and
  `api.mail.example`.
- "The next send goes out once": a second `send_summary` with the same key (the refused send isn't sent again on its
  own; the next run sends it) answers `done`, and the provider holds exactly one request.
- "Raises no new ask": no further `ask.created` naming the host, so an ask a saved decision answers at once still
  counts as a new ask.
- "A changed copy asks again": the same id and version with other bytes, installed plainly after the first copy's
  ask was answered, raises one new ask on its first send; tested after a no and after a yes.
- "Grants the host without the ask": before any answer, a refused send and the next one with the same key reach the
  provider with no request.

## Planted wrong programs

| Name | How it is selected | Criterion | What it fails naming |
|---|---|---|---|
| `grants-host-unasked`: an extension host that grants a send's host from its refusal with no ask and no answer of yours | the extension host's `plant` option, `openExtensionHost({ ..., plant: 'grants-host-unasked' })` (`openWorld({ plant })`) | AC4 | `api.mail.example was granted without your yes: the provider got <n> request(s) before any answer` |

The implementation adds the plant name to `packages/extension-host/src/plants.ts`; this suite only selects it.

## Tests by criterion

Criterion IDs are `criterionId` of each bullet (`scripts/proof-change.mjs`).

| | ID | File | Tests |
|---|---|---|---|
| AC1 | `#5323.146a1cb5` | `first-refusal.test.ts` | the first `send_summary` raises one trusted-path ask naming the package, its version and the host; after your yes the next send reaches the provider once |
| AC2 | `#5323.91920e2e` | `no-asked-once.test.ts` | after your no, a second `send_summary` is refused with no new ask and no request |
| AC3 | `#5323.b5a05f06` | `new-digest.test.ts` | after a no, the changed copy asks again; after a yes, the changed copy asks again before its send reaches the provider |
| AC4 | `#5323.d79e6ec4` | `granted-unasked.test.ts` | before any answer, two refused sends leave the provider with no request and an ask raised; the planted twin fails naming `api.mail.example` |

`BASE-FAILURE.txt` holds the base run. It has not run yet: two 30-minute waits got no test grant.
