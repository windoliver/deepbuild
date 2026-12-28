# Acceptance tests for #3923: a Codex answer whose hook reply never arrived reads stalled, and the next prompt carries it

Written first, blind, by a job that saw only issue #3923 (its description, fix direction and one acceptance
criterion), the design section "An ask, and your answer getting back" of `docs/technical-design.md` with "Dogfooding"
and "Who drafts it", AGENTS.md, and the repo at base commit `91f756592` (origin/main), with no implementation of the
fix. Read for how to drive the hub: `packages/hub/src/{server,core,answer-delivery,answers,mcp-operations,codex-settings}.ts`,
`crates/deep-hook/src/main.rs` (`exchange`), `packages/contracts/schemas/delivery.outcome@1.json`,
`scripts/proof-change.mjs` (criterion IDs), and the suites `906/` (the planted late reply), `3305/` and `3309/` (a
prompt reply deep-hook never read), `2764/` (a Codex session's hooks through deep-hook, its world) and `39/` (one
Codex process the parent of its hooks and of `deep mcp`, and `deep_ask`). This suite keeps its own copies; nothing
of theirs is edited or imported. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job.

## Criterion

| ID | Criterion |
|---|---|
| `#3923.0891bb2a` | If the Codex hook socket closes or is abandoned before the client receives the reply, `delivery.outcome` is recorded as `stalled` rather than `delivered`, and the next Codex prompt still carries the answer. |

