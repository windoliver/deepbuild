# Acceptance tests for #227: network layouts as a first-party pack of providers, a layout that glides, and nodes that appear

Written first, blind, from issue #227 (its opening paragraph, its Scope, its Fields, its nine acceptance criteria and
its Proof line: "A BFS film on a 10-node graph that grows node by node, then re-lays itself circular"), its Oracle page,
the design sections it links and those they lean on, and base commit `477dad50f` ("Design for #227: …", a docs-only
commit on `58c845f6b`), by a job that never saw an implementation; none existed, and no other worktree, branch, pull
request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). Lean: one test per sentence a criterion makes, with its control and
its wrong programs.

## What was read

- Issue #227 and its Oracle page; issues #310, #239, #399, #489, #192, #200, #136 and #1826 for the words #227 cites.
- `docs/canvas-primitives.md`: Graph and layout memory `graph@1`, `layout@1`; **Graph and layout memory: network
  layouts** (what #227 builds, as built: every name below marked *design* comes from it); Provider `gen@1`; Provider
  `gen@1`: links, meshes and the library form (`graph_in`); Route `route@1`; Registry and seal: registries; Registries
  and closed lists (the Graph layouts row); Canvas module: interface and implementation (what an interface's digest
  covers); Channel and key. `docs/technical-design.md`: Graph, layout, route, label; Films and figures on the canvas;
  the reference Macs and Every task carries its own budgets; Wrong programs; Dogfooding. `AGENTS.md`, `CONTRIBUTING.md`.
- At the base, for call shapes only: `crates/deep-canvas-graph` (`read_layout`, `view.rs`, `module.rs`),
  `crates/deep-graph`, `crates/deep-marks-render` (`geometry`, `raster`, `graphs.rs`), `crates/deep-show` (`eval`,
  `provided`, `sandbox`, `registries`, `packs`, `resolve`, `schedule`, the scenario's `packs` and `planted`, the startup
  `--planted`), `crates/deep-sandbox-wasmtime` (`provide`), `crates/deep-canvas/src/document/packs.rs`
  (`check_entries`) and `packs/entries.rs`; the suites `1826/`, `399/`, `222/`, `200/`, `192/`, `238/`, `449/`, `544/`
  and `505/`. Every expected value comes from the issue and the design.

## What the base does, and what it lacks

Checked by hand at the base, with the three binaries the base build left: `deep-show run` presents a `graph@1` item
laid out `layered`, runs one `graph.layout` node for it in a first frame and keeps it in a second, and answers the path
the item draws, one closed box a node in stable-ID order, to `eval`'s `paths: ["items/<id>/path"]`;
`deep-canvas-render geometry` answers a pinned graph's `nodes` and `routes` at `t`, evaluates the document's channels
there, and refuses `algo: circular` with `layout.algo_unsupported`; a pack with a provider and an entry of
`graph.layout@1` passes the provider's own pack check and is refused only for the registry the build doesn't declare.

Nothing of #227 is built: no registry `graph.layout@1`, no `packs/network-1.0.0`, no `layouts`, `mix`, `appear` or
`route.mode` that anything reads, no pick of a graph's node, and `provide` hands a program no asset.

## Run

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/227 \
  --no-file-parallelism --testTimeout=600000 <file>.test.ts        # one file at a time
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/227/tsconfig.json                # exits 0
rm -rf tests/acceptance/227/node_modules
```

Each file builds what it drives before its tests, in the checkout (`cargo build --locked`, debug, honoring
`CARGO_TARGET_DIR`): `deep-show --no-default-features --features full` (as #222's suite builds it), `deep-canvas-render`,
`deep-graph`; `machines.test.ts` and `spectral.test.ts` also `deep-sandbox`, and `machines.test.ts` `deep-sandbox
--target x86_64-apple-darwin`; `pack.test.ts` #544's fixture assembler (`tests/acceptance/544/wat`, into
`target/acceptance-544-wat/`); `budgets.test.ts`, once this machine can judge a timing, the merge base's `deep-graph`
(`git archive` of `git merge-base HEAD origin/main` into `target/acceptance-399-base/<sha>/`, #399's helper). No Cargo
feature is added and `deep-show` is built one way. Helpers are imported from the suites `222/`, `399/`, `200/` and
`544/`; nothing else but Node and vitest. No test reaches the network. `lane.json` says the folder runs alone
(binary), with `budgets.test.ts` timed and `machines.test.ts` slow (its first run builds a second target).

`taste.test.ts` writes its pictures to `target/acceptance/227/` and is INCONCLUSIVE until the call on them is recorded
(The taste call). `BASE-FAILURE.txt` is the suite's run at the base. The suite needs no line outside this folder; the
implementer adds `twins.json` and `twins/<name>/lines.json` here, and the one `TASTE.json`.

## The surfaces under test

**Every name below that the issue, the design and the base don't give is this job's choice, marked *(chosen)***; the
implementer builds exactly these, or a dispute goes to a blind redraft. There are six.

### `deep-show run`: where packs install and layouts are laid out

As the base has it: one scenario line in, one answer out; the scenario's `packs: [{id, dir}]` installed before the
first call; `install_pack`, `packs` (`{pack, version, state, issues}`), `registries`, `schedule`
(`interfaces["graph@1"].digest`), `sandbox` (`runs`), `resolve {doc, registry, name}` (`entry {name, registry, origin,
pack}`), `deep show` with `include: ["issues"]`, and `eval {doc, t, paths}` with its `nodes` (`{operator, module,
item, run}`).

- **Documents** are films as your shell sends them (`format: 1`, `profile: film`, `seed`, `requires.modules.graph`,
  `packs: ["<owner>/<name>@<version>"]`), each graph a `graph@1` item whose `params` hold `graph: {nodes, edges}`,
  `layout`, and the design's `layouts`. A layout names an entry as the design writes it: `algo: "circular"`, `algo:
  {"stress": {"iterations": 12}}`, `algo: "acme.radial"`; a mixing layout is `{mix: {from, to, at}}` with no `algo`,
  `seed` or `memory`; a named layout holds its own `memory` (`{algo: "pinned", seed, memory}`).
- **A graph's places in a frame** are read from the path the item draws in `deep-show`'s own frames, as at the base:
  `eval`'s `values["items/<graph>/path"]` holds one closed box a drawn node, `M x y L x+w y L x+w y+h L x y+h Z`, in
  stable-ID order (IDs sorted by byte), in the item's own space; any other subpath is ignored. A node's place is its
  box's top-left corner, as the layout memory writes it. The mix's tests give `at` as a constant, so a frame's path
  need not follow a channel.
- **The count per frame** is the base's: a frame's `nodes` whose `module` is `graph` and whose `run` is `ran`, by
  `item`; and `sandbox`'s `runs`, the providers run so far.
- **Listing and refusals** keep the base's shapes: an entry of `graph.layout@1` is listed `{name, origin, pack, value,
  kit: {verdict, rules: [{rule, verdict, message}]}}`, `value` as the pack wrote it (`provider`); the registry row has
  `owner: "graph"`, `fill`, `planted: [{name, result}]`. A pack's refusal is an error issue of its `packs` row: for a
  kit failure it names the registry, the entry and the rule anywhere in the issue; for a bare name its `actual.entry`
  is the entry and the issue names `<pack>.<name>`, here `network.circular`.

### `deep-canvas-render`: where a graph draws whole

`geometry {doc, look: "clean", item, t}` (`graph: {nodes: {id → box}, routes: {edge → [[x, y], …]}}`, in document u;
at zoom 1 a px is a u) and `raster {out, doc, look: "clean", t}`, as at the base, on documents that hold the design's
`layouts`, `mix`, `appear` and `route.mode`, with channels at the design's paths
(`items/<graph>/params/layout/mix/at`, `items/<graph>/params/graph/nodes/<row>/appear`, the row the node's place in the
list the document wrote; a keyed node also writes `appear: 0`).

- **The view holds no pack store** (and refuses a pack's layout no check laid out, `layout.algo_unsupported`, as the
  design says), so these tests hand it the places a check wrote as the memory of a pinned layout: `layouts.b =
  {algo: "pinned", seed, memory}`, the memory the boxes `deep-show`'s frame drew for `algo: circular` or `algo: force`
  (Readings, 3).
- **`pick: [x, y]`** *(chosen)*: on a `geometry` line for a `graph@1` item, a point in document u; the answer's `graph`
  gains `picked`, the ID of the drawn node whose box holds the point, else `null`. The tests pick only at nodes' centres.

### `deep-sandbox`: one program outside the app, on two machines

`{"call": "provide", "provider": {"program": base64, "params", "out"}, "params", "seed"}` → `{"ok": true, "trap":
null, "bytes": base64}`, as #192 left it, with two additions:

- **`assets: [base64, …]`** *(chosen)*: each copied in from `assets_at` as an asset is (a u32 length, then its bytes),
  in order. The tests give a provider's own assets and then the graph's bytes, exactly as the design lays `graph_in`
  out (header, 40-byte node rows and 16-byte edge rows, in stable-ID order).
- **`bytes` of a `rows` output** *(chosen)*: the rows as the program wrote them at `out_at`, the u32 row count and then
  each column in name order (`node` i64, `x` f64, `y` f64); the columns alone, with no count, read the same here.

### `deep-graph layout`

As #399 left it (`{graph, layout, memory}` → `{ok, memory, replaced, ms}`), for criterion 7's local change. Nothing
added.

### The test packs *(chosen manifest)*

`pack.json` in #192's form: `{name, version, license, description, requires: {core, modules: {graph, sandbox}},
providers: {radial: {program: sha256, params: {}, out: {rows: {columns: {node: "i64", x: "f64", y: "f64"}, max_rows:
512}}}}, entries: {"graph.layout@1": [{name: "<pack>.radial", provider: "radial", description}]}, assets: [{path,
sha256, size, license}]}`. The provider declares no `graph` param *(chosen)*: the design names the use's `graph_in`
param `graph` and asks for no declaration, so `params` hold only the algo's fields, here none.

### Planted programs

| Name | Where | The wrong program | Criterion |
|---|---|---|---|
| `bare_names_from_any_pack` *(chosen)* | the scenario's `planted` | the pack check admits a bare entry name from any pack; all else as shipped | 9 |
| `kit_admits_all:graph.layout@1` | startup `--planted` (#200's) | the layout kit admits every entry | 6 |
| `moves_pinned`, `nan_isolated`, `changes_twice` | the registry's planted entries *(design)* | each breaks one rule of the kit | 6 |
| `test/shove`, `test/hollow` | this suite's packs | `radial` with one line changed: it never reads `pin`; it scales by degree ÷ degree | 6 |

### The taste files *(chosen names)*

`target/acceptance/227/petersen-circular.png`, `petersen-force.png`, `glide-25.png`, `glide-50.png`, `glide-75.png`
and `glide.apng`, and the call in `tests/acceptance/227/TASTE.json` (The taste call).

## Fixtures

All in `helpers.ts`, written from the issue's numbers; every node is 40 × 24 u unless said, spacing at the design's
defaults (node 24, rank 48, edge 12) unless said, seed 7.

- **Six nodes**: IDs `n2, a, B, n10, m, Z` as listed, so stable-ID order is `B, Z, a, m, n10, n2` (bytes: capitals
  first, `n10` before `n2`); `m` is 56 × 32; `spacing.node` 40. So d = 56, L = 96 and the radius is L / (2 sin 30°) =
  96 u.
- **The Petersen graph**: `o0…o4` on the outer ring (`c<k>`: o<k>–o<k+1>), `i0…i4` inside (`t<k>`: i<k>–i<k+2>),
  spokes `s<k>`: o<k>–i<k>; nodes and edges listed shuffled. Its Laplacian's eigenvalues are 0, 2 five times and 5
  four times, so both spectral axes come from one five-dimensional space.
- **A path of four**, `a–b–c–d`, listed `d, b, a, c`: its eigenvalues differ, so order and sign decide its axes.
- **The kit's graph**, as the design gives it (`a`–`e`, edges a–b, b–c, c–a, c–d, `d` pinned at centre [200, 120], `e`
  alone), used only to check this suite's own programs in Node before a pack is written.
- **Layout A**: pinned places. For the midpoint, the Petersen graph in three levels by breadth from `o0` (`levels`);
  for the glide the view draws, B's ring turned 36° and grown 1.7 times about its centre (`spunOut`), so no two boxes
  an edge joins ever overlap and every route is well defined in every frame.
- **`fixtures/radial.wat`**, the test pack's layout: it reads the graph at `assets_at` (n, m, the spacing, each node's
  w, h, x, y and pin, each edge's ends), counts degrees, and puts node k of n at radius 3(d + spacing.node) +
  (d + spacing.rank) × (most edges − its edges) about [512, 512], at the point of the circle whose rational parameter
  is (2k + 1 − n) / n; a pinned node keeps its x and y. `pack.test.ts` runs it in Node on the kit's graph and on the
  Petersen graph, so a fixture bug fails there, and takes its expected places from that run.

## Criteria to tests

IDs are `#227.` and the first 8 hex digits of the SHA-256 of each criterion's text (`criterionId` in
`scripts/proof-change.mjs`). Each test's name starts with its ID.

