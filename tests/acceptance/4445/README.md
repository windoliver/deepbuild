# Acceptance tests for #4445: native JSON objects, deep_show mint and dry run, deep://llms.txt

Written first, blind, by a job that saw only issue #4445, the design and base commit `1c55869618` (main). No
implementation existed or was looked for. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4445 as GitHub returns it on December 10, 2026: its evidence-status note (its figures are estimates from an old
  checkout), the owner's "Narrowed 2026-12-10" note (the lean start list, the short core `SKILL.md` and their 2,000-token
  budget moved to #5284), its four acceptance criteria, and its one comment.
- The design: `node scripts/design-section.mjs --issue 4445 --all` (How it installs, "For an outside agent", and the
  Decided table's "Agent tools for scenes" row), the epic #4443 for context, and #4411 (closed: `deep://examples/<family>`).
  AGENTS.md and GLOSSARY.md.
- At the base, for surfaces only: `packages/hub/src/mcp.ts` (`initialize`, `resources/list`, `resources/read`,
  `tools/call`), `packages/hub/src/tools.ts` (`SCHEMAS`, `checkArguments`), `packages/hub/src/examples.ts`,
  `packages/hub/src/canvas.ts` (`showCall`), `packages/hub/src/hub-canvas.ts` (`show`),
  `packages/hub/src/mcp-operations.ts` (`mcpCall`), `scripts/skill.mjs`, `skills/deepbuild/SKILL.md`, `formal/tla/`
  (README and `AgentEndToEndClosure`), `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (twins), and
  the suites `4446`, `4411`, `26`, `2897` and `806`.

## The tests

| Criterion | File | Test |
|---|---|---|
| `#4445.2b0a4a05` | `model.test.ts` | TLC checks `formal/tla/AgentToolDiscoverability.tla` with its `.cfg`, whose INVARIANTS name `CanMintNewDocWithoutPreMint` and `AcceptsNativeJsonObjects`, and finds no error; a planted model whose `deep_show` refuses a native object document fails it on `AcceptsNativeJsonObjects` (inline twin) |
| `#4445.30c613aa` | `show.test.ts` | `deep_show` with `doc: null` and a native object `document` mints a 26-character doc and presents with no issues, and the doc takes its next revision; `dry_run: true` returns the unknown field's issue and makes no revision; a string-encoded `document` still presents as the minted doc's next revision |
| `#4445.a7e6f6f3` | `llms.test.ts` | `resources/list` lists `deep://llms.txt`; read in a backend repo it names every check its `done.yaml` names and `deep_status`, `deep_claim`, `deep_run` in that order, in at most 500 tokens |
| `#4445.15324ea1` | `llms.test.ts`, `show.test.ts` | `deep://llms.txt` points at `deep://examples/` and names every starter family; no URI is listed twice and no resource but `deep://examples/<family>` holds a starter document; the planted `tools.ts` refusing native objects fails the mint test, which carries this tag too |

Tokens are gpt-tokenizer 4.0.0's o200k_base, as #2897 counts them.

## What the tests assume (no name in the issue or design says otherwise)

- **The session** is a fresh `HOME`, a git worktree holding `src/payments.mjs` and a `.deepbuild/done.yaml` with four
  command checks (`unit`, `lint`, and two named `migrations_q…` and `api_contract_q…` at random) and no stack, trusted
  before the hub starts (as #4446 does), a real hub, the test process bound as a Claude Code session there by its
  SessionStart, UserPromptSubmit and PreToolUse hooks (sent through #26's hook stand-in), and a `deep mcp` the test
  process starts in the worktree, initialized as Claude Code at the newest version its facts list, so its `deep_show`
  calls draw in that session's layer.
- **The minted doc** comes back as the reply's `doc`, matching the pattern `deep_show` takes today, `^[0-9A-Za-z]{26}$`.
  A revision's number is the reply's `rev`, as the canvas core answers it today; "presents cleanly" is `outcome:
  "presented"` with `issues: []`. A dry run answers `issues`, the field `deep_show` answers them in today; its issue for an
  item's unknown field `unplanned_field` names that field. "Without advancing `rev`": after two dry runs the next real
  draw is the minted revision plus one.
- **The happy path** in `deep://llms.txt` names `deep_status`, then `deep_claim`, then `deep_run`, the order the skill
  states ("Begin each task with deep_status", "declare your claim …, then run the checks").
- **Active packs** are not asserted: neither the issue nor the design says which packs are active in a backend repo's
  session or where a test would read them, so that part of `#4445.a7e6f6f3` is open to the implementer's proof.
- **Composes with #4411** is: `deep://llms.txt` holds `deep://examples/` and every family name `resources/list` lists
  under it, and no other listed resource's text, `deep://llms.txt`'s and any `deep://guides/<name>`'s included, contains a
  starter document's text.

## Twins

`twins.json` maps each criterion to line twins under `twins/<name>/lines.json`. No implementation existed, so each twin
`find`s a line that exists at the base and is likely to survive, in a file the issue names; the implementer's tree
decides whether each applies. Each was checked to apply at the base and type-checked there.

| Twin | File | Wrong program | Fails |
|---|---|---|---|
| `refuses-native-objects` | `packages/hub/src/tools.ts` (`checkArguments`) | an object-valued `document`, `patch`, `params` or `input` refused | the mint test |
| `doc-null-refused` | `packages/hub/src/tools.ts` (`checkArguments`) | `deep_show` with a null or missing `doc` refused | the three `deep_show` tests |
| `refuses-string-document` | `packages/hub/src/tools.ts` (`checkArguments`) | a string `document` refused | the legacy test |
| `dry-run-draws` | `packages/hub/src/canvas.ts` (`showCall`) | `dry_run` and `check` dropped, so a dry run draws | the dry-run test |
| `llms-over-budget` | `packages/hub/src/mcp.ts` (`write`) | about 900 tokens added to `deep://llms.txt` | the llms test |
| `llms-not-tailored` | `packages/hub/src/mcp.ts` (`write`) | `deep://llms.txt` replaced by a fixed text naming no check | the llms test |
| `llms-without-examples` | `packages/hub/src/mcp.ts` (`write`) | `deep://examples/` taken out of `deep://llms.txt` | the composition test |
| `lists-examples-twice` | `packages/hub/src/mcp.ts` (`write`) | a starter listed twice in `resources/list` | the composition test |

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_TARGET_DIR=$PWD/target scripts/lease cargo build --locked -p deep-hook
CARGO_TARGET_DIR=$PWD/target scripts/lease cargo build --locked -p deep-evidence
CARGO_TARGET_DIR=$PWD/target scripts/lease cargo build --locked --bin deep-show
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/4445 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4445/tsconfig.json
```

From the checkout's root with Node 24.22 and git. With no Java or no `tla2tools.jar` the TLC tests fail `BLOCKED:`,
never pass. Each hub test makes its folders under `/tmp/dh26-*`, runs every process with `HOME` there and stops only
the processes it started, by PID. `BASE-FAILURE.txt` holds the run at the base.
