# Blind redraft of #1689.a9974a50 for the delivery family: an answer to a deep_ask, by caps and facts alone

Written blind, as the second redraft of this criterion's delivery test, by a job that saw only issue #1689's body, the
design sections it links ("One event log, with tables built from it" and "Five ways in", with Dogfooding and "Proven
on the base"), AGENTS.md, and the repo at base commit `e6744f1c5`, with no implementation of the change. It did not
open the earlier drafts (`tests/acceptance/1689*`), git history or other branches. Never edit these files; a dispute
goes to this job's next blind redraft (design: Dogfooding).

## Criterion

| ID | Criterion | Tests |
|---|---|---|
| `#1689.a9974a50` | Each moved family keeps its tests green, and a fake adapter that declares the same caps and facts gets the same behavior through the real hub | `codex.test.mjs` (one), `claude-code.test.mjs` (one) |

The ID is computed in `helpers.mjs` at run time as `scripts/proof-change.mjs` computes it (SHA-256 of the criterion's
text, trimmed, white space collapsed, first 8 hex digits). Every test title and assertion message starts with it.
`twins.json` names it, as the lane reads it.

This suite covers one family, delivering your answer to an agent's `deep_ask`: an adapter whose caps say its replies go
unseen (`replyUnseen`, as Codex's do) gets your answer in its next prompt's reply even though its transcript already
names the answer; one whose transcript counts as shown (Claude Code's) is not sent it again, and the answer reads
delivered. "Keeps its tests green" is the family's existing suites' to show, not this suite's.

## Tests

Each test starts one real `deep hub run` and runs the same journey twice through it: first for the real agent, as
a control, then for a fake that declares the same facts and caps. A control that doesn't go as the real agent's
session goes throws `BLOCKED` (its premise failed), never an assertion.

| File | Journey | The fake must, as the real agent did |
|---|---|---|
| `codex.test.mjs` | Codex, then `kestrel`: its session starts; you type a prompt; it asks `deep_ask` (a choice, Blue header recommended, so it goes on at once); you answer Green header with `deep inbox answer`; its rollout then gets an entry naming the answer; you type "Go on with the header." | 1. have its `deep_ask` filed as an ask; 2. get the answer (`ask:<id>` and Green header) in that prompt's reply as deep-hook prints it; 3. have it recorded `delivered` via `next_prompt` |
| `claude-code.test.mjs` | Claude Code, then `heron`: the same, its transcript getting the entry naming the answer | 1. have its `deep_ask` filed as an ask; 2. not get `ask:<id>` in that prompt's reply; 3. have the answer recorded `delivered` via `next_prompt` |

## The fakes, set up as the agents they copy appear to the hub

- **Facts.** `DEEP_HUB_TEST_FACTS` names a folder holding every `adapters/*.facts.json` as this checkout has them, plus
  `kestrel.facts.json` (Codex's facts with `agent` set to `kestrel`) and `heron.facts.json` (Claude Code's with `agent`
  set to `heron`). That is the hub's seam for a fake agent at the base (`packages/hub/src/socket-adapters.ts`,
  `widened`): a facts file whose agent no shipped adapter names, beside a `<agent>.parts.mjs`.
- **Parts.** `kestrel.parts.mjs` declares Codex's caps as `packages/adapters/src/shipped.ts` declares them at the base
  (`replyUnseen: true`, `wakeIdle: false`, `versionFromProcess: true`, ...); `heron.parts.mjs` declares Claude Code's
  (`replyUnseen: false`, `wakeIdle: true`, ...) and a `contextReply` that, as Claude Code's does, gives context as
  `additionalContext` where the facts' `contextOutput` marks it as reaching the model. Both declare Codex's and Claude
  Code's terminal-only `unsupported` and a doctor item that reads skip. They leave out the parts no step here reaches:
  usage reading, the route at start and the permission reply.
- **Names.** Neither fake's name holds "codex" or "claude", so nothing matches it by a piece of a name.
- **Processes.** Each session is one stand-in process (`fixtures/agent.mjs`) that is the parent of every hook's
  `target/debug/deep-hook <agent> <event>` and of the session's one `deep mcp`, as the agent's own process is; it
  decides nothing. Codex and `kestrel` run `deep-hook codex` and `deep-hook kestrel`; Claude Code and `heron`,
  `deep-hook claude-code` and `deep-hook heron`.
- **Transcripts.** Codex and `kestrel` keep a rollout where Codex's facts (`transcripts.home`, `path`) put it:
  `~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl`, opening with a `session_meta` naming the newest version
  the facts cover; each prompt adds `task_started`, the user message and `user_message`. Claude Code and `heron` keep
  theirs where Claude Code's facts put it: `~/.claude/projects/<cwd, each non-alphanumeric as ->/<id>.jsonl`, each
  prompt a `user` entry with its `promptId` and version, written before its `UserPromptSubmit` (with `prompt_id`).
- **Payloads.** Each hook's JSON carries the fields its facts require for the newest covered version: Codex's
  `model`, `permission_mode`, `turn_id` (`source` at the start); Claude Code's `permission_mode`, `prompt_id`
  (`source` and `model` at the start).
- **deep mcp.** Codex's MCP server is named `deep` (`mcp__deep__deep_ask`) and its client `codex-mcp-client`; Claude
  Code's server is `deepbuild` (`mcp__deepbuild__deep_ask`) and its client `claude-code`. The fakes keep the server
  names and give their own client names.
- **"The transcript already names the answer."** Before the next prompt each session's transcript gets one entry
  holding `answer to ask:<id>`, in the shape the hub's transcript reading counts as a turn having shown it: a hook's
  additional context, as Claude Code writes it (`answer-delivery.ts`, `shown`). A Codex rollout would not hold that
  shape; it is there so that a hub reading a reply-unseen agent's transcript as it reads Claude Code's takes the
  answer for shown and drops it. The Codex control shows the real Codex is sent the answer with it in place.

Every test points `HOME` at a temporary folder under `/tmp/dh1689d-*`, with `rules.json` from
`crates/deep-hook/default-rules.json`, the asks config, a one-commit git repo as the sessions' folder, and
`DEEP_HUB_TEST_CONFIRM` standing for the OS confirming you. Environment variables starting `DEEP_`, `CLAUDE`, `CODEX`,
`OPENAI_`, `ANTHROPIC_`, `MCP_`, `GIT_`, `XDG_` and `NODE_TEST` are left out of every child. Every process the tests
start is stopped by its PID, and the folder removed, when the file ends.

## How each test fails on the base `e6744f1c5`

Not run by this job (it runs no node, npm or cargo); the base and head runs are made elsewhere. Read from the base:

- **`codex.test.mjs`** fails at its first assertion: `kestrel`'s `deep_ask` is refused `unbound` and no ask is filed.
  The Codex control passes. The hub never establishes `kestrel`'s session: `SessionState.verify`
  (`packages/hub/src/session-state.ts`) looks for a session's transcript under Codex's session homes only when the
  agent is named `codex`, and under `~/.claude/projects` for any other name, so `kestrel`'s rollout, where its facts
  put it, makes every hook of its session unverified. `deep_ask` binds a call only to a live session through its
  PreToolUse stamp (`mcp-operations.ts`, `bind`), so it binds to none. With Codex's facts and caps, `kestrel` doesn't
  get to ask, so it never gets the answer back in its next prompt.
- **`claude-code.test.mjs`** should pass: no branch on Claude Code's name sits on this journey's route at the base
  (`verify` takes `heron`'s transcript under `~/.claude/projects`; `deliver` reads `caps.replyUnseen`). Its wrong
  programs are the twins below.

## Wrong programs (line twins)

Both edit `packages/hub/src/answer-delivery.ts` at the first line of `deliver`, `if (!rows.length) return undefined;`,
adding one line after it that branches on the agents' names, as the issue says the hub must not:

| Twin | The wrong line | `codex.test.mjs` fails at | `claude-code.test.mjs` fails at |
|---|---|---|---|
| `answers-for-named-agents-only` | an answer rides a hook's reply only for `claude-code` and `codex`; any other agent's is left | assertion 2: `kestrel`'s reply doesn't carry the answer | assertion 3: `heron`'s answer is never recorded delivered (after a 30 s wait) |
| `unseen-unless-named` | any agent but `claude-code` and `codex` is sent its answers as they are, unread and unrecorded | assertion 3: `kestrel`'s answer is never recorded delivered | assertion 2: `heron`'s reply repeats the answer its transcript shows |

Neither changes what Codex or Claude Code get, so the controls hold on both. The twins' one `find` line must match the
change's `answer-delivery.ts` once; if the change rewrites `deliver`'s first line, they read `BLOCKED` and go to a
redraft.

## Run

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook
node --test 'tests/acceptance/1689-delivery-redraft2/*.test.mjs'
```

Node 24 on macOS or Linux. A missing `packages/cli/dist/main.js` or `target/debug/deep-hook` throws `BLOCKED`. Each
test takes under a minute on a fixed hub; on a wrong program it waits out a 10 s bound on the ask and a 30 s bound
on the delivered outcome. `lane.json` runs the folder alone: each test starts a hub and four stand-in agents.

## Readings and what this suite does not prove

- **The fakes' caps are written here**, as Codex's and Claude Code's parts declare them at the base. If the change
  adds a cap either agent declares true and delivery reads, the fakes must declare it too: a redraft.
- **The first divergence at the base is the session check**, which reads a transcript's home by the agent's name.
  The issue names "transcript reading" as its own family; this test needs it moved too, since a fake set up where
  its own facts put its rollout can't be checked as its session otherwise. A change that moves only `deliver`'s
  route leaves this test failing at its first assertion.
- **Other delivery routes** (a stop hold, Claude Code's waiter, paseo's relay, an ended Codex session's answer
  waiting on its task) are not driven here.
- **deep-hook giving up before the reply** (#3923) is not driven here.
