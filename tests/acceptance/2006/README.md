# Acceptance tests for #2006: every task's tokens, from the transcripts

Written first, blind, from issue #2006, the design sections it links ("Plan usage, per account and per task": Per task,
Billing mode, Shown as room; "One event log, with tables built from it": usage, "not captured", exact or estimate, cost
basis) and the base commit 5522cf282. Each test's title starts with its criterion ID.

| Criterion | File |
|---|---|
| `#2006.c6e73d55` a task's token count matches a hand count of its transcript | `tokens.test.ts` |
| `#2006.aaae1bfe` a resumed Codex thread's running total adds nothing | `tokens.test.ts` |
| `#2006.70f62a1e` exact count, estimated price and share, "not captured" | `marked.test.ts` |
| `#2006.2b215b0b` a session on `ANTHROPIC_BASE_URL` at a local listener is "not on a plan" and moves nothing | `off-plan.test.ts` |
| `#2006.1818c569` plan estimate "not a charge" and API key "charged", never one figure | `money.test.ts` |

## The surface the tests name

The base has no per-task tally, so the tests name one in `@deepbuild/readings` (beside `countUsage`), imported through
its entry `packages/readings/src/index.ts`. Both functions are pure: they read the texts they are handed, no files,
clock or hub.

```ts
type Channel = 'plan' | 'API key' | 'Bedrock' | 'Vertex' | 'not recorded';
interface Tokens { input: number; output: number; cache_write: number; cache_read: number }
interface UsageSession {
  session: string;
  agent: 'claude-code' | 'codex';
  account: string | null;
  /** session.start@4's data.route and data.billing, as the adapter recorded them; null when no start was recorded. */
  start: { route: Record<string, boolean>; billing: Record<string, boolean> } | null;
  /** JSONL texts: Claude Code's transcript then its subagents' files; a Codex thread's rollouts, oldest first. */
  transcripts: readonly string[];
}

function taskUsage(task: string, sessions: readonly UsageSession[], options?: { rates?: Record<string, number> }): {
  task: string;
  tokens: Tokens & { exact: true };            // captured turns only, summed over the sessions
  not_captured: number;                        // turns whose usage never reached a transcript
  sessions: {                                  // one row per input session, in input order
    session: string;
    on_plan: boolean;                          // false off the agent's own route (any route flag true)
    channel: Channel;                          // 'plan', or 'API key' when billing names an API key variable set
    tokens: Tokens & { exact: true };
    not_captured: number;
    turns: { turn: string; tokens: Tokens | 'not captured' }[];
    line: string;                              // the session row: says "not captured" and "not on a plan" when they apply
  }[];
  share: { window: 'five_hour'; percent: number; estimate: true; text: string } | null;
  money: { channel: Channel; basis: 'charged' | 'estimate'; usd: number | null; text: string }[];
  lines: string[];                             // lines[0]: the token total, then each money line's text
};

function accountWindows(account: string, sessions: readonly UsageSession[], readings: readonly {
  account: string; window: 'five_hour' | 'seven_day'; used_percent: number; resets_at: number; at: number;   // ms
}[]): {
  account: string;
  five_hour: { tokens: number; sessions: string[] };   // on-plan sessions of the account with turns in the current 5-hour window
  rates: Record<string, number>;                       // learned tokens per window percent, by model
};
```

What the tests hold the surface to:

- Counting: Claude Code counts each message id once, across content blocks and files: `input` is `input_tokens`,
  `cache_write` `cache_creation_input_tokens`, `cache_read` `cache_read_input_tokens`, `output` `output_tokens`. Codex
  takes cache hits out of input (`input` = `input_tokens` − `cached_input_tokens`, `cache_read` = `cached_input_tokens`,
  `cache_write` = `cache_write_input_tokens`), and a rollout's first `total_token_usage` minus its `last_token_usage` is a
  baseline, never new use.
- Window tokens are the four kinds summed. `share.percent` is a task's on-plan window tokens over `rates` for each model;
  `rates` learned from two readings of one window are the on-plan tokens between them over the percent rise. A session
  off its route (`on_plan` false) adds to neither, nor to `five_hour`.
