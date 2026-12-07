# Acceptance tests for #1689: the hub never branches on an agent's name (the hub's socket server family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): "Adapters declare what they can do, and delivery and
gates choose a route from those flags ..., never from an agent's name") and base commit `a3a5ba92c`, by a job that
never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no
comments apart from each timer's `// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, every `tests/agent-name-branches.json` entry for
`packages/hub/src/server.ts` (10 comparisons across 6 keys), so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-paseo-route.test.mjs` (2), `ac2-permission-hold.test.mjs` (1), `ac2-question-card.test.mjs` (1) | all four expected to fail at a fake's assertion (not run here; see "At the base") |
| AC3 | `#1689.4556b56f` | none | the must-keep branch below, with its reason, is this family's input to the allowlist |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-server/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port. All three
files are listed as slow.

## What was read

`AGENTS.md`; the issue's body; the design's interfaces section ("never from an agent's name", `adapter.caps`);
`tests/agent-name-branches.json`; `packages/hub/src/server.ts` (`rewrites`, `watches`, the hook dispatch in the line
reader, `paseoHook`, `hook`, `gated`, `cardOf`, `prompted`, `permissionHold`, `permissionReply`, `gateReply`,
`holdFor`, `stopHold`, `versionHeard`), `socket-adapters.ts` (`widened`, `nameIn`, `adapterOf`, `factsOf`,
`takesContext`), `hookmap.ts` (`momentOf`, the `providers` read that fills `meta.paseo`, `meta.call`, the question
card's `permission.request` draft), `answer-delivery.ts` (`paseoOwner`, `paseoAppAnswer`), `core-worker.ts`;
`packages/adapters/src/{types,shipped,facts}.ts`; `adapters/{claude-code,codex,pi,paseo}.facts.json`
(`questionTools`, `providers`, `hookTimeouts`, `events`, `mapping`) and `adapters/hooks.facts.json`; the earlier
families' suites `1689/`, `1689-hook-context/`, `1689-hookmap/`, `1689-stop-hold/` and `1689-delivery-redraft/` for
the house shape and the fake-adapter mechanism.

## What the base does

At `a3a5ba92c` `server.ts` decides by name at nine places:

| Line | Where | What it decides |
|---|---|---|
| 411 | `rewrites` | whether a heavy command is rewritten under `deep lease` or denied with the leased form: `registry().get(agent === 'claude-code' ? 'claude' : agent).caps.rewrite`; a name the registry lacks (Cursor, Grok) reads false |
| 416 | `watches` | whether a session's start arms its FileChanged ticker: the same lookup, over the facts' `events.versions` |
| 593 | line reader | a hook from `paseo` goes through `paseoHook` (the owner relay for a session another adapter's hooks bound, and the app-answer route for `agent.permission.after`); every other agent's straight to `hook` |
| 784 | `cardOf` | which tools are question cards: Codex's facts' `questionTools` for `codex`, Claude Code's for every other name |
| 816 | `permissionHold` | a `paseo` permission prompt is held 24 h (`PASEO_PERMISSION_HOLD_MS`); others 10 s, or to 5 s before the entry's timeout inside paseo |
| 832 | `permissionReply` | a `paseo` prompt a saved decision answered gets the plugin's `{decision, because?, message?}`; every other agent its adapter's `permissionReply` |
| 836 | `permissionReply` | a `codex` deny carries `DeepBuild denied this by your saved decision <id>` as its words; every other agent's carries none |
| 870 | `gateReply` | a standing rule's yes becomes an explicit PreToolUse allow only for `claude-code` and `claude` |
| 919 | `holdFor` | a `codex` stop is held after work or an open ask, bounded by Codex's installed Stop timeout (`stopTimeoutS`); every other `holdStop` agent by Claude Code's stop-hold relation, the form hold included |

A fake adapter registered through `DEEP_HUB_TEST_FACTS` under a name of its own is in the registry under that name, so
at 411 and 416 it already reads its own caps and facts: those two are name branches only in the alias and in leaving
out `FOREIGN` agents, and no fake can tell the base from the change there. At 593, 784 and 816 a fake gets the base's
name-keyed answer for "any other agent", which these tests drive.

## The shapes chosen (the implementer builds exactly this)

No new cap, no new fact, no new file or variable. One existing fact, `providers`, and existing caps and parts.

1. **`rewrites` (411) and `watches` (416)** read the adapter the hook maps through, with `FOREIGN` left out as the base
   leaves Cursor and Grok out: `rewrites` is `!FOREIGN.has(agent) && adapterOf(agent)?.caps.rewrite === true`;
   `watches` reads `events.versions` from `FOREIGN.has(agent) ? undefined : adapterOf(agent)?.facts` (the expression
   `socket-adapters.ts`'s `factsOf` already is; export it and call it, rather than a second copy).
2. **The paseo route (593)** is taken when the facts of the adapter the hook maps through hold a `providers` object
   (`isObj(adapterOf(parsed.meta.agent)?.facts.providers)`), the fact `hookmap.ts` already reads to fill `meta.paseo`:
   the agent runs other agents' sessions through its plugin, so a line may belong to a session another adapter's hooks
   bound. Only paseo's facts hold it.
3. **The question card (784)** reads `questionTools.tools` from the facts of the adapter the hook maps through,
   `adapterOf(meta.agent)?.facts`, as `hookmap.ts` already does for the card's `permission.request` draft. Cursor and
   Grok map through Claude Code's adapter, so they read Claude Code's tools as at the base. pi's and paseo's facts list
   no question tool, where the base lent them Claude Code's `AskUserQuestion`, which neither agent has.
4. **The permission hold (816)** is `PASEO_PERMISSION_HOLD_MS` for an agent whose adapter's facts hold `providers` (the
   same test as 2: the plugin gates its prompt and waits for your answer, since the agent doesn't wait on it).
5. **The saved decision's reply (832, 836)** moves into the parts' `permissionReply`, which every adapter that answers
   permission then has, and the hub calls it for every agent with the same answer: `words` is
   `DeepBuild denied this by your saved decision <id>` (trimmed) on a deny, else null, and `ask` is `''`, as the base
   passes it. Each part keeps its base output:
   - Codex's part as it is (it writes `words` as the deny's message).
   - Claude Code's part writes a deny's message only for an answer to an ask (`answer.ask !== ''`), so a saved deny
     stays `{"behavior":"deny"}` as at the base.
   - paseo gains a `permissionReply` part writing the plugin's object as the base writes it. The answer carries no
     field for the saved decision's ID, so the hub passes it as `answer.option` (an existing field the base passes as
     `null` here; Claude Code's and Codex's parts don't read it). paseo's part writes `{ decision }`, plus
     `because: option` when `option` is set, plus on a deny `message`:
     `DeepBuild denied this by your saved decision <option>.`, or `DeepBuild denied this.` with no `option`.
6. **The explicit allow (870)** is given when `!FOREIGN.has(meta.agent) && adapterOf(meta.agent)?.caps.rewrite === true`:
   the agent's PreToolUse hook can answer with a decision of its own, which is what rewriting a call's input is in the
   one shipped adapter that declares it (Claude Code, whose rewrite rides `permissionDecision: allow`). Codex, pi and
   paseo declare `rewrite: false` and get no allow, as at the base; Cursor and Grok stay out by `FOREIGN`.
7. **The Codex stop path (919) stays keyed by name in this family**; see "Must keep".

Each removal is a one-line replacement in `server.ts` (or a removal, at 832 and 836), so the file loses lines.

## The fakes

Each hub gets a `DEEP_HUB_TEST_FACTS` folder holding copies of the shipped `claude-code`, `codex`, `pi` and `paseo`
facts (the parser's warm-up reads every shipped adapter, and the controls are real agents) and two fakes, each a
shipped facts file copied whole with only `agent` renamed, and a `<fake>.parts.mjs` written at run time whose default
export is the shipped adapter's parts (`shipped().get('<agent>')` from `packages/adapters/dist/unchecked.js`, without
`facts` and `mapHook`), so its caps and parts are exactly the shipped adapter's on the base and on the change:

- `quillomere`: paseo's facts and parts.
- `drevantic`: Codex's facts and parts.

No session here needs verifying: every decision driven is read from the acknowledgement or the reply, which the hub
writes before the core verifies anything, so no transcript or rollout is placed for those agents (Codex's lines carry
`transcript_path: null`, which its schema allows; Claude Code's in test 3 name an empty file at the home's top). The
one exception is test 1's Claude Code session: paseo's owner relay names a session's agent only once the core has
established that session (`session-state.ts` `verify`), and a Claude Code session is established only when its
transcript lies under `~/.claude/projects` of the hub's home. So that session's transcript is an empty file at
`<home>/.claude/projects/<work with each non-alphanumeric character as ->/<session>.jsonl`, where Claude Code's facts
(`transcripts.path`) and the base look for it.

## The world

A home under `/tmp/d1689v-*` (a Unix socket path must fit in 104 bytes), `.deepbuild/config.json` holding the ask
settings setup drafts, and a git repository `work` every session works in. No setup runs. The hub's environment drops
this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `CURSOR_`, `GROK_`, `PASEO_` and billing variables.
Hook lines go to the socket as deep-hook sends them (the hub's first line, the request, the acknowledgement, the
reply), with `matched: []`. paseo-faced lines carry the plugin's fields (`provider: copilot`, a provider paseo's facts
cover with `hooks: plugin`, `paseo_agent`, `bind`, a distinct bind per line). A hook is read held when its
acknowledgement has no `error` and `hold_until_ms` is a number later than its sending; unheld when it is `null`.

## The tests

1. **`ac2-paseo-route`, the owner relay (593).** A Claude Code session starts, its transcript where the base verifies it. paseo (control), then `quillomere`, each
   sends `agent.turn.before` for that same session: paseo's reply's stdout is `{"owner":"<the session's agent>"}`,
   unheld. The fake must be acknowledged with no error, unheld, and relayed naming the same owner.
2. **`ac2-paseo-route`, the app answer (593).** paseo (control) sends `agent.permission.after` in a session of its own
   for a request DeepBuild never asked: answered at once with stdout `{}`. `quillomere`, in a session of its own, must
   be acknowledged and answered with the same stdout.
3. **`ac2-permission-hold` (816).** Claude Code's `PermissionRequest` (control) is held under an hour (10 s at the
   base); paseo's `agent.permission.before` (control) more than 12 hours (24 h). `quillomere`'s, the first line of its
   session, must be held more than 12 hours.
