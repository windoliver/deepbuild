# #47 blind redraft: `deep explain` and the corpus secret scan

A blind redraft for two criteria of #47 (fixture corpus), written from the issue, `docs/technical-design.md` and the
repository at main `c48d119468` only. It never saw any other draft for #47.

| ID | Criterion | Test |
|---|---|---|
| `#47.9e03b1e8` | `deep explain <session>` names the mapping rule and the agent version behind each event | `explain.test.mjs` |
| `#47.8f0e2354` | A secret scan over the corpus finds nothing | `secrets.test.mjs` |

## What is tested

**`#47.9e03b1e8`.** Every recorded session under `adapters/corpus/<agent>/<version>/<session>/` (a folder holding
`session.json`) is explained twice through the built CLI, `node packages/cli/dist/main.js explain <folder> --json` and
the same without `--json`. The expected events are the corpus's own `expect` lists in `events.jsonl`, which the
corpus README says are written from each agent's documentation and reviewed, never produced by the adapter. For each
expected event, in order:

- the JSON form gives one line, with the `events.jsonl` line it came from and the expected `kind`;
- its `version` is the session's agent version (`session.json` and the folder name agree on it), and its `facts` is
  `adapters/<agent>.facts.json`;
- its `rule` is a JSON Pointer that resolves in that facts file, and the entry it names is the one that decides the
  event. The criterion and the design ("`deep explain <session>` shows why each event was read the way it was") ask
  for the rule; that it is a JSON Pointer into the facts file comes from the code (the header of
  `adapters/index.mjs`), and the `--json` field names (`line`, `kind`, `rule`, `facts`, `version`) from
  `packages/cli/src/main.ts`'s `explain`. A tool-kinds entry must
  be the one the facts give the payload's `tool_name` (by exact name, then prefix, then `otherwise`, as `toolKinds`'
  `readBy` says), and for `tool.before` its value is the event's `kind`; `/patch` must cover a call that runs a patch;
  a `questionTools` entry must name the call's tool; `/mapping/common/subagent` must be behind a `from: subagent`
  prompt; an entry keyed by `hook` that carries no value of its own (such as a rule-load entry's `loadEvent`) must
  name the payload's `hook_event_name`; any other entry must itself give the event's kind, or its `from`, `cause` or
  `state`;
- the words form gives one line per event that names `adapters/<agent>.facts.json`, the same rule, and
  `(<agent> <version>`.

A `session.json` whose version differs from its folder's is reported apart, as a corpus fault.

**`#47.8f0e2354`.** `gitleaks detect --no-git` with the repo's rules (`packages/evidence/gitleaks/gitleaks.toml`) is run
over a copy of `adapters/corpus` with a private key (built at run time, clearly fake) planted in it, and must report
that key under rule `private-key`; then over `adapters/corpus` itself, and must exit 0 with an empty report. Without
the gitleaks binary on PATH the test fails with `BLOCKED` in its message; it never skips or passes.

## Surfaces

- `packages/cli/dist/main.js explain` (`deep explain`, the CLI's public entry), run with `HOME` set to a fresh
  temporary folder and no `DEEP_*`, `CLAUDE_*` or `CODEX_*` variables (gitleaks runs with the same environment). A missing build fails with `BLOCKED`.
- `adapters/corpus/**` and `adapters/<agent>.facts.json`, read as files.
- The `gitleaks` binary with `packages/evidence/gitleaks/gitleaks.toml`, as `scripts/corpus.mjs record` runs it.

## Running

```
npm run build --workspaces
node --test tests/acceptance/47-redraft-explain/
```

The explain test starts the CLI twice per recorded session (about 110 sessions), eight at a time. The secret test
needs gitleaks 8.25 or newer on PATH.

## Twins

Each twin is kept as lines (`tests/acceptance/1832/README.md`, "The line form"), listed in `twins.json`.

| Twin | What it breaks | Fails |
|---|---|---|
| `explain-names-deep-version` | `packages/cli/src/main.ts`: explain prints DeepBuild's own version (`version()`) in place of the session's agent version, in both forms | `#47.9e03b1e8` (version check) |
| `explain-first-event-only` | `packages/cli/src/main.ts`: explain prints only a payload's first event, so a Codex goal continuation's opening `user.ask` plus its hook's own event loses one | `#47.9e03b1e8` (line count) |
| `origin-rule-names-otherwise` | `adapters/index.mjs` `origin()`: no origin rule is ever found to match (`const index = -1;`), so a prompt names `origin/otherwise` | `#47.9e03b1e8` (rule check: `otherwise` gives `unknown`, not the event's `from`) |
| `call-rule-names-otherwise` | `adapters/index.mjs`: every tool call names `/toolKinds/otherwise`, even a tool the table lists | `#47.9e03b1e8` (rule check: not the tool kinds entry for the tool) |
| `mapping-rule-drops-hook` | `adapters/index.mjs`: an event mapped by its hook's entry names `/mapping` in place of `/mapping/<hook>` | `#47.9e03b1e8` (rule check: the entry gives no kind) |
| `corpus-keeps-private-key` | `adapters/corpus/codex/0.160.0/patches/session.json` gains a `note` holding a (fake) private key block, a redaction miss | `#47.8f0e2354` (the corpus scan reports `private-key`) |
| `rules-miss-private-keys` | `packages/evidence/gitleaks/gitleaks.toml`: the `private-key` rule's regex can no longer match a key | `#47.8f0e2354` (the planted key goes unreported) |

The planted key in `corpus-keeps-private-key/lines.json` writes the space in its `BEGIN` line as `\u0020`, so the twin
file holds no key-shaped text while the corpus file it writes does.