- `lines[0]` says `exact` and, when turns weren't captured, `<n> turn not captured` (`1 turn not captured`); it carries no
  dollar figure and no `estimate`. A turn with no usage record (a torn line, as when the agent died mid-write) reads
  `'not captured'` in `turns`, and the row's `line` says `not captured`.
- Money: plan sessions' tokens priced at the shipped rate card (`anthropic-list-2026-10`) give one `plan` line with
  basis `estimate`, whose text says `plan`, `estimate` and `not a charge`; an API-key session gives an `API key` line with
  basis `charged`, whose text says `API key` and `charged`. Each money text carries its amount with `$`; no other line
  does, and no line adds the channels into one figure. `share.text` says `estimate`.

## Fixtures and hand counts

Recorded transcripts are read from `adapters/corpus/`. Where none covers a case, `fixtures/` holds one built from
recorded lines (`fixtures/` was generated once from the corpus; the numbers below were read off the files by hand):

- `claude-code/2.1.308/subagent/subagents/agent-aa655931df71547ef.jsonl`: the recorded subagent session's own subagent
  file, which the corpus doesn't keep, in its entries' shape: two messages (3/5120/12288/40, and 1/230/17408/21 repeated
  over two blocks).
- `claude-code/2.1.308/crash-mid-turn/transcript.jsonl`: the 2.1.308 `compact` session's first turn whole, then its last
  prompt and that reply torn before its usage, under a session ID of its own.
- `claude-code/2.1.308/local-listener/transcript.jsonl`: one prompt and one reply in two blocks (1200 in, 310 out, no
  cache), started with `ANTHROPIC_BASE_URL` set (its `route` flag true).
- `codex/0.160.0/resume/rollout-first.jsonl` and `rollout-resumed.jsonl`: the 0.160.0 `patches` rollout, which holds a
  resume, split at it; the resumed rollout starts with the thread's `session_meta` and carries the first rollout's total.

Hand counts (input / output / cache write / cache read):

- 2.1.308 `subagent` transcript: 2/165/8220/26572 + 2/38/570/34792 + 4/52/364/35400 (one message on two lines) =
  8/255/9154/96764; with its subagent file 12/316/14504/126460.
- 2.1.308 `compact`: 2/81/8179/26572 + 2/13/114/34751 + 2/3/6737/28981 = 6/97/15030/90304. Task of both:
  18/413/29534/216764.
- Codex first rollout, from its `last_token_usage`: (17367−10240) + (17551−17152) = 7526 in, 121+4 = 125 out,
  10240+17152 = 27392 cached; resumed: (17629−10240) + (17819−17408) = 7800 in, 124+4 = 128 out, 10240+17408 = 27648
  cached. The thread: 15326/253/0/55040, which is also its last total less its cached tokens (70366−55040).
- Crash mid-turn: 2/81/8179/26572 + 2/13/114/34751 = 4/94/8293/61323, and one turn not captured. Window tokens 69714; at
  1,000,000 tokens a percent, 0.069714%. Price for claude-haiku-5-5 (0.1 in, 0.5 out, 0.2 for a one-hour write, 0.01 read,
  per million; every write here is one-hour): $0.00231923.
- 2.1.308 `crash` 2/131/8215/26572 = 34920 window tokens, `subagent` 106181: 141101 in a 2-point rise, 70550.5 a percent.
- Money: 2.1.308 `subagent` $0.00292674 and 2.1.304 `subagent` (8/275/9257/96932) $0.00295902 on the plan, estimate
  $0.00588576; 2.1.299 `subagent` (8/328/10585/93106) $0.00321286 charged on the API key.

## How it runs

In the parallel block: the tests are pure and in-process, with no port, hub, binary or timing, so the suite has no
reason to run alone and has no `lane.json` (on this base a `lane.json` puts its folder in the alone list, which takes
only `"alone": true` with a reason).

`npx vitest run tests/acceptance/2006`. `BASE-FAILURE.txt` is its run on the base commit: every test fails because
`taskUsage` and `accountWindows` don't exist yet.
