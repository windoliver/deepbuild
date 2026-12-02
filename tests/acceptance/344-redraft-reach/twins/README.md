# Twins for the 344-redraft-reach test

Both are whole-file copies of the base's `packages/hub/src/rules.ts` (`9d4bff866`) with one place changed. `../twins.json`
maps both to `#344.ba9f0acc`. Laid over the base (or the change), the hub and CLI are rebuilt (`npm run build -w
packages/hub -w packages/cli`) and `node node_modules/vitest/vitest.mjs run tests/acceptance/344-redraft-reach/` is run.

| Twin | The wrong program | Where the test fails |
|---|---|---|
| `counts-every-session` | In `reachOf`, `const inside = …covers(scope, …)…` becomes `const inside = Array.isArray(paths);` (the parameter renamed `_scope`): every tool call of a session in the repo counts, whatever the scope. | The first `expect`: "the preview of packages/dev/** counts 40 of the month's 40 sessions …", `expected 40 to be 12`. |
| `double-star-one-level` | In `globMatches`, a trailing `**` compiles to `[^/]*` instead of `.*`, so `packages/dev/**` reaches only files directly in `packages/dev/`. | The first `expect`: "the preview of packages/dev/** counts 4 of the month's 40 sessions …", `expected 4 to be 12` (only the four sessions that edited `packages/dev/README.md`). |

If the change's `rules.ts` no longer builds beside the base's copy, make the same one-place change in the change's own
reach preview (count every session of the repo; or let a trailing `**` cross no folder) and replace the twin file; the
test stays as it is.
