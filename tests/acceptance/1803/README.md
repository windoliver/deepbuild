# Acceptance tests for #1803: a helper that dies leaves a reproducer

Written blind from issue #1803 as it read on December 29, 2026 (the unknown-ID criterion as reworded that day), the
design sections it links, and base commit `ee0281f002`. No implementation was seen. The implementing agent doesn't edit
these files; a dispute goes to a blind redraft (design: Dogfooding).

**Nothing here was run.** Only `node --check`, importing `helpers.mjs` and parsing the JSON files were done. There is no
`BASE-FAILURE.txt`: the base failures below are predictions from reading the base.

## Criteria, surfaces, expected values and wrong programs

| Criterion | Test file | Surface | Expected value | Wrong program | Assertion expected to fail on the base |
|---|---|---|---|---|---|
| `#1803.566bbd43` event and reproducer | `crash`, `module` | `canvas.show` on a hub, its record and evidence store | one `helper.crashed` event: `canvas_core`, signal 6, the call's hash; the call and world under that hash | the merge base | `crash`: `onlyCrash`, "the helper.crashed event is missing". `module`: "deep-show must build with ... test-crash", as the feature doesn't exist |
| `#1803.a999c777` refused the second time | `crash` | the same show twice | `helper_crashed` naming the first event; one core started | a hub that forwards the call | event count: 0, not 1 (the base starts a second core and records nothing) |
| `#1803.848c00fc` a different call | `limits` (timed) | a show of another document after the crash | answered by the second core within 2,000 ms | the merge base | `onlyCrash`: the event is missing. The base already answers the call itself |
| `#1803.95eef130` replay | `module` | `deep-show replay --crash <hash>` on two builds, then the hub on the second | SIGABRT; then exit 0; then the call is answered | the merge base | the build with `test-crash` fails |
| `#1803.2d2c18cc` standard error | `crash` (two) | the evidence file the event's `stderr` names | home path as `~`, no token; the last 64 KiB and one truncation note | a helper that writes 10 MiB (in `test-core.mjs`); the merge base | `onlyCrash`: the event is missing |
| `#1803.d6e7ea50` decode worker | `crash` | `test.decode` on a hub, its record | the same data fields, signal 6, `call` the file's SHA-256 | the merge base | `onlyCrash` for the canvas core's crash, before the decode worker starts |
| `#1803.60cb0263` an agent's answer | `crash` | `deep_show` on a bound session's `mcp` connection | `code` is `helper_crashed`, naming `ev:<hash>` | a reply of `unavailable` | `assertRefused`: the field `code` reads `unavailable` |
| `#1803.6e9c3050` budget, clean exit | `budget` (timed, Mac), `crash` | `canvas.revisions` on a hub of each checkout; the record after a clean stop | under 50 µs added at p95; no further event | the merge base for the clean exit; a synchronous write per call for the budget | `onlyCrash`: the event is missing. `budget` is `BLOCKED` off macOS or without a base checkout |
| `#1803.92b3f288` a stall | `crash`, `module` | two bound sessions, a deadline set by the test | `helper_timeout` naming `ev:<hash>`; that core gone; the second session answered | the merge base | `crash`: the field `code` reads `unavailable`. `module`: the build with `test-crash` fails |
| `#1803.ac9ad2c8` the stall sent again | `limits` (timed) | the same show twice | `helper_crashed` naming the first event within 1,000 ms; one core started | a hub that forwards the call | event count: 0, not 1 |
| `#1803.38270f1e` an unknown ID | `extra-line` | 10 `canvas.revisions` calls in turn; the record's readings | each call's own answer or `canvas_core_exited`; one reading for each core | `twins/pairs-by-arrival-order` | **passes on this base**, which already holds #3824; on the twin it fails at "call 1 must get its own answer" |
| `#1803.4b121e22` not executable | `crash` | two shows on a hub whose core file has mode 644 | `unavailable` naming the canvas core and `EACCES`, twice; the hub still runs | the merge base | `assertRefused`: the answer doesn't name `EACCES` |

## Twins

`twins/pairs-by-arrival-order/lines.json` edits one line of `packages/hub/src/canvas.ts` that exists at the base. If the
change rewrites that line, the twin reads `BLOCKED` and needs a blind redraft.