| Criterion | File (tests) | What it holds |
|---|---|---|
| 1 `#227.cd4aa4b4` | `circular.test.ts` (1) | The six nodes, `algo: circular`, the pack pinned: presented; six boxes; about the mean of the six centres every radius is equal within 1e-9 u and is 96 u, node k in stable-ID order stands at 60k° within 1e-9°, turned from +x towards +y, and the box around the boxes starts at [0, 0] |
| 2 `#227.3e9d9ba5` | `machines.test.ts` (2) | **Force**: the Petersen graph, seed 7, in two `deep-show` processes: the same places bit for bit, ten different ones, and other places at seed 8. The pack's `force` program on the graph's bytes through `provide`: the same bytes twice on this Mac, other bytes at seed 8, every value finite, the document's places within 1e-9 of them; then on the x86_64 build under Rosetta 2: the same bytes, byte for byte. **Stress**: one document lays the graph out at `iterations` 0, 1, … 300; 0 is circular's places, the default is 300's bit for bit, the design's energy never rises from one count to the next (1e-9 relative), and falls by more than half overall |
| 3 `#227.bd44179b` | `spectral.test.ts` (2) | `spectral_reversed` is another program than `spectral` and writes the same bytes for the Petersen graph and for the path. In a document, each graph stands within 1e-6 u of where its Laplacian puts it with no solver: the path at its two lowest eigenvectors, by eigenvalue, each scaled to L√n / 2 with its first entry positive; the Petersen graph at the first node's unit vector projected onto the eigenvalue-2 space and the second's made orthogonal to it; and the document's places are the provider's rows within 1e-9 |
| 4 `#227.c32b53d2` | `glide.test.ts` (2) | **Midpoint**, in `deep-show`: layouts `a` pinned and `b` `algo: circular`; B is a circle; at `at: 0.5` each node is at the midpoint within 1e-9, at 0.25 a quarter of the way, at 0 and 1 at A's and B's places bit for bit. **Edges**, in the view: the glide over 2 s, 121 frames at 60 a second, straight and `route.mode: spline`: every edge has a route of 2 points (17 for a spline) whose ends lie within 0.5 u of its two nodes' boxes' outlines as that frame draws them, a straight one on the line through their centres; at `at` 0, 0.25, 0.5, 0.75 and 1 the nodes stand at from + (to − from) × at within 1e-9 |
| 5 `#227.cbb93e61` | `appear.test.ts` (1) | The Petersen graph pinned, growing node by node in breadth-first order, each node's `appear` keyed 0 then up to 1: just before each node enters and once all have, the view draws exactly the entered nodes, each at its place, and exactly the edges between two of them; a pick at a hidden node's centre answers `null`, at an entered node's its ID |
| 6 `#227.bc02671c` | `pack.test.ts` (2) | `acme/acme@1.0.0` installs with no error; no Rust source names `acme.radial`; `graph@1`'s digest is the same before and after the install; `graph.layout@1` is graph's, filled by module, first-party pack and pack, lists graph's five and `acme.radial` (origin `pack`, kit PASS on `same_bytes`, `pinned_kept`, `finite`); the Petersen graph laid out by it stands within 1e-9 of where the program puts it. `test/shove` and `test/hollow` are refused, each error naming the registry, the entry and its rule, and neither is listed; the planted `moves_pinned`, `nan_isolated` and `changes_twice` each fail their one rule, the message naming the entry; `--planted kit_admits_all:graph.layout@1` is refused at the seal, naming the registry and the planted entries |
| 7 `#227.54668770` | `budgets.test.ts` (1) | **Per frame**: a graph laid out circular and one held at mix 0.5 run no `graph` node in a second frame, a graph whose mix a channel keys does, and `sandbox`'s `runs` are the same after two frames. **Budgets**: one node added to a kept picture of 10,000 nodes, ten changes a process, five processes after a warm-up: each run's slowest `ms` against 50, each run's peak resident memory against 100 MB, judged by `judgeLimit`; then the merge base's `deep-graph` on the same changes, a p50 over 50 samples a side no more than 50% above it |
| 8 `#227.790f4a32` | `taste.test.ts` (1) | No other file of the suite reads a picture or the call. The Petersen graph's circular and force places from a check; the view draws each, and a film that grows the graph node by node and then glides it to the ring (the Proof line's), 181 frames; each PNG is its document's size and carries ink; the six files written; then `TASTE.json` |
| 9 `#227.4b4625b5` | `first-party.test.ts` (3) | `deepbuild/network@1.0.0` installs; its seven entries are listed bare, origin `first_party`, kit PASS; `circular` is the pack's, naming its provider; `spectral_reversed` isn't listed; `resolve` of `circular` through a document that pins the pack answers that entry, and the six nodes stand on its circle; with no pack pinned the document is refused, `layout.algo_unsupported`. The folder copied byte for byte installs; with one byte of `description` changed it is refused, an error whose `actual.entry` is `circular` naming `network.circular`, and no `circular` is listed. Under `bare_names_from_any_pack` the changed copy installs and takes `circular`, so the same check fails |

