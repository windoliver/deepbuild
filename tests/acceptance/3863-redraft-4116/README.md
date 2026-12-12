# #3863 blind redraft for #4116: a star inside a name

Criterion `#4116.3be7044e`: "a blind redraft holds what the Lease paragraph says of a star inside a name; a table that reads `src/*.ts` as a plain name fails it."

## What this draft was given

Issue #3863's body, issue #354's body, `docs/technical-design.md` (the Lease paragraph and Dogfooding's wrong programs and planted twins), and the source at base `08d10ec3` to find the public surfaces. No earlier tests of lease keys were read. Expected values come from the design text.

## Surface

The lease table's public entry, `openLeases` from `packages/leases/src/index.ts`, over a real record from `openRecord` in a temp folder. Every ask is on the core's `path` kind, which `openLeases` declares with `match: glob` ("file paths by glob"), host `local`, holders `session:A` and `session:B`, both exclusive. Each pair gets a fresh record and table.

## Tests (all in `star-in-name.test.ts`, every name tagged `#4116.3be7044e`)

1. **Granted, held and recorded under its settled key.** `./src//*.ts/` is granted with key `src/*.ts`; `leases()` shows that one lease held under `src/*.ts`; the record's `lease.acquired` events on `path` name `src/*.ts` only; then B's `src/a.ts` is refused, naming A's lease. Design: "A path key is settled when it is asked, and the settled key is what is compared, held and recorded: empty and `.` segments are dropped, so `./`, a doubled slash and a trailing slash change nothing".
2. **Refused as held, both orders** (reason `held`, holders = the first lease): `src/*.ts`/`src/a.ts`, `src/api/routes.ts`/`src/api/*.ts`, `src/a*`/`src/*.ts` (both match `src/a.ts`), `src/*.ts`/`src/**`. Design: "A segment is a name, `*`, `**` or a name with stars inside it, each star any run of the name's characters, so `src/api/*.ts` overlaps `src/api/routes.ts`" and "A lease is refused while another holder's lease could match the same key, unless both are shared".
3. **Granted, both orders:** `src/*.ts`/`src/a.md`, `src/api/routes.ts`/`src/api/*.md`, `src/api/*.ts`/`src/api/*.md`, `src/*.ts`/`src/lib/a.ts` (a star stays inside its segment), `src/*.ts`/`lib/a.ts`. Design: "... overlaps `src/api/routes.ts` and not `src/api/*.md`"; a star runs over "the name's characters", so not over `/`.
4. **A `..` taking back a starred segment is refused.** `src/*.ts/../a.ts` rejects with an error naming `src/*.ts/../a.ts`; no `path` lease is held and none recorded. Design: "A key is refused, naming it as written, when it ... has a `..` that would take back a segment with a star."

## Twins

Each is in line form under `twins/<name>/lines.json`, one edit to `packages/leases/src/index.ts`, and all four are listed under `#4116.3be7044e` in `twins.json`. Every test fails at an assertion on at least one of them; the base passes all 20.

- `star-as-plain-name`: `named` compares two names as plain strings, keeping only a lone `*` as any name, so `src/*.ts` is the literal name `*.ts`. Fails test 1 and the refusals in 2 that rest on a star inside a name (7 tests).
- `starred-name-overlaps-all`: a key with a star inside a name overlaps every key. Fails every granted pair in 3 (10 tests). Ruled out by "overlaps `src/api/routes.ts` and not `src/api/*.md`".
- `double-star-skips-starred-name`: `**` takes only names without stars, so `src/**` and `src/*.ts` don't meet. Fails the `src/*.ts`/`src/**` pair in 2 (2 tests). Ruled out because `src/a.ts` matches both, and "A lease is refused while another holder's lease could match the same key".
- `dotdot-past-star-settles`: the check on a `..` after a starred segment never fires, so `src/*.ts/../a.ts` settles to `src/a.ts` and is granted. Fails test 4 (1 test).

## Run

```
node node_modules/vitest/vitest.mjs run tests/acceptance/3863-redraft-4116
node node_modules/typescript/bin/tsc -p tests/acceptance/3863-redraft-4116
```
