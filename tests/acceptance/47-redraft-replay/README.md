# #47 blind redraft: payload shapes, version ranges and the corpus check

A blind redraft of four of #47's acceptance criteria, written from the issue, the technical design ("What each agent gives us, and the limits we design around", "Hooks are evidence, not a state machine", "How we know version 0 works", "Dogfooding") and the code at main c48d119468, without the first draft in `tests/acceptance/47/`.

## What is tested

| ID | Criterion | Tests |
|---|---|---|
| `#47.1597fbec` | A changed payload shape makes an adapter test fail, not a live session | `shape.test.mjs`: the recorded corpus replays PASS; the same recorded Bash PreToolUse with `tool_input.command` renamed to `tool_input.cmd`, for every covered Claude Code and Codex version, makes the replay exit 1 with verdict FAIL, that payload `unverified` (not a silent `mismatch`) naming `tool_input.command`, and the live mapping of it (`replaySession`) unverified with the payloads before it still verified |
| `#47.59eef887` | Renamed `tool_input`, removed `session_id`, `tool_input.command` as an array and an unknown `hook_event_name` each mark the session unverified and its holds watch-only, naming the field; an added unknown field changes nothing; a defaults reader's empty command fails naming the field | `shape.test.mjs`: one test per change, each over every covered version of both adapters (the session line's `verified: false`, `holds: "watch-only"`, a reading naming the field and the version; the payload line `unverified`); one test that an added unknown field replays `match`, verified, holds `active`, with the same mapped events as the recorded payload; one test that the renamed `tool_input` maps to no event with an empty `command` and reads unverified, naming `tool_input` |
| `#47.13b96768` | A new agent version's recorded fixtures pass before its facts' version range widens to cover it | `range.test.mjs`: facts widened to a new version (`2.1.999` for Claude Code, `0.999.0` for Codex, each a copy of its newest covered version's entries) with a recorded set for it that replays clean: no FAIL line names the version and its sets replay verified, holds active, every payload `match`; the same widened facts with a set whose Stop lost `stop_hook_active`: the check exits non-zero and a FAIL line names the version |
| `#47.e19749bc` | The preflight fails a facts range covering a version with no recorded set, naming the version; a Stop with `stop_hook_active` removed records the stop unverified with one health reading naming the field | `range.test.mjs`: `scripts/lanes.mjs`'s `checks` holds a lane running `scripts/corpus.mjs check`, and the widened facts over the corpus with no set for the new versions make that check exit non-zero with a FAIL line naming each version. `shape.test.mjs`: the recorded Stop of every covered version with `stop_hook_active` removed replays `unverified`, adds exactly one reading to its session (against the same session with the Stop intact), naming `stop_hook_active` and the version, and still maps to one `agent.stop` |

### The hub (`hub.test.ts`)

The replay tests stop at `scripts/corpus.mjs`. `hub.test.ts` sends the same changed payloads to a real hub as live events of a covered version and reads what the hub records and what it does with the session's holds. These criteria's words speak of that: "marks the session's events unverified and its holds watch-only" and "records the stop unverified with one health reading naming the field", from the design's "Facts as data" passage (a live event of a covered version that lacks a corpus field is recorded unverified, with one health reading naming the field and the version, and that agent's holds turn watch-only).

| ID | Test |
|---|---|
| `#47.59eef887` | For Claude Code and Codex, each on its newest covered version: a hub of its own, a block guard entry (`fail_closed: false`) matching `echo <tag>-*`, and one session. Its SessionStart and prompt, then a Bash PreToolUse changed in one way (`tool_input` renamed, `session_id` removed, `tool_input.command` an array, or `hook_event_name` `PreToolCall`), then a well-formed guarded call in the same turn. Each change: the next guarded call is not blocked (holds watch-only), every `tool.before` and `tool.after` of the session is recorded unverified, and a `session.reading` names the field and the version. One test each |
| `#47.59eef887` | The same with the payload intact and with an added unknown field: both guarded calls are blocked, the calls are recorded verified, and no reading names any of the changed fields |
| `#47.e19749bc` | For both agents: a session's SessionStart, a prompt and a Stop of the corpus's shape with `stop_hook_active` removed. Its `agent.stop` is recorded unverified, and exactly one `session.reading` names `stop_hook_active`, naming the version too |

Its surfaces are those of `tests/acceptance/18/session/` (README: The surface under test), whose helpers it imports, as `tests/acceptance/909/` imports #16's:
- `deep-hook <agent> <event>` (`target/debug/deep-hook`, built in `beforeAll`), with the payload on stdin and `HOME` a temp home. The event argument is the hook entry that ran, so the unknown `hook_event_name` arrives on the PreToolUse entry.
- `deep hub run` and `events.read` on its socket, giving each event's `session`, `verified` and kind (`session.reading` for the hub's readings of a session).
- `<home>/.deepbuild/rules.json`.
- A Claude Code transcript under `<home>/.claude/projects`, every entry stamped `version` with the newest covered Claude Code version. A Codex rollout under `<home>/.codex/sessions`, opening with a `session_meta` entry whose `cli_version` is the newest covered Codex version, as Codex writes it. Each is how the hub reads the session's version.

