# Acceptance tests for #1446, part A: real agents

Written blind, at the base `fe5c2e690bedc82f8401154dbf9e04985882cbdb`, by a job that saw only the issue, the design and
the base. No implementation of #1446 existed anywhere it could read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #1446: its body (its one comment is an outside suggestion, not a requirement).
- `node scripts/design-section.mjs --issue 1446`: Generation job (with its As built (#125)); Blocks for extensions
  that do real work (Source and reading, Secret, Runner); Blocks for work on your other machines (GPUs on hosts).
- The owner's surface brief for this job: the base's facts and the output contract (an image model as a manifest
  `models` row with `provider: "images@1"`, the route, its tools `<model name>@<package version>` on `drawing`,
  `made_by`, `job.ended` per call).
- For surfaces and harness only: `tests/acceptance/124/ac1-agents.live.test.ts` and `fixtures/mcp-record.sh` (real
  `claude -p` and `codex exec` sessions with `deep mcp` registered through a recording wrapper that stays the agent's
  direct child); `tests/acceptance/125/jobs/helpers.ts` (a real hub in a temp home with `deepbuild/meshgen` installed,
  `deep install`, deep_job over MCP, outputs read by hash from the evidence store); `tests/acceptance/1944/` (a
  package whose code calls `deep.registerModel(name, endpoint)` from `probe.json`); `tests/acceptance/1923/helpers.ts`
  (`outcomeOf`); `tests/acceptance/325/helpers.ts` (`childEnv`, `own`); `tests/acceptance/1915/fixtures/planted/atlas.mjs`
  (`encodePng`). All are imported or used read only; nothing of theirs is copied here.
- At the base, for call shapes only: `packages/hub/src/tools.ts` (deep_job's arguments), `packages/hub/src/jobs.ts`
  (deep_job's list), `packages/hub/src/mcp-operations.ts` (deep_job binds to a session but needs none),
  `packages/jobs/meshgen` (the `drawing` kind's params), `packages/contracts/schemas` (`job.ended@3`, `job.recorded@1`).

## Criteria and tests

| AC | ID | Criterion | Test (`ac1-agents.live.test.ts`) | Planted twins |
|---|---|---|---|---|
| 1 | `#1446.059cab05` | On a loopback fixture speaking the route, a `drawing` job from a real Claude Code session and one from a real Codex session each end with an asset by hash, its `made_by` filled and its bytes equal to the fixture's answer. Fixture answers count no plan usage beyond the agents' own calls | `AC1 #1446.059cab05 a real claude-code session's drawing job on pictures-a@1.0.0 ends done with frame.0 kept by hash, its bytes the fixture's answer, its made_by filled, and the fixture's answers counting no plan usage` | none named |
| 1 | `#1446.059cab05` | (same) | `AC1 #1446.059cab05 a real codex session's drawing job on pictures-a@1.0.0 ends done with frame.0 kept by hash, its bytes the fixture's answer, its made_by filled, and the fixture's answers counting no plan usage` | none named |

Criteria 2 to 8 are part J's (`tests/acceptance/1446/jobs/`), criterion 9 part B's (`tests/acceptance/1446/budget/`).

What each test holds, in order:

1. `deep-hook` built (1915's `deepHook`, cargo through `scripts/throttle.mjs build` and `scripts/lease` when
   `target/debug/deep-hook` is missing: the hub doesn't start without it). A real hub in a temp home with
   `deepbuild/meshgen` installed (125's `openWorld`), and the image model package
   installed with `deep install`; deep_job lists `pictures-a@1.0.0` for `drawing`. This comes first, so a hub
   without the image provider fails here and no session spends plan usage.
2. The agent's binary is on PATH and it can sign in, or the test fails `BLOCKED:` naming what's missing (Claude Code:
   `CLAUDE_CODE_OAUTH_TOKEN`; Codex: `CODEX_API_KEY` or `~/.codex/auth.json`, copied into the temp home), as 124's
   live test does. Never a pass.
3. One real session (`claude -p`, or `codex exec`) in the world's repo, with only `deep mcp` registered, through
   124's recording wrapper, is told to call deep_job once with `{op: "run", kind: "drawing", tool:
   "pictures-a@1.0.0", params: <JSON text of prompt, frames 1, size [64, 64], seed, steps 4>, inputs: []}`. Claude
   Code may use only `mcp__deep__deep_job`.
4. From the session's own deep_job reply (its receipt): a run of `drawing` on `pictures-a@1.0.0` ended `done`; the
   evidence store holds `frame.0`'s bytes under its SHA-256; those bytes are a picture the fixture answered, for the
   job's prompt, seed, size (`64x64`) and `num_inference_steps`; `frame.0`'s made_by is `{tool: "pictures-a",
   version: "1.0.0", input: {}, model: "dh1446-fixture-image", prompt: <the job's>, synthetic: true, output: {seed:
   <the job's>, steps: 4}}` with `cost: {gpu_hours: <number ≥ 0>, host: "local"}`.
5. No plan usage beyond the agents' own calls: every call the fixture answered during the session is one of the
   hub's calls, one `job.ended` naming `pictures-a` each, and none of those carries `usage` or `binary` or lacks
   `cost_gpu_hours`; and no `job.recorded` naming an agent (a headless agent job on your plan) was appended during
   the session.

Each test writes the session's deep_job calls, their replies and the fixture's call log to
`<tmp>/deep-1446-agents-proof/<agent>.json`: the agents' receipts and the fixture's log for the PR.

## How to run

The sessions spend plan usage on your sign-in: run by hand, one file alone (`lane.json`).

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
CLAUDE_CODE_OAUTH_TOKEN=<from claude setup-token> [CODEX_API_KEY=...] \
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1446/agents \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1446/agents/tsconfig.json
```

Without a sign-in a test fails `BLOCKED:` once its world is built, before any session starts.

## Surfaces this job invented (beyond the brief)

- The image model's package and row: package `test/images-a` version `1.0.0`, its code 1944's
  `served.ts.fixture` reading `probe.json`; row `{name: "pictures-a", provider: "images@1", model:
  "dh1446-fixture-image", license: "LicenseRef-dh1446-fixture", sizes: [[64, 64]], timeout: 60, max_bytes: 1000000,
  concurrent: 1}`, with `access: {words: []}` as 1944's packages have.
- The fixture: an HTTP server on `127.0.0.1` in the test process, `POST /v1/images/generations` answering 200
  `{created, data: [{b64_json}]}`, an opaque RGBA PNG of the size asked, its pixels from SHA-256 of the prompt and
  seed (so distinct per prompt and seed, never one flat colour); a call missing its prompt, `<w>x<h>` size or integer
  seed gets 400. It logs each call's start and end times (ms since the epoch), its JSON body and its answer's SHA-256.
- The prompts and seeds: Claude Code draws "a red fox sitting in snow, side view" with seed 7, Codex "a grey heron
  standing in reeds, side view" with seed 11, each with frames 1, size [64, 64], steps 4.
- Reading "counts no plan usage" as: every fixture answer during the session is one `job.ended` naming the model with
  `cost_gpu_hours` and no `usage` or `binary`, and no `job.recorded` naming an agent was appended meanwhile.
- The agents' own tool timeouts, so a job isn't cut by the agent: `MCP_TOOL_TIMEOUT=900000` for Claude Code,
  `tool_timeout_sec = 900` for Codex's `deep` server; Codex approves `deep_job` by `approval_mode = "approve"`.
- The proof folder `<tmp>/deep-1446-agents-proof/`.
- The file is a live test that spends plan usage; it belongs on `scripts/lanes-lists.mjs`'s by-hand list as 124's
  does, which this job may not edit.
