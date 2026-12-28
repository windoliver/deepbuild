# #47 blind redraft: payload shapes, version ranges and the corpus check

A blind redraft of four of #47's acceptance criteria, written from the issue, the technical design ("What each agent gives us, and the limits we design around", "Hooks are evidence, not a state machine", "How we know version 0 works", "Dogfooding") and the code at main c48d119468, without the first draft in `tests/acceptance/47/`.

## What is tested

| ID | Criterion | Tests |
|---|---|---|
| `#47.1597fbec` | A changed payload shape makes an adapter test fail, not a live session | `shape.test.mjs`: the recorded corpus replays PASS; the same recorded Bash PreToolUse with `tool_input.command` renamed to `tool_input.cmd`, for every covered Claude Code and Codex version, makes the replay exit 1 with verdict FAIL, that payload `unverified` (not a silent `mismatch`) naming `tool_input.command`, and the live mapping of it (`replaySession`) unverified with the payloads before it still verified |
| `#47.59eef887` | Renamed `tool_input`, removed `session_id`, `tool_input.command` as an array and an unknown `hook_event_name` each mark the session unverified and its holds watch-only, naming the field; an added unknown field changes nothing; a defaults reader's empty command fails naming the field | `shape.test.mjs`: one test per change, each over every covered version of both adapters (the session line's `verified: false`, `holds: "watch-only"`, a reading naming the field and the version; the payload line `unverified`); one test that an added unknown field replays `match`, verified, holds `active`, with the same mapped events as the recorded payload; one test that the renamed `tool_input` maps to no event with an empty `command` and reads unverified, naming `tool_input` |
| `#47.13b96768` | A new agent version's recorded fixtures pass before its facts' version range widens to cover it | `range.test.mjs`: facts widened to a new version (`2.1.999` for Claude Code, `0.999.0` for Codex, each a copy of its newest covered version's entries) with a recorded set for it that replays clean: no FAIL line names the version and its sets replay verified, holds active, every payload `match`; the same widened facts with a set whose Stop lost `stop_hook_active`: the check exits non-zero and a FAIL line names the version |
| `#47.e19749bc` | The preflight fails a facts range covering a version with no recorded set, naming the version; a Stop with `stop_hook_active` removed records the stop unverified with one health reading naming the field | `range.test.mjs`: `scripts/lanes.mjs`'s `checks` holds a lane running `scripts/corpus.mjs check`, and the widened facts over the corpus with no set for the new versions make that check exit non-zero with a FAIL line naming each version. `shape.test.mjs`: the recorded Stop of every covered version with `stop_hook_active` removed replays `unverified`, adds exactly one reading to its session (against the same session with the Stop intact), naming `stop_hook_active` and the version, and still maps to one `agent.stop` |

## Surfaces

- `node scripts/corpus.mjs replay [--corpus <dir>] [--facts <dir>]`: its JSON lines (`payload` with `case`, `verified`, `result`; `session` with `verified`, `holds`, `readings`; `summary`) and its exit code.
- `node scripts/corpus.mjs check --corpus <dir> --facts <dir>`, the preflight's corpus lane (`range.test.mjs` asserts that `scripts/lanes.mjs`'s `checks` runs `scripts/corpus.mjs check`): its `FAIL corpus:` lines, its replay lines and its exit code.
- `replaySession` from `adapters/index.mjs`, the adapters' public entry, for the mapped events of one planted session.
- The recorded sets under `adapters/corpus/<agent>/<version>/tools/` and the facts files `adapters/*.facts.json`, read only. Planted corpora and facts are written to fresh folders under the system temp folder and removed after each file.

Watch-only holds are proven only as the replay's reading: the `holds` field the replay prints for a session. That field is computed from the session's `verified` (`scripts/corpus.mjs`, `replayAll`), so the `holds` assertions can't fail apart from the `verified` ones. Live hub behaviour is not tested here. The design frames this criterion as recorded payloads replayed against the adapters, and the hub is not one of the surfaces its criteria name.

`plant.mjs` holds the shared helpers. It hard-codes the agents as Claude Code and Codex (`AGENTS`), the two adapters whose facts list PreToolUse and Stop with `stop_hook_active`. pi (`tool_call`) and paseo (no tool hook) have neither, so an adapter added later is not picked up without editing that list. The widened facts add the new version wherever the newest covered version is listed: every list holding it gains the new one, and every entry keyed by it gets a copy under the new key.

## How to run

```
node --test tests/acceptance/47-redraft-replay/
```

No sign-in, network, GPU or agent binary is used. Each file replays or checks the whole corpus a few times (copies of about 8 MB each).

## Twins

Every twin is a `lines.json` in the line form of `tests/acceptance/1832/README.md`.

| Twin | What it breaks | Tests it fails |
|---|---|---|
| `defaults-reader` | `adapters/index.mjs`: a missing listed field is no reading, and a shell call's command defaults to `''` | `#47.1597fbec` (the renamed command replays `mismatch`, not `unverified`); `#47.59eef887` renamed `tool_input`, removed `session_id`, and the empty-command test; `#47.e19749bc` the Stop test |
| `type-blind` | `adapters/index.mjs`: a field of the wrong type is no reading | `#47.59eef887` `tool_input.command` as an array |
| `unknown-event-quiet` | `adapters/index.mjs`: an unknown `hook_event_name` reads verified, with no reading | `#47.59eef887` unknown `hook_event_name` |
| `unknown-field-strict` | `adapters/index.mjs`: a field the facts don't list makes the payload unverified | `#47.59eef887` added unknown field |
| `replay-never-fails` | `scripts/corpus.mjs`: replay exits 0 unless a payload has no expected events | `#47.1597fbec` |
| `first-session-only` | `scripts/corpus.mjs`: the check looks for each listed hook in a version's first session only | `#47.13b96768` clean set |
| `unclean-widens` | `scripts/corpus.mjs`: the check lets a range cover a version whose set doesn't replay clean | `#47.13b96768` unclean set |
| `missing-set-skipped` | `scripts/corpus.mjs`: the check skips a covered version with no recorded set | `#47.e19749bc` no recorded set |

## Not run here

The suite was not run where it was drafted; it is read on the Spark. No `BASE-FAILURE.txt`: at main c48d119468 `scripts/corpus.mjs` and `adapters/index.mjs` already carry these behaviors, so the suite is expected to pass on the base.
