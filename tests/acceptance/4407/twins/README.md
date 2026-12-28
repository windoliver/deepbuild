# The twin for the 4407 tests

No implementation existed when these tests were drafted, so no twin folder is here yet. A twin is the merged
implementation with exactly one rule broken, kept as its wrong lines in `twins/<name>/lines.json` (the line form,
`tests/acceptance/1832/README.md`), never as a whole copy of a file. Its `find` lines are the fix's own, so the
implementer writes them; `twins.json` already names the twin for all three criteria.

| Criteria | Twin | Replaces | The one rule it breaks | Tests it fails, and where |
|---|---|---|---|---|
| `#4407.f552e55d`, `#4407.c5582e0a`, `#4407.8784e06b` | `json-parse-unguarded` | `packages/hub/src/mcp.ts`, in `Hub::connect` | `JSON.parse(text)` is left unguarded, as on the merge base: it runs on every line the hub sends, a blank one included, with no `try/catch` around it, and nothing catches what `handle()` throws, so the `handled` chain is `handled.then(() => handle(lines))` with no `.catch`. Everything else is as shipped | `blank-line.test.ts` (both tests) and `planted.test.ts` at the reply after the blank line; `malformed-line.test.ts` at the two failed answers within 500 ms |

The twin is the merge base's lines 126 to 141 of `mcp.ts`. Two weaker readings don't count as this twin, since each
passes one of the two behaviours:

- `JSON.parse(text)` with no `try/catch` but with `.catch(() => fail())` kept on the chain fails the malformed line
  promptly and reconnects, so it passes `malformed-line.test.ts`.
- `JSON.parse(text)` with no `try/catch` but with blank lines skipped before it passes `blank-line.test.ts`.

The merge base is this wrong program, and all four tests were run on it (`../BASE-FAILURE.txt`).
