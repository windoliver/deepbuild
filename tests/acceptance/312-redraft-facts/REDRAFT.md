# Blind redraft of #312's facts criterion

This folder is a blind redraft of the tests for one part of #312's criterion "The adapter contract adds `doctor()` and versioned facts, `adapter.facts@1`, that name the agent versions they cover, both required, each facts field naming the core rule that reads it (…) with a conformance case": the shipped Claude Code and Codex facts files are valid versioned facts that name the agent versions they cover. The issue gives the criterion no ID; its tests carry the tag `#312.facts`.

I wrote it without seeing the first draft in `tests/acceptance/312/`, any other `tests/acceptance/312*` folder, any `scripts/known-failures.json` entry that names 312, or the history of those paths. I was not told why the first draft is being redrafted.

## What I read

- Issue #312's body.
- At base `98464c189`:
  - `node scripts/design-section.mjs 'docs/technical-design.md#extension-api-typescript-in-process'`
  - `node scripts/design-section.mjs 'docs/technical-design.md#hook-protocol-deep-hook-and-the-hub'`
- `AGENTS.md` and `GLOSSARY.md`.
- In the base, as product surfaces:
  - `adapters/claude-code.facts.json` and `adapters/codex.facts.json`, and the list of the other `adapters/*.facts.json` files' top-level keys
  - `adapters/index.mjs`: `verify` and `mapHook`
  - `packages/adapters`: `README.md`, `package.json`, `src/index.ts`, `src/facts.ts` and `src/types.ts`
  - `packages/contracts`: `README.md`, `src/index.ts`, `src/runtime.ts`, `src/schemas.ts`, and the `adapter.facts@1`, `@9` and `@14` schemas (their required fields, `versions`, `schema`, `agent`, `hookTimeouts` and `$defs`)
- The repo's suite conventions: `tests/acceptance/358-redraft-2956/` (`README.md`, `REDRAFT.md`, `twins.json`, `lane.json`, a twin's `lines.json`), `tests/acceptance/3334/twins/README.md`, `tests/acceptance/40/twins.json` and its test imports, `tests/acceptance/1030/tsconfig.json`, the imports in `tests/acceptance/2645/helpers.ts`, a few other suites' `lane.json`, and how `scripts/proof-runs.mjs` lays a twin's `lines.json`.

See README.md for how to run it, what each test reads, and the wrong programs.
