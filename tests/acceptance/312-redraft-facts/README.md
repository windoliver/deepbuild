# Acceptance tests for #312.facts: the shipped Claude Code and Codex facts are valid versioned facts naming the agent versions they cover

## Criterion

From #312's Scope (the issue gives it no ID): "The adapter contract adds `doctor()` and versioned facts, `adapter.facts@1`, that name the agent versions they cover, both required, each facts field naming the core rule that reads it (hook timeouts, the continuation cap, launch flags, model family, billing detection, counting rules, question tools, transcript folders, app links and error texts) with a conformance case".

These tests cover one part of it: `adapters/claude-code.facts.json` and `adapters/codex.facts.json` are valid versioned facts that name the agent versions they cover. Every test title starts with `#312.facts`. `doctor()`, the optional operations and a third agent's adapter are not judged here.

The design (`deep.registerAdapter` in "Extension API (TypeScript, in-process)") says an adapter's facts are "adapter.facts@1 data that names the agent versions it covers, each field naming the core rule that reads it", and that a flag counts only when "the agent's version is one its facts cover". The base publishes the facts as `adapter.facts@1` to `adapter.facts@14`, each requiring `versions` (at least one) and saying "a session on another version is recorded unverified". So a facts file is judged against the published `adapter.facts` version it names, not only `@1`.

## How to run

```
npx vitest run tests/acceptance/312-redraft-facts/
```

One file, `facts.test.ts`. It reads files and calls the adapter registry in process; it starts no hub, builds nothing and needs no network. It takes well under a second.

## What each test reads

| Test | Reads | Passes when |
|---|---|---|
| `#312.facts the Claude Code and Codex facts files each name a published, frozen adapter.facts version and validate against it` | `readFacts` from `@deepbuild/adapters`; `listSchemas`, `frozenDigests` and `validate` from `@deepbuild/contracts` | each file's `schema` is `adapter.facts@<n>`, a published schema with a frozen digest, and the file validates against it with no issue |
| `#312.facts the Claude Code and Codex facts files each name the released agent versions they cover, at least one, each once` | `readFacts` | `versions` is a list of at least one released version (`major.minor.patch`, with an optional pre-release such as `-alpha.10.2`), with no version twice |
| `#312.facts every version the facts files cover has its hooks strict payload schemas, and no version they leave out has any` | `readFacts` | the versions under `events.versions` are exactly the versions in `versions`, each with at least one hook |
| `#312.facts a well-formed prompt payload maps verified on each covered version and unverified on a version the facts do not cover` | `shipped().get(<facts' agent>).mapHook` | a `UserPromptSubmit` built from each covered version's required fields maps to at least one event, verified, with no reading; the same payload on `0.0.1` maps unverified, with a reading naming `0.0.1` |
| `#312.facts each facts section the core reads names the rule that reads it and its conformance case` | `readFacts` | `hookTimeouts`, `continuation`, `launch`, `modelFamily`, `billing`, `usage`, `questionTools`, `transcripts`, `appLinks` and `errorTexts` each have a non-blank `readBy` and a `conformance` case name with no white space |
| `#312.facts the shipped registry loads Claude Code and Codex under the names their facts give, holding the facts as shipped` | `shipped()` | the registry lists each file's `agent`, loads it through registration, and its adapter holds the file's facts and versions unchanged |
| `#312.facts registration refuses Claude Code or Codex facts with no versions or an empty versions list` | `registry().register` with the shipped adapter | the shipped adapter registers in a fresh registry, and the same adapter with `versions` removed, or set to `[]`, is refused |

## Wrong programs

Each twin is a `lines.json` that changes one product file in one place; none touches a file under `tests/`. All are listed under `#312.facts` in `twins.json`.

| Twin | Changes | The fault | Tests it fails |
|---|---|---|---|
| `claude-versions-empty` | `adapters/claude-code.facts.json` | `versions` is `[]` | published version, released versions, payload schemas per version, maps verified, shipped registry, registration refuses |
| `claude-version-floating` | `adapters/claude-code.facts.json` | `2.1.308` becomes `latest`, which the schema's version pattern accepts | released versions, payload schemas per version, maps verified |
| `claude-version-twice` | `adapters/claude-code.facts.json` | `2.1.308` is listed twice, which the schema allows | released versions, payload schemas per version |
| `claude-conformance-unnamed` | `adapters/claude-code.facts.json` | `usage.conformance` is a blank `" "`, which the schema's minimum length accepts | sections name their rule and case |
| `codex-schema-unpublished` | `adapters/codex.facts.json` | `schema` names `adapter.facts@99`, which is not published | published version |
| `codex-version-without-payloads` | `adapters/codex.facts.json` | `versions` adds `0.170.0`, for which `events.versions` lists no payloads | payload schemas per version, maps verified |
| `codex-readby-dropped` | `adapters/codex.facts.json` | `hookTimeouts` loses its `readBy` | published version, maps verified, sections name their rule and case, shipped registry, registration refuses |
| `registry-skips-facts-check` | `packages/adapters/src/index.ts` | `register` throws a published shape's refusal only when it is not under `/facts`, so facts are never held to their schema | registration refuses |
| `mapping-ignores-version` | `adapters/index.mjs` | a version the facts don't list is mapped with the newest listed version's payload schemas | maps verified (`0.0.1` maps verified) |

The tests and twins have not been run on this machine; the session that started this job runs them elsewhere and writes `BASE-FAILURE.txt`.