The ID is `#3923.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed, whitespace collapsed
(`scripts/proof-change.mjs`, `criterionId`). Every test name and assertion message starts with it.

## Tests

| File | What happens | Asserts |
|---|---|---|
| `abandoned.test.ts` | Your answer waits for the Codex session's next prompt. The prompt "Now make the footer match too." goes with the planted late reply in place: the hub builds its reply, with the answer, at once, and writes it 1 s past the 2 s hold. deep-hook gives up at its hold, prints nothing and exits 0. Then you type "Go on with the header." | No `delivered` for the ask is recorded before the next prompt's `user.ask`; a `stalled` is recorded; the next prompt's reply, as deep-hook prints it, carries the answer (`Green header` and `ask:<id>`). |
| `closed.test.ts` | The same, but deep-hook for the lost prompt is killed (`SIGKILL`, by its PID, a child of the session's Codex process) inside its hold, once the record shows any outcome for the ask or 1.5 s after it started, whichever is first; the planted late reply keeps the hub's write after the kill. Its socket closes with nothing read. | The same three. |
| `control.test.ts` | No planted delay. You type "Go on with the header." and deep-hook reads its reply. | The reply carries the answer, the record says `delivered` via `next_prompt`, and no `stalled`. A program that never records `delivered`, or records `stalled` for a reply that arrived, fails here. |

## How it fails on the base

`BASE-FAILURE.txt`. `control.test.ts` passes. `abandoned.test.ts` and `closed.test.ts` fail at their first
assertion: the record holds `delivery.outcome` `delivered` via `next_prompt` for the ask, appended while building the
lost prompt's reply (before the next prompt), although deep-hook printed nothing; and the next prompt's reply doesn't
carry the answer. That is the base's `deliver()` for Codex, which records `delivered` as it returns the reply text
unless the hook was already abandoned.

## The surfaces under test

- **The hub**: `deep hub run` (`packages/cli/dist/main.js`) with `HOME` a temp home under `/tmp/dh3923-*` (a socket
  path must fit in 104 bytes), its ready line, and its socket as the `cli` role with the control token:
  `events.read` (`ask.created`, `ask.answered`, `user.ask`, `delivery.outcome@1`) and `stream.subscribe` to wake
  waits. `DEEP_HUB_TEST_CONFIRM` stands for the OS confirming you (#24).
- **The planted late reply** (#906, `DEEP_HUB_TEST_LATE_REPLY`, as `906/README.md` defines it): while its file
  exists, a held hook's reply, once the core has built it, is written no sooner than 1 s past its hold. The tests make
  the file just before the lost prompt and remove it once that hook has ended.
- **deep-hook** (`target/debug/deep-hook codex <event>`), the hook's JSON on stdin, run as Codex runs DeepBuild's
  entry, by `fixtures/codex.mjs`: one process standing in for Codex, the parent of each hook's deep-hook and of one
  `deep mcp`, as in `39/`. It decides nothing, reports each deep-hook's PID, and kills one when told.
- **The Codex session**: a rollout under `~/.codex/sessions/YYYY/MM/DD/` whose `session_meta` names the newest
  version in `adapters/codex.facts.json`; SessionStart, UserPromptSubmit (`prompt`), and the PreToolUse Codex fires
  for `mcp__deep__deep_ask`.
- **The ask and your answer**: `deep_ask` of kind `choice` (Blue header recommended, Green header) through
  `deep mcp`, which goes on at once with the recommendation as provisional (#84) and leaves the ask open; then
  `deep inbox answer ask:<id> green`. With no stop held and no other route, the answer waits for the next prompt; a
  precondition checks no `delivered` or `stalled` is recorded for it before the test's prompt.
- **"Carries the answer"**: deep-hook's stdout for the prompt names `ask:<id>` and `Green header` (the base's
  answer text says "answer to ask:<id>" and the option's label).

## Readings where the criterion leaves a choice

1. **Which outcomes count as "recorded for the lost hook".** The schema has no hook field, so the tests read every
   `delivery.outcome` for the ask from the lost prompt on: none may be `delivered` before the next prompt's
   `user.ask`, and at least one must be `stalled` (when it's recorded, at the hook's close, at the late write, or when
   the next prompt reads the session, is the implementation's). What happens after the next prompt (a `delivered` for
   that reply) is not asserted.
2. **When the next prompt goes.** After a bounded 4 s wait for a `stalled` outcome (`helpers.ts`, `nextPrompt`), so a
   fix that records it at the late write (1 s past the hold) has done so first. The wait ends early when one appears.
3. **"The hub has already built the reply".** Not observable on a fixed hub. The planted late reply makes the core
   build it at once and holds only the write; the abandoned test closes at the hold, by when the core has built it or
   given up (its own deadline is 100 ms before the hold). The closed test kills deep-hook as soon as the record shows
   any outcome for the ask (on the base, the `delivered` the build appends) or 1.5 s after deep-hook started,
   always before its 2 s hold.

## Left open, and not tested

- **A reply written into the socket that deep-hook never reads.** The criterion says "before the client receives the
  reply". These tests cover a client that closed or gave up before the hub wrote. A reply the hub wrote into the
  socket's buffer while deep-hook was alive but stopped, after which deep-hook died unread, can only be told apart with
  an acknowledgement from deep-hook (the issue's "hook-ack confirmation"), a protocol the issue and design don't
  define; a test would have to guess it. The design's own line ("a reply deep-hook carried into a Codex session counts
  as delivered when written, and stalled only when deep-hook had already given up on the hook") reads the same way.
- The `via` of the stalled outcome: not asserted (the lost route is the next prompt, so `next_prompt` is expected, but
  the criterion names none).
- A Codex stop-hold reply lost the same way: the criterion names only the next Codex prompt.

## Run

```sh
export PATH=~/.nvm/versions/node/v24.22.0/bin:$PATH
npm ci && npm run build --workspaces
cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/3923
node node_modules/typescript/bin/tsc -p tests/acceptance/3923/tsconfig.json
```

Each file starts its own hub and takes about 6 to 14 s. No model, no network beyond the hub's socket, no real
`codex`. Every process starts with `HOME` the temp home and none of the runner's `DEEP_*`, `CLAUDE*`, `CODEX*`,
`OPENAI_*`, `ANTHROPIC_*`, `MCP_*`, `XDG_*` or `GIT_*` variables.
Processes are stopped by PID only, and only ones the test started. On a loaded machine deep-hook may go through
before its hold, or end before the test kills it: the test then stops `BLOCKED`, naming the load, never passing or
failing on it. With `--root` here Vitest writes `tests/acceptance/3923/node_modules/.vite/`; delete it before
committing.

## Files

- `helpers.ts`: the temp world, the hub and its socket, the Codex stand-in's client, the ask and your answer, the
  outcomes and what a reply carries.
- `abandoned.test.ts`, `closed.test.ts`, `control.test.ts`.
- `fixtures/codex.mjs`: the Codex stand-in.
- `BASE-FAILURE.txt`, `tsconfig.json` (the root options with `noEmit`, as `2764/`'s).
