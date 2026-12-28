# Twins for the 344-redraft-reach test

Both twins are in the line form (`tests/acceptance/1832/README.md`, "The line form"): each folder holds one `lines.json`
of whole-line `find`/`wrong` edits in `packages/hub/src/rules.ts`, written against that file at `7b954412a`. Each `find`
matches at exactly one place. `../twins.json` maps both to `#344.ba9f0acc`. The lane lays a twin over the change,
rebuilds the hub and CLI, and runs `node node_modules/vitest/vitest.mjs run tests/acceptance/344-redraft-reach/`.

| Twin | The wrong program | Where the test fails |
|---|---|---|
| `counts-every-session` | Two edits in `reachOf`: its `scope` parameter becomes `_scope`, and `const inside = …covers(scope, …)…` becomes `const inside = Array.isArray(paths);`. Every tool call of a session in the repo counts, whatever the scope. | The first `expect`: "the preview of packages/dev/** counts 40 of the month's 40 sessions …", `expected 40 to be 12`. |
| `double-star-one-level` | One edit in `globMatches`: a trailing `**` compiles to `[^/]*` instead of `.*`, so `packages/dev/**` reaches only files directly in `packages/dev/`. | The first `expect`: "the preview of packages/dev/** counts 4 of the month's 40 sessions …", `expected 4 to be 12` (only the four sessions that edited `packages/dev/README.md`). |

The parameter rename keeps the first twin compiling under packages/hub's `noUnusedParameters`; `covers` and `relative`
still have other callers in the file. If main changes these lines so a `find` no longer matches, the twin reads BLOCKED
in the before lane; rewrite its `find` and `wrong` against the new lines, and leave the test as it is.
