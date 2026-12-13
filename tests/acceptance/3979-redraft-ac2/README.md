# Blind redraft of #3979's criterion 2 (`#3979.80feba23`)

"Calling `physics.query_sync@1` a `(max_per_step + 1)`-th time traps `services` naming `physics.query_sync@1` and the
count, preserving the last good step."

A fresh run of the acceptance job for this one criterion (design: Dogfooding), written from issue #3979, the design and
commit `6a6e7ea52` (base `ec3024330e`, "Merge pull request #5111 …", with the first blind suite `tests/acceptance/3979/`
on top), by a job that saw no implementation, no diff and no dispute; none was looked for in other worktrees, branches,
stashes or pull requests. The implementing agent doesn't edit these files (AGENTS.md, Proof). One file,
`ac2-trap-past-max.test.ts`, one test titled with the criterion's ID.

## What was read

- The issue, live with `gh issue view 3979 --repo windoliver/deepbuild`; AGENTS.md; `node scripts/design-section.mjs
  --issue 3979` (Logic: between-step services: "A count over `max_per_step` traps `services`, naming the service and
  the count"; the trap kind `services {service, count}`).
- The first suite's README, `helpers.ts` and `ac2-trap-past-max.test.ts`, imported or read only, never edited.
- `tests/acceptance/548/README.md` ("deep_query's logic read"; "`logic`'s `track` and `trap`": the `logic` replay
  stops at a trap, its `steps` holding steps 0 through the trap's and none after) and `tests/acceptance/213-redraft-ac3/`
  (how an earlier redraft read a services trap and the arrays after it through deep_query's logic read).
- `tests/acceptance/213/helpers.ts` (`runShow`, `scenario`, `showCall`, `presented`, `useBuilds`, `DOC`, `SESSION`);
  `crates/deep-show/src/logic.rs` (`logic_read`: per item `steps: [{step, arrays, fuel}]` and `trap`, the item's first
  `logic.trap`), `crates/deep-show/src/picks.rs` (`logic_call`, the replay to a trap),
  `crates/deep-physics-rapier/src/cast.rs` (`handles`: a world's handle is its index among the document's worlds).

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/3979-redraft-ac2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/3979-redraft-ac2/tsconfig.json
```

The file builds `deep-show` once (`../213/helpers.ts`' `useBuilds(['show'])`) and its programs with #544's assembler.
Its folders are temporary and deleted. Nothing here depends on timing or load.

## The surface under test

From the owner's brief, used as given: the `services` field `{"physics.query_sync@1": {"max_per_step": m}}` with no
`services_at`; the import `"physics.query_sync@1" "query"` of type `(param i32 i32)` with physics.cast@1's 160-byte
request and 520-byte result; the (m + 1)-th call within one step trapping `services` with `service:
"physics.query_sync@1"` and `count: m + 1`, the item keeping its last good step's arrays.

From the first suite, imported: the gallery (`galleryScene`, a 120 Hz world beside 60 Hz items, span 2 s), its handle
probe, `syncParams`, and `flooder(request, m, 20)`: each step it writes `n` = k and `calls` = its call count, then calls
`query` m times, m + 1 times at step 20.

From the base, as #548 defines it: deep_query's logic read, `{"call": "deep_query", session, doc, "what": "logic",
"items": [<logic ID>…], "steps": [k…]}` → `logic.<id>: {steps: [{step, arrays: {"<id>.<name>": [value]}, fuel}], trap}`,
the item's bake over the document's span, each asked step's arrays as that step left them, and the item's `logic.trap`.

**This job's reading, marked as mine:** the services trap in deep_query's `trap` carries `service` and `count` beside
#548's fields, as the first suite's and #213's redraft read a services trap. No other surface is invented. Nothing here
reads the `logic` replay's step records, which stop at the trap.

## Criterion to test

| ID | Test | Asserts | Fails on |
|---|---|---|---|
| `#3979.80feba23` | items at max_per_step 3 and 1,024 … trap at step 20's (max_per_step + 1)-th call | Two flooders in one document, m = 3 and m = 1,024, read at steps 0 to 24, 60 and 119: each one trap `{item, step: 20, kind: services, service: physics.query_sync@1, count: m + 1}`; `n` k and `calls` m to step 19, then `n` 19 and `calls` m at step 20 and every step after | no trap, a clamp, a trap at the m-th call, a count over the run or shared by the document's items (a trap before step 20), another kind, a trap naming neither service nor count, the trapping step's writes kept (`n` 20, `calls` m + 1), an item stepping on after its trap, a cap fixed at 1,024 or at 3 |

`BASE-FAILURE.txt` is the run at this checkout, where the feature doesn't exist.