What blocked means is read from deep-hook's output, as #18's suite reads it.

## Surfaces

- `node scripts/corpus.mjs replay [--corpus <dir>] [--facts <dir>]`: its JSON lines (`payload` with `case`, `verified`, `result`; `session` with `verified`, `holds`, `readings`; `summary`) and its exit code.
- `node scripts/corpus.mjs check --corpus <dir> --facts <dir>`, the preflight's corpus lane (`range.test.mjs` asserts that `scripts/lanes.mjs`'s `checks` runs `scripts/corpus.mjs check`): its `FAIL corpus:` lines, its replay lines and its exit code.
- `replaySession` from `adapters/index.mjs`, the adapters' public entry, for the mapped events of one planted session.
- The recorded sets under `adapters/corpus/<agent>/<version>/tools/` and the facts files `adapters/*.facts.json`, read only. Planted corpora and facts are written to fresh folders under the system temp folder and removed after each file.

In the replay tests (`shape.test.mjs`), watch-only holds are proven only as the replay's reading: the `holds` field the replay prints, which is computed from the session's `verified` (`scripts/corpus.mjs`, `replayAll`). So those `holds` assertions can't fail apart from the `verified` ones. The live hub's behaviour is tested apart from them, in `hub.test.ts` (below): what the hub records for the session, its readings, and whether its guarded calls are still blocked.

`plant.mjs` holds the shared helpers. It hard-codes the agents as Claude Code and Codex (`AGENTS`), the two adapters whose facts list PreToolUse and Stop with `stop_hook_active`. pi (`tool_call`) and paseo (no tool hook) have neither, so an adapter added later is not picked up without editing that list. The widened facts add the new version wherever the newest covered version is listed: every list holding it gains the new one, and every entry keyed by it gets a copy under the new key.

## How to run

```
node --test tests/acceptance/47-redraft-replay/
npm run build --workspaces && npx vitest run tests/acceptance/47-redraft-replay/hub.test.ts --no-file-parallelism
npx tsc -p tests/acceptance/47-redraft-replay/tsconfig.json
```

No sign-in, network, GPU or agent binary is used. Each `.mjs` file replays or checks the whole corpus a few times (copies of about 8 MB each). `hub.test.ts` builds deep-hook with cargo, needs the built CLI, and starts one hub per session (14 in all: 8 for the four changes, 4 for the control, 2 for the Stop), so `lane.json` puts the folder on the one-at-a-time list, out of the parallel block. Run every command from the repo root, as the lanes do, so the repo's `vitest.config.ts` applies.

## Twins

Every twin is a `lines.json` in the line form of `tests/acceptance/1832/README.md`.

| Twin | What it breaks | Tests it fails |
|---|---|---|
| `defaults-reader` | `adapters/index.mjs`: a missing listed field is no reading, and a shell call's command defaults to `''` | `#47.1597fbec` (the renamed command replays `mismatch`, not `unverified`); `#47.59eef887` renamed `tool_input`, removed `session_id`, and the empty-command test; `#47.e19749bc` the Stop test; the hub's renamed `tool_input`, removed `session_id` and Stop tests (*) |
| `type-blind` | `adapters/index.mjs`: a field of the wrong type is no reading | `#47.59eef887` `tool_input.command` as an array, replay and hub (*) |
| `unknown-event-quiet` | `adapters/index.mjs`: an unknown `hook_event_name` reads verified, with no reading | `#47.59eef887` unknown `hook_event_name`, replay and hub (*) |
| `unknown-field-strict` | `adapters/index.mjs`: a field the facts don't list makes the payload unverified | `#47.59eef887` added unknown field |
| `replay-never-fails` | `scripts/corpus.mjs`: replay exits 0 unless a payload has no expected events | `#47.1597fbec` |
| `first-session-only` | `scripts/corpus.mjs`: the check looks for each listed hook in a version's first session only | `#47.13b96768` clean set |
| `unclean-widens` | `scripts/corpus.mjs`: the check lets a range cover a version whose set doesn't replay clean | `#47.13b96768` unclean set |
| `watch-only-always` | `packages/hub/src/hookmap.ts`: every session's holds are watch-only, whatever its version | `#47.59eef887` hub, intact and added field |
| `missing-set-skipped` | `scripts/corpus.mjs`: the check skips a covered version with no recorded set | `#47.e19749bc` no recorded set |

(*) The hub tests reach these twins only through the hub's use of the adapters' `mapHook` result (`verified`, `readings`; `packages/adapters` returns both to the hub). At the base the hub reads neither, except `unlisted_value`: see `BASE-FAILURE.txt`. A hub that reads them fails these tests on these twins. A hub that verified payloads some other way would not, and no line twin can be written ahead of code that doesn't exist yet.

## Not run here

The suite was not run where it was drafted; it is read on the Spark. At main c48d119468 `scripts/corpus.mjs` and `adapters/index.mjs` already have the behaviours the `.mjs` tests check, so those tests are expected to pass on the base. `BASE-FAILURE.txt` gives the reasoning (unrun) for why the hub tests are expected to fail there.