## Wrong programs

Each is one fault in the work; the implementer plants those the issue doesn't name as `twins/<name>/lines.json`.

| Criterion | The wrong program | The test that fails, and what its message names |
|---|---|---|
| 1 | `circular` turns from +x towards −y (or starts at 90°, or takes the nodes as listed, or each node's own size for L) | `circular.test.ts`: the first node off its angle, such as `Z, node 1 in stable-ID order, stands at -60°`, or the radius |
| 2 | `force` draws its start places from the clock, or walks a hash map; `stress` takes every sweep, one that overshoots too | `machines.test.ts`: `a second process: <node> is at …, not … bit for bit`; `after sweep <k> the energy is …, up from …` |
| 3 | `spectral` takes its solver's first two vectors as they come | `spectral.test.ts`: the graph whose `spectral_reversed` bytes differ; the first node off its place |
| 4 | the mix eases `at`; the routes are kept from layout A | `glide.test.ts`: `at mix 0.25: <node> is at …`; `straight, frame <k>: edge <id> ends at …, <n> u from its node` |
| 5 | a hidden node's edges still draw; a hidden node still answers a pick; `appear` keyed by stable-ID row | `appear.test.ts`: `routes are drawn for <ids>`; `a pick at <id>'s place answers "<id>", not null`; `<id>, whose appear is 0, is drawn` |
| 6 | the kit runs a layout once; graph's digest takes a pack's entries in; the graph module names a pack. The fixtures `test/shove` and `test/hollow` are their own wrong programs | `pack.test.ts`: `the planted changes_twice doesn't fail the rule same_bytes alone`; the digest's two values; the source file that names `acme.radial`; the pack that wasn't refused |
| 7 | a pack's layout laid out again in every frame; a local change that lays every rank out again | `budgets.test.ts`: `a graph operator ran for still`, or the two `runs`; the five readings against 50 ms |
| 8 | a blank frame; a call recorded on other pictures | `taste.test.ts`: the file with no ink; INCONCLUSIVE, naming each picture's two hashes |
| 9 | the check matches the owner's name (the base's). The changed manifest is its own wrong program, and `bare_names_from_any_pack` the planted one | `first-party.test.ts`: `deepbuild/network@1.0.0 with one byte of its description changed is installed … not refused` |