4. **`ac2-question-card` (784).** Codex (control), then `drevantic`, each in its own session: SessionStart,
   UserPromptSubmit, then PreToolUse for `request_user_input` with `questions` (held, as a question card at the gate),
   then PreToolUse for `AskUserQuestion` with the same input (unheld: not a question tool by Codex's facts). The fake
   must get Codex's two answers.

The fake's permission prompt in test 3 is its session's first line, and test 1's owner is a Claude Code session, so
neither test reads `paseoOwner`'s own name test (`answer-delivery.ts`, the delivery family's), under which a fake's
line on a session it bound itself would be relayed to itself.

## At the base

Not run by this job (no build, no test; only `node --check` on each file). The coordinator's base run of the first
draft failed tests 2 to 4 at the fake's assertion, as expected, and test 1 at its paseo control: paseo's line got the
empty reply, since the Claude Code session's transcript lay outside `~/.claude/projects`, the core never established
the session, and `paseoOwner` found no owner. The redraft places that transcript where the base looks (see "The
fakes"); the other three tests are unchanged. Expected, from the base's code:

1. Fails at `relayedOwner(fake)`: the fake's line goes to `hook`, which records it and answers the empty reply
   (`{"v":1,"exit":0,"stdout":"","stderr":""}`), so no owner is named.
2. Fails at `stdoutOf(fake)`: the same route answers `""` where paseo's app-answer route answers `{}`.
3. Fails at the fake's `heldFor(fake) > 12 h`: `prompted` holds the fake's prompt (paseo's caps answer permission and
   copilot is a covered provider), but `permissionHold` gives a name that isn't `paseo` 10 s.
4. Fails at `held(fake.own)`: `cardOf` reads Claude Code's `questionTools` for any name but `codex`, so the fake's
   `request_user_input` is no card and is let through unheld.

The controls pass at the base. Wrong programs each catches on the change: the name test left in place (each at its
fake); every agent held 24 h (test 3 at Claude Code); the card read from both facts or from Claude Code's (test 4 at
`AskUserQuestion`). Not caught: the paseo route or hold keyed by the cap `stopNotifies` instead of the `providers`
fact (only paseo declares either, so no fake copying a shipped adapter tells them apart); the shape above binds it. These fail on the merge base at their assertion, so they need no twin.

