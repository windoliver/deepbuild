# Acceptance tests for #2890: the game engine's tool-word pack keeps a census

I drafted these tests blind from issue #2890 (its opening paragraphs, Scope, five acceptance criteria and Proof), the
design sections it links (`node scripts/design-section.mjs --issue 2890`: Pack, Recipe, How we know version 0 works),
AGENTS.md, GLOSSARY.md and the base commit `762da65bf`, which has no implementation. For call shapes only I read, at
the base, `tests/acceptance/1493/` (census.test.ts, word.test.ts, helpers.ts, README.md), `1493-redraft-ac1/`,
`3032/` (README, lane.json, helpers) and `2054/` (lane.json, helpers), `scripts/census.mjs`, `scripts/fetch-lock.mjs`,
`scripts/proof-change.mjs` (`criterionId`), `packs/godot-1.0.0`, `packs/godot-1.1.0`,
`packs/familiar-1.0.0/census.json` and `crates/deep-show/src/kinds_word.rs`. The helpers are copied from 1493's,
never imported across suites. Per AGENTS.md the implementing agent doesn't edit these files; a dispute goes to a
blind redraft of this job.

## The surface under test

The issue leaves these open; the job's brief fixes them:

1. **The pack.** `deepbuild/godot`, judged at its newest folder, `packs/godot-1.1.0`; its `pack.json` names
   `"census": "census.json"`, as does `packs/godot-1.0.0`'s. The census has familiar@1's shape: `reference {commit,
   version, files}`, `scope`, `names` rows `{name, state, target?, reason?}`, `params` rows `{name, param, state,
   target?, reason?}`, `totals {names, params}` each `{mapped, refused, open}`.
2. **The reference.** The engine's class listing, `gdextension/extension_api.json` of godotengine/godot-cpp at a
   commit of 40 hex characters, named in `reference.files` and pinned as a row of `scripts/fetch-lock.json`; the
   fetcher puts it in `~/.deepbuild/fetched/<path>`. The tests read the commit and the path from the census and the
   lock, never from a constant. The class names are the `name` of each entry of the top-level `classes` array; a
   mapped class's properties are the `name` of each entry of `properties` on that class and on each class up its
   `inherits` chain.
3. **The census script.** `node scripts/census.mjs --check [--root <dir>]`: `PASS census: …` and exit 0, giving
   `godot@1 maps <mapped> of <names>` with the census's scope beside it, as familiar@1's line is; each difference a
   `FAIL census: <label>: …` line naming the word; a missing cache a `BLOCKED census: godot@1: …` line, exit non-zero.
4. **`deep_kinds {op: "word"}`** through `deep-show run`, with the pack installed from its folder by `install_pack`.

Plants are written at test time into a temporary `--root` tree (a copy of the lock, the fetcher and the pack folder,
committed to git as the before-state) and a temporary HOME whose cache holds copies of the reference files; a planted
reference gets its own lock row hash and size in that tree. Nothing is written into the checkout, and the network is
never allowed.

## The tests

Each test is named by its criterion tag `#2890.<h8>`: the first 8 hex digits of SHA-256 of the criterion's text,
trimmed, white space collapsed (`scripts/proof-change.mjs`: `criterionId`).

| Tag | File | Asserts | Fails on a wrong program because |
|---|---|---|---|
| `#2890.39b678b2` (AC1) | `census.test.ts` | godot-1.1.0's `pack.json` names its census; the census names a 40-hex commit and its scope; its reference file is a lock row of godot-cpp's `extension_api.json` at that commit, which the fetcher confirms cached. From the cached listing the test lists the class names itself: each has exactly one row, no row names anything else, each state's total counts its rows and they sum to the listing's length, mapped rows are exactly the three aliases. godot-1.0.0 names its census too. `--check` passes on the checkout, and its PASS line holds `godot@1 maps <mapped> of <length>` and the scope | the base has no census (only a NOTE); a census short or long of the listing, or a check line without the pack's counts and scope, fails an equality |
| `#2890.4e4a1586` (AC2) | `census.test.ts` | a copy of the pack passes `--check`; a planted alias `PlantedEngineWord` with no row fails naming it; a planted listing with one added class `PlantedClass2890` (cache and lock row updated) fails naming it | a check that doesn't compare aliases to rows, or lists names from the census rather than the listing, misses a plant |
| `#2890.ca2c0adf` (AC3) | `census.test.ts` | a copy holding godot-1.1.0 and familiar-1.0.0 passes warm; with the listing removed from the cache a `BLOCKED census:` line names `godot@1`, exit non-zero, no PASS, and no BLOCKED or FAIL line names `familiar@1`; then a planted familiar@1 alias with no row still fails naming it | a missing cache that passes or fails, or a block that stops familiar@1's check |
| `#2890.fcaf8064` (AC4) | `word.test.ts` | with `deepbuild/godot@1.1.0` installed, `deep_kinds` word on the census's first open class name answers `state: open, pack: deepbuild/godot@1.1.0`; a planted census whose `totals.names.open` is one more than its open rows fails `--check` with a FAIL line naming `godot@1` | the base answers `no_match`; a check that skips totals passes the plant |
| `#2890.3685e424` (AC5) | `census.test.ts` | for each alias, each property the listing gives its class (up the `inherits` chain) has exactly one parameter row, `mapped` where the target recipe has an input of that name, `open` or `refused` otherwise, and no row names anything else; param totals count their rows; OmniLight3D's `light_intensity_lumens` is mapped. A copy passes; with `light_intensity_lumens` dropped from the omni light recipe's inputs `--check` fails naming it | a census without parameter rows, or a check that doesn't compare rows to recipe inputs |

## How to run

From the checkout root, after `npm ci`, with cargo on PATH:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/2890 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2890/tsconfig.json
```

The census tests need the engine's listing cached at its pin first: `DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs
fetch` (about 6.5 MB, once). A cold cache fails at the fetch assertion, reading BLOCKED, and never passes. AC3 also
needs familiar@1's reference files cached. `word.test.ts` builds `deep-show` (`cargo build --locked --bin deep-show
--no-default-features --features full`) once and copies it out, so the folder runs alone (`lane.json`).

## Base failure

`BASE-FAILURE.txt` holds the base run: every test fails at an assertion, because the base's `packs/godot-1.1.0/pack.json`
names no census.
