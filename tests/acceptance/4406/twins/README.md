# The twins for the 4406 tests

No implementation existed when these tests were drafted, so no twin folder is here yet. A twin is the merged
implementation with exactly one rule broken, kept as its wrong lines in `twins/<name>/lines.json` (the line form,
`tests/acceptance/1832/README.md`), never as a whole copy of a file. Its `find` lines are the fix's own, so the
implementer writes them, and only them and their `wrong` lines; `twins.json` already names both twins.

Both twins edit `packages/supervisor/src/egress.ts`, inside `openEgress()`'s `inner` server, and nothing else.

| Twin | Criteria | The one rule it breaks | Tests it fails, and where |
|---|---|---|---|
| `host-check-omitted` | `#4406.8e0e558c`, `#4406.a13339e4` | A request's `Host` header is never compared with the tunnel's `target`: the lines that refuse `host-mismatch` are gone (`wrong` is empty, or the condition is false). Everything else is as shipped: the upstream `Host` is still set from `target`, an absolute-form URL with another authority is still refused, a stand-in in a header name is still refused | `host-mismatch.test.ts` at its first `expect`: status 200, `refused` `[]`, and the upstream received the request with `authorization: Bearer <FAKE_VALUE>`. `planted.test.ts` at its `expect`: statuses `[200, 403]`, `refused` `['stand-in-in-header-name']`, one request upstream |
| `header-name-check-omitted` | `#4406.8d2ad1a2`, `#4406.a13339e4` | A stand-in inside a header name is never refused: the lines that refuse `stand-in-in-header-name` are gone, so the request falls through to value substitution as on the merge base. Everything else is as shipped, the `Host` check included | `header-name.test.ts` at its `expect`: status 200, `refused` `[]`, and the upstream received `x-deep_standin_…: 1`. `planted.test.ts` at its `expect`: statuses `[403, 200]`, `refused` `['host-mismatch']`, one request upstream |

Neither twin touches `hostPort()` or `ipBytes()`: `#4406.13c87b5b`'s wrong program is the merge base, where both of
`ipv6.test.ts`'s tests fail, and it names no twin.

Readings that don't count as these twins:

- A `host-check-omitted` that also stops setting the upstream `Host` from `target` breaks two rules. The tests fail on
  it too, but a twin breaks one.
- A `header-name-check-omitted` that counts a stand-in in a header name toward `stand-in-twice` or strips the header
  still refuses or never forwards the name, so `header-name.test.ts` could pass on it. The twin forwards the header.

The merge base lacks both rules at once, and all five tests were run on it (`../BASE-FAILURE.txt`). In the before lane
a test that fails at its assertion on the merge base needs no twin run (`scripts/proof-runs.mjs`); criterion 4 asks for
the planted programs all the same, so the implementer lays each twin and shows `host-mismatch.test.ts`,
`header-name.test.ts` and `planted.test.ts` failing as the table says.