## Must keep

- **`holdFor`'s Codex path (919, `meta.agent === 'codex'`)**: it chooses which installed Stop entry bounds a held stop,
  Codex's `hooks.json` read by `stopTimeoutS`, against Claude Code's settings read by `stopHold()`'s relation (and with
  it the form hold, #345, on Claude Code's path only). No cap or fact says where an agent's Stop entry is installed or
  what bounds it: Claude Code and Codex declare the same `holdStop`, `promptUnheld` and `stopNotifies`, and their
  facts' `hookTimeouts.perHook.Stop` agree. Moving it needs a part that reads an agent's installed Stop timeout, which
  is the settings-install family's work; until then it is on the allowlist with this reason.

## Not covered (gaps)

- **411, 416**: no fake can tell the base from the change (above). Covered by the heavy-command suites (#1015,
  `tests/acceptance/1015/`) and the long-wait suites (#120, `tests/acceptance/120/`).
- **832, 836, 870**: each needs a saved decision, made as a person makes it (`deep inbox save` through the
  OS-confirmation stub, as `tests/acceptance/1689/` does), and 832 a paseo session with one; beyond this job's bound.
  Covered by `tests/acceptance/23/permissions/`, `tests/acceptance/1689/` (the allow), `tests/acceptance/55/` (paseo's
  plugin) and the hub suites that send `PermissionRequest` and standing-rule calls (`packages/hub/test/`).
- **919**: must keep (above); covered by `tests/acceptance/1689-stop-hold/` and the Codex stop suites (#39, #83).
- "Each moved family keeps its tests green" is by hand: the suites above and the hub suites over paseo's plugin, the
  permission prompt and question cards (#84), on the change beside the merge base.