## The Oracle page's tests, in our own terms

The lane that runs upstream tests against our output waits on #136 and is BLOCKED; it is not this suite's. Here:
criterion 1 holds the page's angle formula, node k at 360k / n, on our output at 1e-9; criterion 3 holds both of the
page's checks, the reversed and negated solver through `spectral_reversed` and any basis of an eigenspace through the
Petersen graph's closed form, which uses no solver, with the lowest directions and their scale; criteria 4 and 5 hold
the page's invariants, every edge's ends on its vertices after each move and a vertex leaving with its edges, in every
frame of a glide and at every step of a growth. The midpoint and the pick are ours.

## The taste call

`taste.test.ts` writes the six files to `target/acceptance/227/`. They are attached to the pull request and shown to
the owner in the session; that is the implementer's. The answer goes in `tests/acceptance/227/TASTE.json`, the one
file added to this folder for it:

```json
{"issue": 227, "criterion": "#227.790f4a32", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"petersen-circular.png": sha256, "petersen-force.png": sha256,
 "glide-25.png": sha256, "glide-50.png": sha256, "glide-75.png": sha256, "glide.apng": sha256}, "note"?: string}
```

With no call recorded the test is INCONCLUSIVE; a call on other SHA-256s is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this
run's files passes. No other test reads a picture.

