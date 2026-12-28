# Acceptance tests for #515: the import kind's shared rules, and tile maps

Written first, blind, from issue #515 as saved for the job (its opening line, Scope, Fields, three acceptance criteria,
Proof and Depends on), the design sections it links (read with `node scripts/design-section.mjs --issue 515`), the
issue's oracle note (rs-tiled `d0f407c779`, MIT, for the flip bits; Tiled `1fd98463`, GPL, read for meaning only and
never copied), AGENTS.md, GLOSSARY.md, the landed suites `tests/acceptance/3570/` and `tests/acceptance/3035/` as the
pattern, and base commit `762da65bf` (`762da65bf7690ca812552d3afe1219e0762e31c4`), by a job that never saw an
implementation, a diff of one, `tests/acceptance/515/`, or any other worktree, branch, stash or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-flips.test.ts` | `#515.1308d498`: the 40 × 30 two-layer map's tables cell for cell; a missing tileset image refused naming the tile, nothing written; planted `drops_flip_bits` | 2 |
| `ac2-fragment.test.ts` | `#515.7ada2a84`: the fragment changes nothing until shown and passes the document check; an unchecked output an item names is refused naming the item; the script property as an issue; planted `drops_script_issue` | 2 |
| `ac3-budget.test.ts` | `#515.d4d3609f`: each fixture under 5 s, judged once; planted `waits_past_budget`; the perf lane's task for a document with no import | 3 |
| `helpers.ts` | the world (hub, deep mcp, cli socket), the import, readers of what it writes, the plants, the check, the judge | |
| `fixtures.ts` | every fixture's generator; `node tests/acceptance/515-redraft/fixtures.ts <folder>` writes and hashes them | |
| `plant/` | the planted importers' entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) | |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's ID to its planted names; the folder runs alone; the typecheck | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub runs packages/cli/dist/main.js
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-canvas-render --bin deep-hook --bin deep-canvas-render
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/515-redraft --no-file-parallelism --testTimeout=600000 --hookTimeout=180000 --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/515-redraft/tsconfig.json
```

The hub won't start without the debug `deep-hook`; criterion 2's document check is the debug `deep-canvas-render`
(both from `target/debug`; a test names what it lacks with `BLOCKED:`). Each file starts its own hub in a temp home
under `/tmp/dh515-*` and stops every process it started by its PID. Node built-ins and vitest only: no network, no
model, no GPU, no app. The folder runs alone (`lane.json`).

Nothing missing passes (invariant 2): a hub that doesn't start, a plug-in that doesn't install, a run with no reply or a
binary not built fails with a line starting `BLOCKED:`; a timing off a fit reference Mac fails with `INCONCLUSIVE:`.

## The surface under test

The issue names `import.from: tilemap {file, layers?}`, an `i32` a cell with its flip and turn bits, an atlas image,
objects as rows and a fragment of atlas tile sets. It names no call shape, output name, or wording. **Every name marked
*(chosen)* is this job's choice**, the least the criteria need. Refusals are matched by what the criterion says they
name, never by a sentence.

### The job

- The kind is **`import`** in `packages/jobs/import`, installed with `deep install packages/jobs/import`. deep_job's
  list names exactly one tool of the kind whose name matches **`^tilemap[a-z0-9_-]*@\d+\.\d+\.\d+$`** *(chosen)*,
  registered through `deep.registerJobTool('import', …)` with `run {dir, entry}`.
- A run *(chosen)*: the map is the kind's input `file`, each tileset image a new input **`image`** (many), given by
  path; the params name each image by the file name the map's `<image source>` holds and its SHA-256:

  ```json
  {"op": "run", "kind": "import", "tool": "tilemap-import@1.0.0",
   "params": "{\"from\":\"tilemap\",\"images\":{\"ground.png\":\"<sha256>\",\"props.png\":\"<sha256>\"}}",
   "inputs": [{"name": "file", "path": "<…>/flips.tmx"}, {"name": "image", "path": "<…>/ground.png"}, {"name": "image", "path": "<…>/props.png"}]}
  ```

  `layers` is left out (all layers). The kind's params schema must take `images` beside `from`.
- **Outputs** *(chosen)*, each read by hash from `<home>/.deepbuild/evidence/<2 hex>/<62 hex>`:
  - **`tables`**: a JSON object, layer name → its table's SHA-256 in the store (the table's text in place is also
    read). A table is CSV with its header first, or JSON lines, holding the columns **`cx`, `cy`, `cell`** (more
    allowed): one row a non-empty cell, `cell` the cell's raw 32-bit value as a signed `i32` (an absent cell reads 0).
  - **`fragment`**: a JSON object with `assets` (id → `{sha256, …}`) and `items` (id → item), laid by the test in a
    one-layer document (`helpers.ts` `fragmentDoc`) and run through `deep-canvas-render check`. One asset is the
    atlas, a PNG in the store, and at least one item names that asset's id.
  - **`report`**: a JSON object with `issues`, a list.
- **A refusal** is the base's: `{status: "refused" | "failed", reason}` with no `outputs`, and the evidence store holds
  the same files before and after.
- "Changes nothing until a patch shows it": the record gains no `doc.*` or `canvas.*` event over the import.
- "An output an item names before its checks run": the fragment's document with the atlas asset's hash swapped for a
  PNG no job wrote and no check passed; the document check must answer an error naming one of the items that name it.

### What each refusal names

| Refused | must hold |
|---|---|
| `missing.tmx`, `gone.png` not given (criterion 1) | the tile: `19` as a word, or `floor` with `2` and `1` (or its index `8`) |
| planted `drops_flip_bits` at install | the first flipped cell: `ground` with `13` and `5`, or `ground` and its index `213` |
| planted `drops_script_issue` at install | `onEnter` as a word |

### The planted importers

The judge of the first two is the kind's qualification, run by `deep install` with no person, as #3035's and #3570's
suites plant tools. `helpers.ts` `plant()` makes a plug-in at test time: one tool for the kind `import`, registered
under **the tilemap tool's own descriptor** (read from the import plug-in's default export called with a `deep` that
only records), with its `tool` and its `run.entry` changed to `deep-515-plant.mjs` (`plant/plant.mjs.fixture`), laid
with `deep-515-plan.json` in a copy of the tool's folder. That entry runs the tool's own entry with stdin, stdout and
stderr handed through and **`DEEP_515_PLANT=<plant name>` in its environment** *(chosen)*. **What the implementer
adds**: the tilemap tool, seeing `DEEP_515_PLANT`, goes wrong exactly as the plant is named and does nothing else
differently; and the kind's qualification for `from: tilemap` holds **this suite's `flips.tmx` with `ground.png` and
`props.png`, and `script.tmx` with `ground.png`, byte for byte** *(chosen)*, so the refusals name what the table says.
`runs-as-is@1.0.0` sets nothing: it must qualify and be listed.

| Plant (`twins.json`) | Tool | Goes wrong | Criterion | Asserted |
|---|---|---|---|---|
| `drops_flip_bits` | `drops-flip-bits@1.0.0` | clears bits 31–29 of every cell | 1 | install refused naming ground (13, 5); not listed |
| `drops_script_issue` | `drops-script-issue@1.0.0` | leaves the script property's issue out of `report` | 2 | install refused naming `onEnter`; not listed |
| `waits_past_budget` | `waits-past-budget@1.0.0` | answers 6 s late, its outputs right | 3 | installs and is listed; its timed flips.tmx import reads over 5 s and is never judged PASS |

### The budget (criterion 3)

One reading a fixture (AGENTS.md: a budget is best effort under load), a cache miss, timed from deep_job's call to its
reply. On a fit reference Mac (`scripts/benchmark.mjs`'s `references` by model, chip and memory; mains power, Low Power
Mode off, thermal nominal) at a one-minute load at most its cores: PASS within 5,000 ms, FAIL over; anywhere else
**`INCONCLUSIVE:`** with the reading, load and machine. "A document with no import gains no work against the merge
base" is the perf lane's: `benchmarks/budgets.json` holds a task whose `criteria` (or reason) names `#515.d4d3609f` and
whose reason says it measures a document with **no import**, and `validateBudgets` passes against the merge base's
file. The lane's measurement itself is the release preflight's, not run here.

