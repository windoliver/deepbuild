# Acceptance tests for #5997: a web player set for 3D games, `game3d`

Written first, blind, from issue #5997 (live, Dec 20, 2026: its opening, Scope, Fields, seven acceptance criteria and
Proof), the three design sections it links (Export: web player; Decided for the web player; Numbers version 0 has to
hold) and the base commit `ee0024e7c9` (main), by a job that never saw an implementation. No other branch, pull
request, worktree or plan was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live; `AGENTS.md`; `node scripts/design-section.mjs --issue 5997`.
- At the base, for surfaces only: `crates/deep-player/web/dist/sets.json`, `scripts/player-wasm.mjs`,
  `scripts/player-sets.mjs`, `crates/deep-player/Cargo.toml` and `crates/deep-module-catalog/Cargo.toml` (features),
  `crates/deep-show/src/export/web.rs` (`modules_used`, the picker, the receipt's `player.module_set`),
  `crates/deep-physics-rapier/src/vehicle.rs` (one constant of the step, for criterion 4's plant),
  `benchmarks/web.mjs` and `benchmarks/tasks/0149-web-export.json` (#3518's ceilings), `scripts/proof-change.mjs`
  (`criterionId`), and the suites `172/`, `1490/`, `923/`, `3518/` and `4076/` (helpers and READMEs).

Every expected value comes from the issue and the design, or from the record at test time.

## Criteria to tests

IDs are `#5997.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`, from the live issue). Each test's title starts `AC<n> #5997.<h8>`.

| AC | ID | File | What it asserts, and its planted twin |
|---|---|---|---|
| 1 | `#5997.0ae52558` | `record.test.ts` | `sets.json` lists `game3d` with `modules`, `module_set_digest`, `wasm` and `glue` `{path, sha256, commit}` and `compressed`; the laid files hash to the record's SHA-256; Brotli 11 of them is within 1% of `compressed`; `game3d`'s `compressed` is at most 75% of `full`'s (else it fails printing both numbers and `game3d`'s `code_by_module`). Twin: a copy of the record with `game3d`'s size set to 80% of `full`'s fails, naming `game3d` and both numbers |
| 2 | `#5997.ea4faccb` | `modules.test.ts` | `game3d`'s modules are exactly the union, over its two fixtures, of the modules `deep-show`'s `modules_used` call finds, closed under the `needs` it answers. Twin: the record with one more module of `full`'s that neither fixture uses or needs fails, naming that module |
| 3 | `#5997.e54342e5` | `picks.test.ts` | Both fixtures export with `game3d` and their receipts name it (and its digest and player hash as the record gives them); the oval with a `net@1` item added exports with `full`; #1490's 2D slider exports with `figure`. Twin: the planted picker `web_picks_full_for_3d` fails, naming the fixture |
| 4 | `#5997.6607b93c` | `steps.test.ts` | Each fixture on its track, exported in `game3d` and (under #1490's `web_picks_full_set`) in `full`, played in headless Chrome: `probe()`'s step hashes equal at every step of the track, and equal the app's. Twin: a `game3d` built in a scratch checkout from a core with one constant of the vehicle step changed fails, naming the first step whose hash differs |
| 5 | `#5997.a1cf5231` | `record.test.ts` | Each set's `code_by_module` sums to its code bytes within 1%; its keys less `core` are exactly the set's modules, so `full`'s modules less `game3d`'s are exactly the keys `game3d`'s record leaves out. Twin: a copy of the record with one module's entry taken out of `game3d`'s `code_by_module` fails, naming the module |
| 6 | `#5997.43080132` | `ceiling.test.ts` | `web-export` holds `report.game3d_brotli_bytes`, no lower than `game3d`'s recorded size, and `node benchmarks/web.mjs` reports `game3d` under it. Twin: a build of every set in a scratch checkout whose `game3d` feature also takes `net` (planted build) raises `game3d`'s compressed size past its ceiling, and `benchmarks/web.mjs` in that checkout fails, naming `game3d`, both sizes and the difference |
| 7 | `#5997.ff7f3d21` | `builds.test.ts` | Two builds of every set by `scripts/player-wasm.mjs`, in two scratch checkouts at different paths of different depth: `game3d`'s `player_bg.wasm` and `player.js` byte-identical between them and equal to the SHA-256 `sets.json` records. Twin: the same comparison against a build whose source paths differ inside the bytes (the second build's player with one byte flipped) fails, naming `game3d` and both hashes |

Test count: 9 in 6 files (`record` 2, `modules` 1, `picks` 1, `steps` 3, `ceiling` 1, `builds` 1), each criterion's twin inside its test.

## The surface under test

What the issue and the design name stays as named: the record `crates/deep-player/web/dist/sets.json`, its sets
`figure`, `game2d`, `game3d` and `full`, each set's `modules`, `module_set_digest`, `wasm` and `glue`
`{path, sha256, commit}` and `compressed` (#1490, #4076); `code_by_module: {module → bytes}` on every set, with shared
crates under `core` (the issue's Fields); `scripts/player-wasm.mjs` and `scripts/player-sets.mjs`; the export's receipt
`player.module_set` (#1490); `deep-show run` scenarios with their `planted` key; `probe()` (#172); the `web-export` task
and `benchmarks/web.mjs` (#3518). **Every name marked *(chosen)* is this job's**; the implementer builds exactly these,
or a dispute goes to a blind redraft.

### A set's code bytes *(chosen reading)*

A set's code bytes are the byte length of the Code section (section id 10) of the set's shipped `player_bg.wasm`, as
the record names it. `code_by_module`'s values are non-negative integers whose sum is within 1% of that length. Keys
are canvas module names and `core`.

### `modules_used` *(chosen)*: the modules the check finds

A `deep-show run` call `{"call": "modules_used", "doc": <ID>}` on a presented document answers
`{"modules": {<module>: <the first place that uses it>}, "needs": {<module>: [<module>, …]}}`: `modules` is what the
web export's picker holds the document to (the check's registry: items' kinds and params, controls, worlds, strips,
`requires.modules`), and `needs` lists, for every module the `full` player carries, the modules it needs directly.
The tests close each fixture's `modules` under `needs` and union the two fixtures.

### The walker fixture *(chosen path and shape)*

`crates/deep-player/web/fixtures/game3d/walker.json`, committed: `{"document": {…}, "assets": {<sha256>: <base64>},
"track": [<input entry>, …]}`. The document holds, as the issue says: a world with a body of kind `character`, an item
whose params carry `heights` (a terrain plate), a `sky@1` item, a `logic@1` item, an entry of the document's `sounds`
map, a `text@1` or `mark.text@1` item, and at least one image asset of its own (PNG or KTX2 bytes) among `assets`. The
track's entries are #172's input entries (`{t, seq, control, value, writer, player}`) and end before the piece does.
The tests put every asset into the scenario's evidence store by hash.

### The oval

#923's oval, made at test time by `tests/acceptance/923/helpers.ts`'s `trackDocument` with its `OVAL_GATES` and
`OVAL_START` (the program assembled from text against deep-logic's layout probe), given an `id`. Its track
*(chosen)*: on the actions control `pad`, throttle pressed at step 3 and released at step 123, the left stick at
x = −64 at step 348 and at 0 at step 450, throttle pressed at step 450 and released at step 600; 660 steps.
With `net@1` *(chosen item)*: the same document with an item `link` of kind `net@1` and params `{}`; the test needs only
that the export picks `full` for it, or refuses it naming `net`, so a document the check refuses for a missing param
fails that leg, naming the reply.

### Planted programs

| Name | Where | What it does wrong | Criterion | A failure names |
|---|---|---|---|---|
| `web_picks_full_for_3d` *(chosen)* | `deep-show run`'s `planted` key | the picker takes `full` for every piece that uses `scene3d`, and the smallest set that holds every module otherwise | 3 | the fixture |
| `web_picks_full_set` (#1490's) | `deep-show run`'s `planted` key | the picker takes `full` for every piece; used here to play a fixture in `full` | 4 | |
| a changed step constant *(chosen)* | a scratch checkout | `crates/deep-physics-rapier/src/vehicle.rs`'s `-0.2 * slip / (m.local_mprops.inv_mass + iaj.dot(iaj))` becomes `-0.25 * slip / …`; every set is built there by `scripts/player-wasm.mjs`, and that tree's `deep-show` exports the oval with its `game3d` | 4 | the first step whose hash differs |
| `game3d` with net *(chosen)* | a scratch checkout | `crates/deep-player/Cargo.toml`'s `game3d` feature also takes `deep-module-catalog/net` and every entry of the `full` feature that names `net` or `relay`; every set is built there | 6 | `game3d`, both sizes, the difference |
| record copies | test code | `game3d`'s size raised (1), a module added to `game3d` (2), a module's bytes left out of `code_by_module` (5) | 1, 2, 5 | as the table above says |

At the base the new name answers `bad_input`.

### Scratch checkouts

`git archive` of `HEAD` into a fresh temporary folder, `git init` there with its own repository and one commit, with
`GIT_DIR`, `GIT_WORK_TREE` and the like stripped from git's environment; `.git` is never copied, and no ref of this
repository moves. Each has its own `CARGO_TARGET_DIR`. `scripts/player-wasm.mjs` and `cargo build --bin deep-show`
run there under `scripts/lease`. A build that can't start (no `wasm-bindgen` at the lockfile's version, no
`llvm-tools`) reads `BLOCKED:` with its output.

## Run them

Node 24 and the pinned Rust toolchain on PATH; `npm ci && npm run build --workspaces` once. One file at a time:

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
for f in record modules picks steps ceiling builds; do
  NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/5997 $f.test.ts --testTimeout=14400000 --hookTimeout=3600000
done
node node_modules/typescript/bin/tsc -p tests/acceptance/5997/tsconfig.json
```

`record.test.ts` builds nothing: it lays the sets with `node scripts/player-sets.mjs` and reads the checkout.
`modules`, `picks` and `steps` build `deep-show` (`full`) as #172's helpers do, and the oval's program as #923's do;
`steps` drives headless Chrome with WebGPU (#172's helpers) and is BLOCKED without Chrome or an adapter. `steps`
(its twin), `ceiling` (its twin) and `builds` build every set in scratch checkouts: 20 to 60 minutes a build under load.

`lane.json` runs the folder alone (`binary`: it builds `deep-show`, `deep-logic` and the assembler, and every player
set in scratch checkouts) and names `steps`, `ceiling` and `builds` slow. Each scratch checkout and its target folder
is removed when its file ends; Chrome and the server are #172's, each stopped by its PID.

## Readings where the issue leaves a choice

- "At least 25% under `full`'s": `game3d.compressed ≤ 0.75 × full.compressed`, both read from the record, each checked
  against its laid files within 1%. Short of it the test fails printing both numbers and the record by module, which
  is what the issue closes with.
- "The receipts name it": the receipt's `player.module_set` is `game3d`, its `module_set_digest` and `hash` are
  `game3d`'s in the record, and the bundle holds `game3d`'s player and glue and no other set's player.
- "Equal step hashes through `probe()` at every step of its track": a seek to every step from 0 to the track's last
  step plus 60, in each player; at each, `probe().step_hash` by world and logic item, equal between the sets and to the
  app's (`logic`'s step hashes and `physics_bake`'s, as #172 reads the lab).
- "Fails naming the first step whose hash differs": the comparison's first failure names the smallest step at which
  the planted player's step hash differs from the app's.
- "Byte-identical and match the hashes `sets.json` records": the two builds' `game3d` `player_bg.wasm` and `player.js`
  are equal byte for byte and hash to the committed record's `game3d.wasm.sha256` and `game3d.glue.sha256`.

## Not tested, and why

Build settings (#2891), one file from a bundle (#1218), the first frame's time (#2685), a bundle's own bytes (#1300)
and per-export compilation: the issue's Not in this task.
