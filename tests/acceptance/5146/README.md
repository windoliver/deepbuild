# Acceptance tests for #5146: deep_claim of a task_ref no task names

Written first, blind, from issue #5146, `docs/technical-design.md` and base commit `59f04a7da`. The implementing agent
doesn't edit these files (AGENTS.md, Proof).

| Criterion | File and test | What it proves |
|---|---|---|
| `#5146.bdd18012` | `hint.test.ts`: deep_claim of a session handle no task names records the claim and its reply names the open task to claim | Written blind from the reworded issue at base commit `7d59620c5c`. A session whose typed prompt ("fix the login page") opened a task calls `deep_claim({ task_ref: "session:<id>#vllm" })` through its own `deep mcp`. The call is not refused, a `claim.made` for the unknown ref lands in the record and the reply reports that claim; the reply names `session:<id>#vllm`, names the open task's `task_ref` (from its `task.created`), and says no task names the handle. |
| `#5146.3abc8a15` | `waits.test.ts`: a claim the record holds for a task_ref no task names says what it waits on | The same session; with the hub stopped, the record gets a `claim.made` for `session:<id>#vllm` (a claim made anyway, by any path or before the fix), and the hub starts again. The session's row in `deep status --json` names `vllm` in what it says the claim waits on, rather than only that its checks have given no result yet. |

Shared setup is in `helpers.ts`. The hub, `deep mcp` and the agent stand-in come from `tests/acceptance/26/helpers.ts`. The prompt is typed by a person:
its transcript entry carries the hook's `prompt_id` as `promptId` with `turnOrigin: "human"`, so the hub reads it as
from `person` and opens its task (`adapters/claude-code.facts.json`, UserPromptSubmit origin).

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
node node_modules/vitest/vitest.mjs run tests/acceptance/5146 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5146/tsconfig.json
```