These wrong programs change code that doesn't exist at the base, so they are described and not planted. The tests named
already fail on the merge base:

- **Forwards the refused call** (`a999c777`, `ac9ad2c8`): the lookup of a kept reproducer always finds none, so the
  second identical show reaches a fresh core. Expected failure: two events, both IDs named.
- **Bare `unavailable`** (`60cb0263`): the refusal for the call that killed the core keeps its text and handle, and its
  `code` is `unavailable`. Expected failure: the field `code`.

The 10 MiB helper is not a twin: it is the stand-in core's answer to the item `flood`.

## Surfaces assumed where the issue is silent

1. **Event kind** `helper.crashed`, for a helper that died and for one stopped at its deadline.
2. **Event data**, the same fields for every helper: `helper` (`canvas_core`, `decode_worker`), `build` (64 lower-case
   hex digits), `exit` (whole number or null), `signal` (whole number or null), `call` (SHA-256), `stderr` (SHA-256 of an
   evidence file).
3. **The reproducer** is the evidence file at `~/.deepbuild/evidence/<ab>/<rest>` named by `call`: JSON with the members
   `call` and `world`, whose own SHA-256 is that name. For the decode worker, `call` is the SHA-256 of the file's bytes.
4. **The handle** is `ev:<call>`, the record's handle for evidence, anywhere in the refusal.
5. **Naming the event** is its ID anywhere in the refusal.
6. **Refusal codes** are the refusal's own `code`: `helper_crashed`, `helper_timeout`, `unavailable`.
7. **The truncation note** is one line of the standard error file that holds the word `truncated`; the 64 KiB cap is on
   the other lines.
8. **A scrubbed home path** reads `~/scene.json`.
9. **The test canvas module** is `test.crash`, with the kind `test.crash@1` and no params. An item with the ID and name
   `boom` aborts the process; one named `stall` never returns. deep-show's feature `test-crash` holds it, and
   `test-crash-fixed` holds it with the abort removed. No shipped build has either.
10. **`deep-show replay --crash <hash>`** reads `$HOME/.deepbuild/evidence` with no other argument. "The same signal"
    means the process itself ends on SIGABRT.
11. **`test.decode {path, out}`**, a hub method for `cli` connections, served only with `DEEP_HUB_TEST_DECODE=1`, as
    `test.clock` is with its variable. It runs the decode a job's tool asks for. The base's only route to the hub's
    decode worker is a job tool of a hosted video model.
12. **The controlled clock** is the base's `DEEP_HUB_TEST_CANVAS_DEADLINE_MS`, set to 5 s and 20 s here.
13. **`DEEP_BASE_CHECKOUT`** names a built checkout of the merge base, for the budget.
14. **The start error** is named by its code, `EACCES`.
15. **The hub finds the helper through** `packages/hub/dist/deep-show`, starts it with `child_process.spawn`, and reads
    it for its digest through `node:fs`. `canvas-boundary.mjs` puts the test's program there on all of these.

## The stand-in and the real core

`module.test.mjs` runs the real canvas core. The other files run `test-core.mjs`, a stand-in that keeps the core's line
protocol and really dies on SIGABRT, so they need no deep-show build and prove only the hub's side.

## How to run

```sh
npm ci --ignore-scripts
npm run build --workspaces
cargo build --locked -p deep-show -p deep-hook
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/1803/<file>.test.mjs
DEEP_BASE_CHECKOUT=<built merge base> node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/1803/budget.test.mjs
```

`module.test.mjs` runs cargo three times: one build for each feature, then the default build put back in `target/`.
Every home folder is a temporary one, and every process is stopped by its PID.

## What these tests don't prove

- The 60 s default deadline: no test waits it out.
- The panel host's and the sandbox service's events: the Scope names both helpers, and no criterion does.
- The decode worker dying on a real media file: the stand-in dies on a planted text file.
- That a replay uses the kept world: only its exit status is read.
- "On the merge base the second show is never answered" and "the hub's process ends": this base holds #3927's deadline
  and a listener for the start error, so it fails those criteria at the assertions above.

## BLOCKED

None.
