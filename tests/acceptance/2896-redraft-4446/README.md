# #2896's AC5, redrafted blind for #4446: a tool whose every field may be null sends no missing_field

Redrafted blind at base `e78fd92d8` ("Merge pull request #4605 …") for the dispute #4446's implementing session raised
on criterion `#2896.8a6ba5bb`. The first draft in `../2896` is left as it is; this folder's test replaces
`../2896/refusals.test.ts` once the owner swaps it in.

## What was read

- Issues #2896 (body and comments) and #4446 (with its evidence note and comment), the design section #4446 links
  (`node scripts/design-section.mjs --issue 4446 --all`), AGENTS.md.
- `../2896`: `README.md`, `refusals.test.ts`, `helpers.ts`, `twins.json`, its `twins/` folder. The first draft of
  #4446's suite at `2621affff` (`README.md`, `helpers.ts`, `refusals.test.ts`, `lane.json`, `tsconfig.json`,
  `twins.json`, the start of `claim-run.test.ts`). Nothing else of the implementation's commits or branch.
- At the base: `packages/hub/src/tools.ts` (`SCHEMAS`, `checkArguments`: a field left out is `missing_field` only when
  its type takes no null; a nullable one reads as null), `packages/hub/src/mcp-operations.ts` (`underCap` and its
  `refusal-schema-12000` plant), `packages/hub/src/mcp.ts`, `packages/contracts/schemas/error@5.json`,
  `tests/acceptance/26/helpers.ts` (`strictProblems`: every property listed in `required`, an optional one nullable),
  `scripts/proof-runs.mjs` (`twinOverlay`, the `lines.json` form).

## The dispute and the judgment

The session's objection holds. The first draft calls `{}` on every tool deep mcp lists with a non-empty `required` and
expects `missing_field`. The model APIs' strict validators make every tool list every property in `required`, an
optional one nullable, and the hub reads a nullable field left out as null, never as `missing_field`. #4446 requires
`deep_claim({})` to succeed, so after it `deep_claim` lists a `required` but can send no `missing_field`; the first draft
would then count a required success as a failure.

The criterion is about size: "the largest refusal each tool can send, `missing_field` on `deep_drive` among them, is
under 9,000 characters as the client receives it". A tool can send `missing_field` exactly when its schema requires a
field whose type takes no null, so that is how the test picks them: from each listed `inputSchema`, never from what the
call returns. Each such tool must still refuse `{}` with `missing_field`, which carries its whole input schema and is its
largest refusal. A tool whose every required field is nullable, or that requires none, is left out and named in the
test's log: it sends no `missing_field`, and its refusals carry no schema, only a value cut at 8,192 characters by the
refusal shape. `deep_drive` must be among the measured, as before, and so must `deep_show`'s refusal of a whole revision
whose 1,000 items each fail its check.

"As the client receives it" now counts every block of the result the client takes as text: the text blocks and the text
of an embedded resource block. #4446's session proposes that a refusal's `next` hint ride in a `deep://next` resource
block beside the refusal's text block; the agent receives that hint too, so it counts toward the 9,000.

## Old test, new test, criterion

| | |
|---|---|
| Old test | `../2896/refusals.test.ts`: every tool with a non-empty `required` must refuse `{}` with `missing_field`; its plant test runs the world under `DEEP_HUB_PLANT=refusal-schema-12000` |
| New test | `refusals.test.ts`: every tool whose schema requires a field that takes no null refuses `{}` with `missing_field`, `deep_drive` among them, and `deep_show` refuses the 1,000 failing items; each refusal, its text blocks and resource text joined, is under 9,000 characters as #2896's Claude Code and Codex stand-ins keep it (`keeps`, `sizeReceived` from `../2896/helpers.ts`). Tools whose every required field is nullable are logged, not called |
| Criterion | `#2896.8a6ba5bb`: "The largest refusal each tool can send, `missing_field` on `deep_drive` among them, is under 9,000 characters as the client receives it (drafted from the 11,000 an error keeps). A planted refusal that carries a 12,000-character schema fails, naming the code and its size" |
| Wrong program | `twins/refusal-schema-12000/lines.json`: the line `if (this.options.settings.plant === 'refusal-schema-12000') {` of `packages/hub/src/mcp-operations.ts` becomes `if (true) {`, so every `missing_field` carries a 12,000-character schema, uncut. The test then fails naming the tool, `missing_field` and its size (about 12,300 characters sent; Claude Code keeps about 10,000 of it, still over 9,000) |
| Run | as below |

At the base this test passes: it is regression protection, as the first draft's was (its README: every `missing_field`
under 9,000 characters, `deep_drive`'s 7,907 the largest). It is proven by its twin. The first draft's separate plant test
is not kept: under the line twin it would pass, and the proof lane would hold it as failing on no wrong program.

## Run it

```sh
npm ci && npm run build --workspaces
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
cargo build --locked -q -p deep-show -p deep-hook
node node_modules/vitest/vitest.mjs run tests/acceptance/2896-redraft-4446 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2896-redraft-4446/tsconfig.json
```

From the checkout's root with Node 24, `/usr/sbin` and `~/.cargo/bin` on PATH, beside `tests/acceptance/2896/` and
`tests/acceptance/806/`, whose helpers it imports. It runs alone (`lane.json`). The twin runs through the proof lane
(`scripts/proof-runs.mjs`), which lays `lines.json` over the change's `mcp-operations.ts` and rebuilds.

## Readings a reviewer may revisit

- **Left-out tools.** A tool whose every field is nullable is not measured by another refusal: none of its refusals
  carries a schema, and the largest is bounded by the refusal shape's 8,192-character `actual`. If the owner wants each
  measured, the natural one is a refusal whose `actual` is cut at that cap.
- **Picked from the schema.** If `deep_drive`'s fields all became nullable, the test fails on "no missing_field refusal
  for deep_drive", as the criterion names it.
- **The twin's line.** It is the base's line; if #4446's change moves or rewrites it, the twin goes stale and the proof
  lane says so (BLOCKED), never PASS.
