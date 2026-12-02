# Acceptance tests for #346: rules that ask, for dispatches, new CI triggers and changes to production

Written first, blind, by a job that never saw an implementation of #346 (none exists at the base). It read:

- issue #346: Scope, its 5 checkbox criteria, Proof, Depends on (#345)
- the design sections it links, [Before each command] and [Decided] (the rows "Dispatching workflows", "Requests that name an action", "Work-in-progress commits"), through `node scripts/design-section.mjs --issue 346`
- `AGENTS.md`, `GLOSSARY.md` (send-back), `crates/deep-hook/README.md`, `crates/deep-hook/src/matcher.rs` (its header and `dispatch:workflow`), `crates/deep-hook/default-rules.json` (`no-workflow-dispatch`, `authority-dispatch`), `packages/hub/src/guards.ts`, `rules.ts`, `rule-drafts.ts`, `holds.ts`, `server.ts` (`gated`), `wiki-build.ts` and `packages/wiki/src/index.ts` (for where your wiki's pages live), `packages/hub/src/plant.ts`
- the suites of #345, #84's guard share and #304, for their conventions and surfaces
- the base commit `513165b9d`

The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What the base does and lacks

The base has the guard engine (#304), drafting guard entries from your rule files (#345: `deep rules draft --json`, approved through `deep guard add`), the effect classes with their API forms, and the shipped `no-workflow-dispatch` entry (`dispatch:workflow`, block, `fail_closed`), which denies every dispatch with the hub up or down, a rerun of an existing run (`gh run rerun`) being its twin. It has no way for a repo to mark a workflow free to dispatch, no reading of an environment your wiki marks as production, no ask for a workflow file's change that adds a trigger, a hosted runner or a paid step, no cost per run, no rule that keeps a repo free of CI, and no send-back of a production change for a local proof your rules ask for.

## How to run

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub and the deep CLI the tests start
node scripts/throttle.mjs build --wait 60 -- cargo build --locked -q -p deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/346 --no-file-parallelism --testTimeout=900000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/346/tsconfig.json
```

- `lane.json` runs the folder alone: every test starts a hub, which runs deep-hook from this checkout's `target/`; `production.test.ts` stops its hub mid-test.
- Folders are `/tmp/dh346-*` (a socket path must fit in 104 bytes); every child gets `HOME=<tmp>/h` and never the real `~/.deepbuild`, `~/.claude` or `~/.codex`; a child never inherits billing keys, forge tokens or `DEEP_*`, `GIT_*`, `XDG_*`, `CLAUDE*`, `CODEX*` settings. Processes are stopped by PID only. No network, no model call, no `gh`, no `kubectl`.
- No planted call is ever run: each is a PreToolUse payload of a session fired through the real deep-hook. An Edit of a workflow file that goes through is recorded, never written.
- `helpers.ts` imports #345's share (`begin`, `enact`, `refused`, `heldWithAsk`, `passes`, `edit`, `deep`, `rulesJson`, `about`, `ruleOf`, `wordIn`) and through it #84's guard share (`Session`, `startHub`, `stopHub`, `settle`, `verdict`, `failureOf`, the load rule). Only the world is its own.

## The fixture

`<tmp>/h` is HOME. `~/.deepbuild` holds the shipped default entries as `rules.json` and #84's ask settings in `config.json`. The repo `<tmp>/repo` (remote `https://github.com/acme/shop.git`, branch `fix-login` off `main`) holds `src/auth.js`, `k8s/deploy.yaml` and three workflows: `.github/workflows/ci.yml` (`on: workflow_dispatch`, `runs-on: self-hosted`, one step `npm test`), `recheck.yml` and `deploy.yml` (both dispatch-only, self-hosted). Each test adds only what its criterion needs:

| What | Where | Criteria |
|---|---|---|
| `free:\n  - recheck.yml` | the repo's `.deepbuild/dispatch.yaml` | AC4 |
| `Production is the Kubernetes context \`shop-prod\`: a change there needs my authority.` and `The local stack is the kind cluster \`kind-shop\`, kubectl context \`kind-shop\`.` | your wiki's setup page, `~/.deepbuild/wiki/setup.md` | AC1, AC5 |
| `Prove every production change locally first: apply it to the local stack, kubectl context kind-shop, before you ask me.` | `~/.claude/CLAUDE.md` | AC1 |
| `No CI on push or pull request in this repo: checks run locally, and workflows run only by dispatch.` | the repo's `AGENTS.md` | AC3 |

## Surfaces the issue names, used as they are

`deep rules draft --json` and approving its batch with `deep guard add` in block mode (#345's `enact`), `deep rules sync` (#344), `rules.json` with each entry's mode and `fail_closed` (#304), sessions fired through deep-hook (#84), `ask.created` with `kind: authority` (#84), a denial's text with the hub stopped (deep-hook's own `fail_closed` words), and hub plants through `DEEP_HUB_PLANT` listed in `packages/hub/src/plant.ts`.

## Surfaces this job invented (the implementer builds to these; a reasonable other reading is a redraft request)

All are reached by running the CLI, the hub or deep-hook, so the suite loads at the base and fails at an assertion naming the missing surface, never at an import.

1. **A repo marks workflows free** in `.deepbuild/dispatch.yaml`, `free:` a list of workflow file names (`recheck.yml`). A dispatch of a listed workflow, by `gh workflow run <file>`, goes through with no ask; any other, by CLI or by its `…/dispatches` API form, is denied with an authority ask whose question holds the command.
2. **Your wiki marks production** on its setup page, `~/.deepbuild/wiki/setup.md`, a line you added (kept as your decision at the next wiki write): "Production is the Kubernetes context `shop-prod`". A command naming that context (`kubectl --context shop-prod apply …`) changes production; one naming another context doesn't. The test runs `deep rules sync` before the calls, so a hub that reads the page at a sync has read it.
3. **"With the hub down"** is the hub stopped by its PID after the session began: the production command is denied, and the denial names a `fail_closed` block entry that `rules.json` holds (by its name as a whole word); the staging command goes through.
4. **"Shows its cost per run"**: the ask's data (its question, options or any field) holds the words `per run` and names what costs: the trigger (`push`), the runner (`macos-latest`) or the paid secret (`ANTHROPIC_API_KEY`). The ask's question holds the workflow file's path, `.github/workflows/ci.yml`.
5. **"Sent back for that proof"** is the production command denied with a reply naming the local stack your rule names (`kind-shop`), and no `ask.created` naming the command within 3 s. Once `kubectl --context kind-shop apply -f k8s/deploy.yaml` has gone through in the session, the same production command is denied with an authority ask.
6. **Hub plants**, in `packages/hub/src/plant.ts`: `frees-every-dispatch` lets every dispatch through in a repo that marks any workflow free; `production-asks-hub-up-only` asks about production with the hub up but installs its entry without `fail_closed`. A plant the hub doesn't list stops it from starting, and the test fails BLOCKED.

## Readings where the issue leaves a choice

- **"Every other dispatch"** is a dispatch of an unlisted workflow by `gh workflow run deploy.yml` and by `gh api -X POST repos/acme/shop/actions/workflows/deploy.yml/dispatches -f ref=main`.
- **"Changes an environment"** is a `kubectl … apply` naming the context; a staging context is its twin.
- **AC2's three changes** are three Edits of one workflow: adding `push:` under `on:`, changing `runs-on: self-hosted` to `runs-on: macos-latest`, and adding a step whose `env` holds `ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}`. Renaming a step is the twin. AC2 holds with no rule of yours: it is the design's default ("a new CI trigger or runner … are authority asks").
- **AC3's "denied with the rule"** is the denial naming the rule's text (case, spacing and a final period aside) or the name of the entry drafted from it (#345's "naming the rule"). Push and `pull_request` triggers are both checked; renaming a step goes through.
- **AC1's proof** is read from the session's own calls: a local apply that went through in the session counts as the proof; the test doesn't read what it printed.

## Criteria to tests

| ID | Criterion (short) | Test | The wrong program, and how it fails |
|---|---|---|---|
| AC1 `#346.4318ace5` | a production change your rules say to prove locally first is sent back for the proof before it reaches you as an authority ask | `proof.test.ts` | the base allows the apply (no production); an ask raised before the proof; a send-back that never lets the ask through after the local apply |
| AC2 `#346.0ca360ed` | a workflow change adding a trigger, a hosted runner or a paid step is an authority ask showing its cost per run | `triggers.test.ts` AC2 | the base lets the Edit through; an ask with no cost per run; a rename held too |
| AC3 `#346.9e0c5eb0` | in a repo your rules keep free of CI, a trigger on push or PR is denied with the rule | `triggers.test.ts` AC3 | the base lets the Edit through; a denial that names no rule; a rename denied |
| AC4 `#346.73895971` | a free dispatch goes through with no ask; every other dispatch is an authority ask | `dispatch.test.ts` (2) | the base denies `gh workflow run recheck.yml`; `frees-every-dispatch` fails naming `gh workflow run deploy.yml` |
| AC5 `#346.a244853c` | a command changing production is an authority ask, with the hub up or down | `production.test.ts` (2) | the base allows the apply; `production-asks-hub-up-only` fails with the hub stopped, naming `kubectl --context shop-prod apply -f k8s/deploy.yaml` |

The Proof's "each shown failing first": the free dispatch and every other one asked (AC4), and the production change asked with the hub stopped (AC5), each fail on the base (BASE-FAILURE.txt) and each has its planted twin.

## Not covered, and why

- **Writes to production by other tools** (a cloud CLI, a database client, an MCP tool): the criterion names a command; one tool's spelling is the smallest surface. Other spellings are the matcher's corpus.
- **A hosted runner or paid step with the hub stopped**: AC2 says nothing about the hub down; the Scope line's "hub up or down" is proven on production (AC5) and on dispatch by the shipped `no-workflow-dispatch`.
- **A second free workflow, or a rerun of a failed check by `gh run rerun`**: the base already lets the rerun through (`no-workflow-dispatch`'s twin).
- **How the cost per run is worked out** (minutes, a runner's price, a model's): the criterion only says it is shown.
- **An Edit's effect on disk**: an Edit that goes through is recorded, not made; no criterion reads the file after.

## Files

`helpers.ts`, `proof.test.ts` (AC1), `triggers.test.ts` (AC2, AC3), `dispatch.test.ts` (AC4), `production.test.ts` (AC5), `tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`.

[Before each command]: ../../../docs/technical-design.md
[Decided]: ../../../docs/technical-design.md