## Readings where the issue and the design leave a choice

1. **"About the layout's centre"** is the mean of the six centres; "within 1e-9" is 1e-9 u on each radius and 1e-9°
   on each angle. The radius 96 u and the origin of the picture are the design's.
2. **"Two machines"** are this Mac's arm64 build and its x86_64 build under Rosetta 2, the cheaper leg that crosses
   an architecture; the run is the sandbox module's own `provide`, on the bytes the design gives for `graph_in`, tied
   to the document by its places. "Byte-identical positions" are the rows' bytes.
3. **"A circular layout B" in the view**: `deep-canvas-render` draws edges and holds no packs, and `deep-show` lays a
   pack's layout out and draws boxes. So the midpoint is held in `deep-show` on the document as an author writes it,
   and the edges in the view, on B's places as the check wrote them, handed over as a pinned layout's memory. The
   screenshots are drawn the same way.
4. **"At every frame"** is every frame of a 2 s glide at 60 a second; "ends on its nodes" is each end within 0.5 u of
   its node's box's outline in that frame, with the point counts and the straight line the design gives.
5. **"Never rises between iterations"** is read from outside: `iterations: k` is the layout after k sweeps, so the
   energies at k and k + 1 are two consecutive iterations'. The energy is the design's sum, with L = 64.
