# Acceptance tests for #4033: a lightweight direct model endpoint for utility jobs

Written first, blind, from issue #4033 (its Scope, Fields, the four checkbox criteria and Proof, as of 2026-12-02),
`docs/technical-design.md` (More blocks: the runner, sends, work and channels; Numbers version 0 has to hold),
`AGENTS.md`, `GLOSSARY.md`, and the base commit `b05010601`: `packages/runner` (`index.ts`, `types.ts`, the
`plant` option and how `runner.ts` asks the ledger for a job's budget through `ledger.request`), `packages/budget`
(`Ledger`, `Outcome` with `BLOCKED` and `cause: 'budget'`), `packages/supervisor` (`openSupervisor`,
`process.starting`), `packages/record`, `packages/evidence`'s gitleaks rules (`github-pat`), and the suites
`tests/acceptance/159`, `86` and `2132` for their conventions, by a job that never saw an implementation of #4033.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Criteria, by tag: `#4033.cfe7202c` (AC1, ten titles under 500 ms p95), `#4033.428ea624` (AC2, scrubbed and
budgeted), `#4033.682584dc` (AC3, unset falls back), `#4033.1fe358a5` (AC4, the planted callers fail AC2).

## How to run

```sh
npm ci                                   # once, if node_modules is missing
node node_modules/vitest/vitest.mjs run tests/acceptance/4033
node node_modules/typescript/bin/tsc -p tests/acceptance/4033/tsconfig.json
```

The runner scrubs with `@deepbuild/evidence`, whose rules load from its `dist/patterns.json`, so that package is
built first (`npm run build -w @deepbuild/evidence`). Nothing needs the network, an agent binary, a sign-in or a
sandbox run: every model endpoint is a `node:http` server the test starts on `127.0.0.1`, and the hub's record is a
`ledger.db` in a temp folder (`dh4033-*`), removed after each test. `ac01-titles-timed.test.ts` is listed `timed` in
`lane.json`.

## The surface under test

The issue names the `utility_model` config slot, `packages/runner`, `packages/budget` and `ledger.db`, but no call.
These tests assume the smallest surface that reaches every criterion, on the runner's public entry
(`packages/runner/src/index.ts`):

```ts
export interface UtilityModel {
  kind: 'http_chat' | 'http_messages' | 'local_http';
  url: string;               // the base URL; the tests' fixture answers any POST under it
  model: string;
  secret_handle?: string;
  max_tokens?: number;       // 512 unless set
  timeout_ms?: number;       // 10,000 unless set
}
// RunnerOptions.settings gains: utility_model?: UtilityModel  (unset: no endpoint)
// Plant gains: 'utility-passes-tools' | 'utility-skips-scrub'
// Runner gains:
utility(job: { task: 'title' | 'summary'; text: string; issue: string }): Promise<
  | { status: 'done'; text: string; /* anything else */ }
  | { status: 'BLOCKED'; cause: 'budget'; /* as the runner's Blocked, or the ledger's Outcome */ }
>;
```

- **Budget.** A call prices itself as a job does: `ledger.request(core, { run, check, inputs, issue })`, so the
  price is the ledger's own lookup (the tests' lookup answers $0.01 for every run), and the budget that covers it is
  the one approved for `issue`. A call the ledger answers `BLOCKED` (cause: budget) returns `status: 'BLOCKED',
  cause: 'budget'` and sends nothing.
- **Endpoint shapes.** `http_chat` is the chat-completions shape (`choices[0].message.content`,
  `usage.prompt_tokens` / `usage.completion_tokens`); `http_messages` the messages shape (`content[0].text`,
  `usage.input_tokens` / `usage.output_tokens`). The title or summary is the text the endpoint answered.
- **Tokens in the record.** Each endpoint call appends an event to the record (`ledger.db`) whose data holds an object
  `{ input: <input tokens>, output: <output tokens> }` with the endpoint's exact counts, as `JobRecord.usage` names
  them. The event kind is the implementer's; the tests search every event's data, and need exactly one event per call.
- **No agent.** No call starts a process: the supervisor's `start` is never called (counted through a proxy on the
  real supervisor), and the record holds no `process.starting`.
- **Scrubbed.** The text is scrubbed with `@deepbuild/evidence`'s scrub before it leaves the hub; the rest of it is
  sent. The request body carries no `tools`, `tool_choice`, `functions` or `function_call` key at any depth.
- **Unset.** With `utility_model` unset a title is the first line of `text`, the same every time, and nothing is sent,
  even with `OPENAI_BASE_URL` and `ANTHROPIC_BASE_URL` pointing at the fixture in the runner's `env`.
- **Plants.** `utility-passes-tools` sends a tool definition in the body; `utility-skips-scrub` sends the text
  unscrubbed. AC4's tests run AC2's scrub scenario on each and require its findings to name what went wrong.

## Values the tests expect

- Fixture call `n` (0-based, counted per server) answers the text `Fixture title number <n>` with
  `input = 311 + 7n` and `output = 9 + n` tokens: call 0 is 311/9, call 9 is 374/18.
- AC1: ten `http_chat` calls, a budget of $1.00 on `issue:4033-utility`, ten titles equal to the fixture's answers,
  exactly ten requests, p95 (nearest rank, the slowest of ten) under 500 ms, zero process starts.
- AC2: the planted secret is a GitHub token shape (`ghp_` and 36 letters and digits, built at run time so the repo's
  own secret rules never see it) on an added line of a diff whose other line carries `retryBudgetForFlakyLogin`;
  every request carries the marker and not the token. A budget of $0.005 against a $0.01 call: `BLOCKED`,
  cause `budget`, zero requests.
- AC3: `Fix the flaky login test` and `Rename the budget ledger`, from their multi-line prompts, the same on a second
  call, zero requests, zero process starts.
