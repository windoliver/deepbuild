# #5402 acceptance tests: `uniqueItems` in job params schemas

Blind tests for windoliver/deepbuild#5402 (a job kind's `uniqueItems` goes unchecked), written from the issue, its
design section and the base commit `27723e6bd2` only.

## What was read

- The issue's body as of Dec 11, 2026 (two criteria).
- The design section `node scripts/design-section.mjs --issue 5402 --all` prints: Generation job (params checked
  against the provider's pinned schema before the call).
- `AGENTS.md`.
- At the base, for surfaces only: `packages/jobs/asset-tools/index.ts` (the impostor kind's params, its
  `l-shape.glb` fixture), `packages/jobs/bake/index.ts`, `packages/extension-host/src/host.ts` (`deep.registerJob`,
  `install`), `packages/extension-host/src/jobs.ts` (`jobParams`, a tool run through the supervisor),
  `packages/hub/src/jobs.ts` (`deep_job`'s refusal of params), `packages/supervisor/src/supervisor.ts`
  (`process.starting`), `packages/contracts/src/{validate.ts,lint.ts,codegen-rust.ts}` (`registry`, `generateRust`,
  `roundtrip`), and the suites followed or imported read-only: `tests/acceptance/5381/` (layout, its in-process host
  and generated-Rust crate, copied and adapted), `tests/acceptance/125/jobs/helpers.ts` (its world, imported),
  `tests/acceptance/1915/` (`deepHook`, imported; how an impostor run is called), `tests/acceptance/3977/` and
  `scripts/proof-runs.mjs` (`twinOverlay`).

## Criteria

| AC | ID | File | Planted twin |
| --- | --- | --- | --- |
| AC1 | #5402.52712497 | `ac1-unique-items.test.ts` | `kind-unique-dropped` |
| AC2 | #5402.24eff454 | `ac2-impostor-maps.test.ts` | `maps-checked-deduplicated` |

AC1 is the issue's disjunction. Each of its four tests installs a package whose code calls `deep.registerJob` with a
kind whose params are `{set: {<field>: {type: array, items: <items>, uniqueItems: true}}}` on an in-process extension
host (real record, asks, supervisor and trust, through `@deepbuild/extension-host`'s public entry). A right program
either refuses that install with a message naming `uniqueItems` and its path (`set`, then the field, in any notation),
or installs it, and then for every case the kind's params check (`jobParams`), the contracts `registry` in TypeScript
and the Rust that `generateRust` makes (built as a throwaway crate against `crates/deep-contracts`, fed the case's JSON
text) each give the expected reading. Items are the same when their canonical JSON is:

| Field | Items | Refused | Taken |
| --- | --- | --- | --- |
| `words` | string | `["a","b","a"]`, `["a","a"]` | `["a","A","b"]`, `[]` |
| `numbers` | number | `[1,2,1]`, `[1,1.0]`, `[0.5,5e-1]` | `[1,1.5]`, `[1,2,3]` |
| `tallies` | map of integers | `[{"a":1,"b":2},{"b":2,"a":1}]` | `[{"a":1},{"a":1,"b":2}]`, `[{"a":1},{"a":2}]` |
| `pairs` | list of integers | `[[1,2],[1,2]]` | `[[1,2],[2,1]]`, `[[1],[1,1]]` |

The TypeScript readings parse the text first, so `1.0` and `a` reach them as `1` and `"a"`; only the Rust reads
the text as written. A program that takes neither branch fails at the params check. The branch's last clause, that
asset-tools and bake state their lists another way, is reached only through AC2 (asset-tools must still install and
refuse a repeated map); bake isn't installed by this suite.

AC2 opens the #125 jobs suite's world (`openWorld`: a real hub through `deep hub run`, `deep mcp`, with
`deepbuild/meshgen` installed; `deep-hook` built first through `1915`'s `deepHook`), installs
`packages/jobs/asset-tools` with `deep install`, and takes the impostor kind's one listed tool from `deep_job {op:
list}`. On asset-tools' own `l-shape.glb`, a run with `{views: 4, size: 256, maps: [base_color]}` must be `done` and
record at least one `process.starting` (its tool ran). Then a run with `maps: [base_color, base_color]` must come back
`refused` with a reason naming `maps`, and no `process.starting` may be recorded from the time it was sent until it
was answered.

## Planted twins

Each is a `lines.json` (`scripts/proof-runs.mjs`, `twinOverlay`) whose `find` lines match once at the base; they are
laid over the change, so they assume the change keeps those lines.

- `kind-unique-dropped` (AC1): `packages/extension-host/src/host.ts`'s `deep.registerJob` / `deep.registerJobTool`
  case reads its descriptor with every `uniqueItems` taken out, so the test kind is neither refused nor checked, and
  its params check takes `["a","b","a"]` (and every other repeated case). Every AC1 test fails at the params-check
  assertion, on either branch.
- `maps-checked-deduplicated` (AC2): `packages/hub/src/jobs.ts`'s `deep_job` checks a run's params with any repeated
  entry of `maps` taken out, then hands the tool the list as given. The run with `[base_color, base_color]` passes the
  check, so the tool starts and the run isn't `refused`; the test fails at its status assertion whichever way the
  change states the list.

## How to run

```sh
npm ci
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5402/ac1-unique-items.test.ts \
  --testTimeout=600000 --no-file-parallelism
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5402/ac2-impostor-maps.test.ts \
  --testTimeout=600000 --no-file-parallelism
```

AC1 builds its crates with `cargo build --offline` through `scripts/lease`, under its own `CARGO_TARGET_DIR` in a temp
folder, only on a program that installs the kind and checks its params; AC2 needs the built CLI
(`packages/cli/dist/main.js`) and `deep-hook` in the checkout's `target/debug/` (`deepHook` builds it if missing).
The files take their own per-test timeouts (30 and 60 minutes).

`npx tsc --noEmit -p tests/acceptance/5402` reports two unused names in `tests/acceptance/125/jobs/` (imported, not
this suite's); the suite's own files report none. `tests/acceptance/5381` reports the same two.

## Surfaces invented beyond the brief (mine)

- The test packages `test/words`, `test/numbers`, `test/tallies` and `test/pairs`, their kinds `test.<field>`, the
  `set` object of their params, and their one qualification fixture `distinct`.
- The schema names `fixture.unique.<field>@1` given to `registry` and `generateRust`.
- "Naming the keyword and its path" is read as the refusal holding `uniqueItems` and `set` followed by the field;
  "naming the field" in AC2 as the reason holding the word `maps`; "before its tool runs" as no process started.
