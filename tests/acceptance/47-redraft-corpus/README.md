# #47 blind redraft: the fixture corpus

Acceptance tests for four criteria of #47 (Fixture corpus: recorded hook payloads and transcripts per agent version),
written blind from the issue, `docs/technical-design.md` and the repository at main `c48d119468`, this commit's parent.

| ID | Criterion |
|---|---|
| `#47.fc36112e` | Every event an adapter handles has at least one fixture per supported agent version |
| `#47.827e6ab1` | The corpus holds a Claude Code `/loop` iteration, a background subagent's report and a message from another session as UserPromptSubmit payloads with their transcripts, and a Codex patch with indented markers and one sent through the shell tool, so the ask rule and the patch paths are tested on recorded data |
| `#47.c249bd52` | The corpus also holds a Codex goal's continuation, a Codex heartbeat and the Claude desktop app's resume prompt, each as the hook payload that opens its turn with its transcript, each stored with the `user.ask` event it must map to, `from: continuation`; an adapter that maps any of them to `person` fails the replay, naming the payload |
| `#47.fc65f49c` | Each corpus payload is stored with the events it must map to, written from the agent's documentation or schema and reviewed, never produced by the adapter under test, and the replay compares the two field by field |

## Surfaces

- `adapters/corpus/<agent>/<version>/<session>/` (`session.json`, `events.jsonl`, `transcript.jsonl`), read as files.
- `adapters/*.facts.json`: `versions` and `events.versions` say which versions an adapter supports and which hook events
  it handles in each.
- `adapters/index.mjs`, the adapters' public entry: `replaySession`.
- `node scripts/corpus.mjs replay [--corpus <dir>] [--facts <dir>]` and `node scripts/corpus.mjs check`, run as child
  processes on the real corpus or on copies in a temporary folder, planted by the test.

Expected values come from the issue and the design: the prompt origins of the ask rule (`scheduled`, `subagent`,
`session`, `continuation`), the marker text the agents' apps write (`The app was quit while you were working.`,
`<heartbeat>`, `<codex_internal_context source="goal">`), Codex's shell tool `Bash`, and the patch-path rule (every
`Add File`, `Update File`, `Delete File` and `Move to` line, indented or not, resolved against `cwd` or a leading `cd`,
sorted), which `helpers.mjs` computes on its own from the recorded command.

## Tests

| File | Test | ID |
|---|---|---|
| `coverage.test.mjs` | every event an adapter handles has at least one recorded fixture in each supported version | `#47.fc36112e` |
| `coverage.test.mjs` | the corpus check fails a Codex version whose set lost its fixtures of a handled event, naming version and event; the pair is taken from the data, the handled event with the fewest sessions holding it, and its lines are taken out of a copy | `#47.fc36112e` |
| `asks-patches.test.mjs` | `/loop` iteration, subagent report, other-session message: recorded prompts with transcripts, mapped to `scheduled`, `subagent`, `session` | `#47.827e6ab1` |
| `asks-patches.test.mjs` | Codex patch with indented markers and through the shell tool: an edit with every path its markers name | `#47.827e6ab1` |
| `continuation.test.mjs` | the desktop resume prompt: a desktop UserPromptSubmit with transcript, `user.ask` from `continuation` | `#47.c249bd52` |
| `continuation.test.mjs` | a Codex heartbeat: a UserPromptSubmit with transcript, `user.ask` from `continuation` | `#47.c249bd52` |
| `continuation.test.mjs` | a Codex goal continuation: the first hook of a turn with no prompt hook, with its rollout, `user.ask` from `continuation` for that turn | `#47.c249bd52` |
| `continuation.test.mjs` | facts planted to map each of the three to `person` fail the replay, naming each payload and its `from` field | `#47.c249bd52` |
| `expect.test.mjs` | every payload is stored with an `expect` list of `{kind, data}`, a `source` and a `reviewed` note | `#47.fc65f49c` |
| `expect.test.mjs` | `corpus.mjs replay` names every corpus payload, each matches, verdict PASS | `#47.fc65f49c` |
| `expect.test.mjs` | a changed nested value, a field the adapter adds, a field it leaves out and another kind each fail the replay, naming the field | `#47.fc65f49c` |
| `expect.test.mjs` | a payload with no `expect` fails; an empty `expect` passes a hook that maps to none and fails one that maps to an event | `#47.fc65f49c` |

## Running

```
node --test tests/acceptance/47-redraft-corpus/
```

No network, no agent and no sign-in: the tests read the checked-in corpus and run `scripts/corpus.mjs` with `node`.

## Twins

Each twin is a `lines.json` in the line form of `tests/acceptance/1832/README.md`.

| Twin | What it breaks | Tests it fails |
|---|---|---|
| `check-skips-missing-hooks` | `scripts/corpus.mjs check` no longer fails a version whose set lacks a handled hook | the corpus check test |
| `facts-cover-unrecorded-version` | Codex's facts support 0.170.0, which has no recorded set | every-event-has-a-fixture |
| `ignores-indented-markers` | `patchPaths` reads only marker lines at the start of a line | the Codex patch test; the full replay |
| `shell-patch-stays-shell` | a Bash command that runs `apply_patch` stays a shell call | the Codex patch test, on both the shell-tool and the indented-marker fixtures (both are Bash); the full replay |
| `report-reads-person` | a subagent's hand-back maps to `person` | the ask-rule test; the full replay |
| `loop-reads-person` | a `/loop` iteration (`turnOrigin` `scheduled`) maps to `person` | the ask-rule test; the full replay |
| `peer-reads-person` | another session's message (`origin.kind` `peer`) maps to `person` | the ask-rule test; the full replay |
| `resume-prompt-reads-person` | the desktop resume prompt maps to `person` | the resume test; the planted-person test (its control); the full replay |
| `heartbeat-reads-person` | a Codex heartbeat maps to `person` | the heartbeat test; the planted-person test (its control); the full replay |
| `goal-reads-person` | a goal's continuation maps to `person` | the goal test; the planted-person test (its control); the full replay |
| `continuation-reads-person` | a turn no prompt started opens with `person` whatever its rollout says | the goal test; the planted-person test (its control); the full replay |
| `replay-never-fails` | `corpus.mjs replay` fails only on an unverified session, never on a payload that doesn't match | the planted-person test; the field-by-field test; the no-expect test |
| `recorded-line-unwritten` | a payload with no `expect`, `source` or `reviewed`, as `record` writes one, planted as the only line of claude-code 2.1.332 `live-status`'s empty `events.jsonl` (its one empty line is the `find`), so the twin copies no recorded line, token or ID | the stored-expect test; the full replay |
| `replay-ignores-extra-fields` | the replay compares only the fields the stored events hold | the field-by-field test |
| `compares-kinds-only` | the replay compares only each event's kind | the field-by-field test |
| `replay-passes-missing-expect` | a payload with no `expect` field passes | the no-expect test |
| `empty-expect-fails` | an empty `expect` is read as no `expect` | the no-expect test; the full replay |