## Fixtures

All written by `fixtures.ts`, none committed, the same bytes on every run. Tiles 16 × 16. Flip bits as Tiled writes
them and rs-tiled reads them (`tiled_flipped.tmx`): H `0x80000000`, V `0x40000000`, D (turn) `0x20000000`.

| File | Bytes | SHA-256 | What |
|---|---|---|---|
| `flips.tmx` | 14,989 | `4703277ad7be873c9f2b4b5e573d06b30e73274a9f34d3a03aa42dd4c6522323` | 40 × 30, CSV data, tilesets `ground` (gid 1–16, `ground.png`) and `props` (17–24, `props.png`); layers `ground` (every cell) and `top` (one cell in five); no flipped cell before ground (13, 5), which is H only; after it all eight H/V/D combinations in both layers |
| `script.tmx` | 716 | `1db83d0103dd7402177bdcd6dfed13c0b4badbf9f2e78ebd38d2b287a5c406bc` | 8 × 6, one layer `ground`, map property `onEnter` = `tiled.trigger('door-515')` |
| `missing.tmx` | 703 | `58c43de0bdffc9b897d63608784ed754b73842f5f5539e541dd673b0900df1aa` | 6 × 4, layer `floor`; `props` points at `gone.png`, never given; its first tile is gid 19 at (2, 1) |
| `ground.png` | 265 | `00d26b899d7fedc5431ba81a8d83215617d91363008947e175e99bc335c5dd89` | 64 × 64 RGBA, 4 × 4 tiles |
| `props.png` | 177 | `af3125b2543f4387bc44118720df44e68b8547427f971a656dfd341c3dccf26f` | 64 × 32 RGBA, 4 × 2 tiles |

The expected tables are the generator's cells read as `i32` (`fixtures.ts` `expectedTable`).

## Criteria to tests, and the wrong programs each fails on

| AC | Asserts | Fails on |
|---|---|---|
| 1 | two tables, `ground` and `top`, equal to the expected `i32` cells; `missing.tmx` refused naming the tile, no outputs, store unchanged; planted importer refused naming ground (13, 5) | the base (no tilemap tool); flip bits dropped or read unsigned past `i32`; cells transposed; a missing image drawn blank or written anyway |
| 2 | no `doc.*`/`canvas.*` event over the import; the fragment passes the check; the swapped atlas refused naming its item; `script.tmx` imports with an issue naming `onEnter` and `tiled.trigger` nowhere in the fragment; planted importer refused | the base; an import that patches a document; a check that takes an unchecked hash; a script dropped silently or passed on as code |
| 3 | three readings under 5 s, judged once; the slow plant never PASS; the perf lane's no-import task | the base; an import over 5 s on a fit reference Mac; no task for a document with no import |

## Open points

- At the base, `packages/jobs/import/deepbuild.json`'s digest is stale (BASE-FAILURE.txt), so `deep install` refuses
  the base's own plug-in. That is main's to repair; the suite reports it `BLOCKED:` and never works around it.
- Not asserted (no criterion asks): `.tmj` and `.ldtk` inputs, `layers`, objects as rows, `made_by` and a table's job
  source, the atlas image's pixels, and the job's cache.