6. **"Hides"** is the view's `geometry`: no box and no route. **"Isn't picked"** is the view's `pick`.
7. **"No graph-module change"** is behaviour plus one guard: the pack is written at run time, and no Rust source
   under `crates/` names `acme.radial`.
8. **"A local change"** is #399's: one node added to a layered graph of 10,000 with its memory, by the layout's own
   `ms`, on the dev binary. **"The reference Mac"** is one of the four the design lists, as `scripts/benchmark.mjs`
   holds them (`references`, imported with `judgeLimit`, never copied); this machine, a Mac17,10, is one.
   **"Compared with the merge base"** is the design's regression rule, a p50 more than 50% above the merge base's.
9. **"One byte of its description"** is one letter of the manifest's own `description`, changed in the file's bytes;
   nothing else differs.

## Legs that read BLOCKED or INCONCLUSIVE

- `machines.test.ts`: `BLOCKED:` when this isn't an arm64 Mac, `rustup` lists no `x86_64-apple-darwin` target, or
  Rosetta 2 can't run a binary; never a pass.
- `budgets.test.ts`: the readings are always taken and printed with the load. Off a reference Mac, on battery, in
  Low Power Mode, hot, or at a load above the cores they are `INCONCLUSIVE:`, before the merge base is built; a FAIL
  needs all five runs over the limit by more than the margin, so load alone never fails it.
- `taste.test.ts`: `INCONCLUSIVE:` with no call, or a call on other files.
- `pack.test.ts`: `BLOCKED:` when #544's assembler doesn't build.

## At the base

Run once a file at `477dad50f` (`BASE-FAILURE.txt`): 15 tests, all fail at an assertion, none at a load, a build or a
type error. Where: the documents that pin the pack aren't presented (`layout.algo_unsupported`, or `graph@1.0 does not
define layouts`); `packs/network-1.0.0/pack.json` isn't there; `acme/acme` is refused for the registry the build
doesn't declare, its provider admitted; `appear.test.ts` reaches the view, which draws every node and answers no
`picked`. In a first draft the budgets were two tests, and the timed one passed at the base (five runs of 16 to 19 ms
and 51 MB at a load of 9.4, and a p50 of 15.23 ms against the merge base's 15.39): that sentence holds at the base by
its nature, so it now follows the per-frame count in one test, which fails there.

## Not settled

- Whether an x86_64 `deep-sandbox` runs under Rosetta 2 wasn't seen: every test fails before that leg at the base.
- How a view is handed a pack's layout in the app. The design says every view draws the places the check wrote;
  these tests hand them over as a pinned layout's memory and ask for no other way.
- `lane.json` lists `machines.test.ts` as slow on its first run's build alone; no passing run was timed.

## Not tested, because no criterion asks

`shell`, `spiral` and `bipartite` beyond their listing and kit; a field outside its range and `layout.rows`; a
`mix` that names no layout or one that mixes; opacity between 0 and 1; the item a hidden node names; a hidden edge's
pick; `graph_in` outside a layout and its refusals; `direction: right`; content keys.
