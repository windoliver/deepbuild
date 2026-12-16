# Blind redraft b of #412's AC2 and AC3: the tool list's descriptions, errors, strict schemas and powers

Written blind from the issue, the design section "Five ways in, all onto the same core" and the owner's approved
reading of the two criteria (2026-12-15, "Approve (b)"), and the product. Run with `npx vitest run
tests/acceptance/412-redraft-b`; no build, binary or hub is needed. The suite reads `packages/hub/tools.json` and
`packages/hub/src/tools.ts` at the issue's base `bc551de7d` through `git show`, so it needs a clone holding that commit.

| Criterion | Test title | Twin |
|---|---|---|
| `#412.75a98e00` | `#412.75a98e00 every new tool says what its result does not prove, refuses in the shared error shape, and publishes a schema the strict validators take` | `kinds-description-proves`: deep_kinds' description in `packages/hub/tools.json` loses its "does not prove" sentence |
| `#412.252096c0` | `#412.252096c0 no listed tool takes an agent's code to run, drives a live editor or your app, or answers, decides or overrules` | `kinds-takes-source`: `packages/hub/src/tools.ts` gives deep_kinds a `source` field described as Rust source the hub compiles and runs |

## What the tests read

- The tool list is what `deep mcp` and the hub publish: `toolList()` (the `deep` server) and `actionToolList()`
  (`deep-actions`) in `packages/hub/src/tools.ts`.
- A new tool is one the issue's base did not list (the owner's reading): a name that is neither a key of the base's
  `packages/hub/tools.json` nor a tool of the base's `ACTION_SCHEMAS`. deep_kinds must be among them.
- Errors are the hub's refusals of a new tool's calls, from `checkArguments`, the check every call passes: a misspelt
  tool name, arguments that aren't an object, an unlisted field, each required field left out, each field of the
  wrong type, outside its enum and outside its pattern. Each refusal, its `next` left out as `deep mcp` sends it in a
  block of its own, must validate against the newest `error@<major>` the contracts publish.
- The strict validators are the published rules of Anthropic's strict tool use and OpenAI's strict function calling,
  applied to every listed tool's input schema (`strict-validators.ts`).
- AC3 judges each input field by what its schema and description say it carries; a field that carries a path, a
  digest, a hash, a name, an ID or a handle carries no code.
