# Acceptance tests for #915: flow diagrams, bands whose widths are bound values, balanced at every node

Written first, blind, from issue #915 (its opening paragraph, Scope, Fields with every "It can never", eight
acceptance criteria, Proof, Not in scope and Depends on), the six design sections it links and those the job was
pointed to, and base commit `4fc6eee26` ("Merge pull request #4136 …"), by a job that never saw an implementation;
none existed, and no other worktree, branch, pull request or session was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test per
sentence a criterion makes, with its control and its wrong programs.

## What was read

- Issue #915, whole; issues #310, #399, #406, #202, #489, #308, #227, #1051 and #902 for the words #915 cites.
- `docs/canvas-primitives.md`: Graph and layout memory `graph@1`, `layout@1` (the `sankey` sentence in its Fields);
  Graph and layout memory: network layouts (as built by #227); Route `route@1`; Curve `curve@1`; Honest numbers; Pack;
  Pack: kinds in any pack; Pack: kind rules and the kind kit (with "As built (#902)"); Registry and seal: registries;
  Channel and key; Driver; Bound value; Labels; Text `text@1`. `docs/technical-design.md`: Films and figures on the
  canvas; Graph, layout, route, label; Budget and Every task carries its own budgets; Wrong programs; Dogfooding.
  `AGENTS.md`.
- At the base, for call shapes only: `crates/deep-show/src/sandbox/graph_layouts.rs`, `frames.rs` (`eval`), `packs.rs`
  (`expansions`), `data_hash.rs`, `kinds/replies.rs` (`deep_kinds`); `crates/deep-canvas-graph/src/{module,view,lib}.rs`;
  `crates/deep-canvas/src/document/{pack_kinds,pack_kinds/values,packs}.rs`, `template.rs`; `crates/deep-play/src/read.rs`;
  `packs/mech-1.0.0`; the suites `227/`, `902/`, `405/`, `406/`, `399/`, `222/`, `504-redraft-ac1/`, `172/`, `489/`,
  `1164/`, `1636/`, `1968/`. Every expected value comes from the issue and the design.

## What the base does, and what it lacks

At the base `deep-show run` presents a `graph@1` item, lays a pack's `graph.layout@1` entry out at check through its
`gen@1` provider (`provided` lists the row with its `ms`), draws a graph as one `path@1` of its nodes' boxes, refuses a
pack layout whose graph columns a driver writes (all but `appear` and `mix.at`), runs pack kinds' rules through a
claim's `{kind: "kind_rules"}` requirement and `verdict`, lists kinds and their kit in `deep_kinds`, answers `eval`
with `track`, `paths`, `texts`, `pixels` and `data_hash`, and raises `number_unsourced` on a typed number.

Nothing of #915 is built: no `packs/flow-1.0.0`, no `sankey` entry, no pack kind that draws a flow graph, no edge
`value` or graph `flow` that anything reads, no band, no `flow.balance`. Every test fails first where it asks for the
pack (`flowManifest`), an assertion of this suite.

## Run

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/915 \
  --no-file-parallelism --testTimeout=600000 <file>.test.ts        # one file at a time
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/915/tsconfig.json                # exits 0
rm -rf tests/acceptance/915/node_modules
```

Each file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features full`,
#405's `useBuilds`, honoring `CARGO_TARGET_DIR`), the one build the suite needs: no Cargo feature is added and no other
binary is built. Every process the suite starts installs the pack from `packs/flow-1.0.0`. Helpers are imported from
the suites `405/`, `902/` and `227/`; nothing else but Node and vitest. No test reaches the network. `lane.json` says
the folder runs alone, `budgets.test.ts` timed and `kit.test.ts` slow (it pages `deep_kinds` one process a page).
`taste.test.ts` writes its pictures to `target/acceptance/915/`. The suite needs no line outside this folder; the
implementer adds `twins.json`, `twins/<name>/lines.json` and the one `TASTE.json` here.

## The surfaces under test

**Every name below that the issue, the design and the base don't give is this job's choice, marked *(chosen)***; the
implementer builds exactly these, or a dispute goes to a blind redraft. There are seven.

### The flow pack *(chosen: its folder and name)*

`packs/flow-1.0.0/pack.json`, `deepbuild/flow@1.0.0`, offered to `deep-show run` as the scenario's
`packs: [{id: "deepbuild/flow", dir}]` and installing with `state: "installed"`, as `deepbuild/mech` does. It carries
the `graph.layout@1` entry `sankey` (bare name, `origin: "first_party"`, `pack: "deepbuild/flow@1.0.0"`, the layout
kit's `same_bytes`, `pinned_kept` and `finite` PASS; its manifest digest in `shipped.json`), and the kind below with the
rule `flow.balance`. Why one pack named `flow`: a rule's code is `<pack>.<rule>`, so `flow.balance` lives in a pack
named `flow`, and with the layout in the same pack a document pins one pack. Documents name it
`packs: ["deepbuild/flow@1.0.0"]`.

### The kind `flow.sankey@1` *(chosen: its name and that a flow graph is written as it)*

The issue makes `flow.balance` a kind rule and the design puts kind rules on pack kinds, so a graph the rule holds is
an instance of a pack kind. Its params are graph@1's `graph` and `layout` with the design's `flow`:
`{graph: {nodes, edges}, flow: {unit, scale, tolerance?, store?}, layout: {algo: "sankey", seed}}`; `route` is left
out, so `mode: band` is the default under `sankey`. It expands into one `graph@1` item, which draws it; the suite finds
that item's ID in the `deep_show` reply's `expansions` row for the instance (`derived`, the one whose `kind` is
`graph@1`), once a file. Drivers write the instance's own params (`items/flows/params/graph/edges/<row>/value`), the
path Bound values through a driver take in the base (a var `controls/<id>/value` or `data/<name>`).

### A source's own bound value *(chosen: a node column `value`)*

Scope says "A source's inflow is its own bound value"; the Fields give no column for it. A node no edge enters takes
`value: bound value` (≥ 0), its inflow, in the graph's unit. Under `sankey` it draws as a band `value × scale` wide that
ends on the source's in-side (its left side, `direction: right`), its other end left of it on no node.

### The drawing *(chosen: bands in the graph's own path)*

Read as #227 reads boxes: `eval {doc, t, paths: ["items/<graph>/path"]}` gives the `d` the graph item draws, in its
own space, at zoom 1 a px a u. Absolute `M`, `L`, `C` and `Z` only. A node is a closed rectangle subpath
`M x y L x+w y L x+w y+h L x y+h Z`, one per drawn node in stable-ID order, as at the base. A band is a closed subpath
holding at least one `C`; its two ends are its anchor points (each command's end point) at its least and its greatest
x, and its width at an end is the span of the ends' y. A band belongs to the edge whose start node's right side holds
its left end and whose end node's left side holds its right end, within 0.5 px; to a source's inflow when its right end
is on the source's left side and its left end lies left of it. Any other band is stray, and fails.

### A label bound to an edge *(chosen: the counter's source)*

A `text@1` whose `text` is `{counter: {source: "items/<instance>#<row ID>/value", tabular: true, format: {unit: "W",
precision: 0, group: "none"}}}` shows that edge's (or a source node's) evaluated value, as #902's label shows a value
and in the anchor form the base gives a mark set's rows (`items/<set>#period/by`). `eval`'s `texts` read what it shows.

### A band width typed in px *(chosen: an edge column `width`)*

The planted program of criterion 4: the light edge carries `width: 12` beside its value.

### The budget's readings *(chosen)*

"Lays out" is the `ms` of the graph's row in `provided` after the first check; "a change of values alone relays out"
is the `ms` of the row the check of a second revision writes, a revision that multiplies every value by 1.5 and
changes nothing else.

### As the base and the design give them

`deep_show` (alpha's), `verdict`, a claim's `{kind: "kind_rules"}` requirement and its row's `result` (`PASS`, `FAIL`,
`INVALID`); a rule's issue read through `ruleOf` (`code: kind_rule` with `actual.rule`, or the code itself);
`deep_kinds {op: "list", registry: "kind@1", cursor}` with `kit: {verdict, examples: [{example, raised}], twins:
[{example, expect, raised}]}`; `pack.json`'s `kinds."flow.sankey@1"`: `rules`, `examples: [sha256]`, `twins:
[{example, expect}]`, each an asset; `registries` and the `graph.layout@1` listing (#227); `provided`; `eval` with
`track` (`{t, seq, control, value, writer: "you"}`), `data_hash`, `texts`, `pixels` (snapshots in the evidence store by
sha256); `number_unsourced`. **What an issue names** is read from its fields other than `what`, `fix` and `close`: an ID
as a whole word there, or as a value of `actual` (a string, a list holding it, or an object with that `id`); an edge
also by a `path` at its row, `items/<item>/params/graph/edges/<row>`. A gap is a number of that size (either sign); a
time is `t`, `time` or `at`, in flicks or as `"<seconds>s"`.

## Fixtures

All in `helpers.ts`, written from the issue's numbers. Every film is 640 × 360 u, 3 s at 30 frames a second, with a
still 2D camera, pinning the flow pack. The instance `flows` at [160, 60]: nodes `lamp`, `light`, `thermal` (each
declared 12 × 12, which `sankey` replaces), edges `shine` (lamp → light) and `heat` (lamp → thermal), so the edges'
ID order (`heat` first) is the reverse of their end nodes' (`light` first); `flow: {unit: "W", scale: 2}`;
`layout: {algo: "sankey", seed: 915}`.

- **The lamp** (criteria 1, 4, 5's control): lamp 60 W, shine 6 W, heat 54 W.
- **The slider** (2, 8): the slider `input` over 0 to 60 W; drivers write lamp = v, shine = 0.1 × v, heat = 0.9 × v;
  61 track entries, k W at k/30 s, and the samples at (k + 0.5)/30 s.
- **Short by 4 W** (3): sinks 6 W and 50 W; and with `store: {lamp: 4}`.
- **Sourced** (4, 8): the lamp's numbers as `data` constants with sources, written to the graph by drivers, so a label
  traces to a source.
- **Zero** (5): lamp 54, shine 0, heat 54. **Negative** (5): lamp 60, shine −6, heat 66.
- **Two hundred flows** (7): 10 ranks of 20 nodes; each node of ranks 0 to 8 feeds two of the next rank and the first
  five of ranks 0 to 7 also one two ranks on, 400 edges; sources 10 to 29 W, each node's inflow split evenly, so every
  node balances; scale 0.1 px per W.

## Criteria to tests

IDs are `#915.` and the first 8 hex digits of the SHA-256 of each criterion's text (`criterionId` in
`scripts/proof-change.mjs`). Each test's name starts with its ID.

| Criterion | File (tests) | What it holds | A wrong program it fails on, and what the message names |
|---|---|---|---|
| 1 `#915.19b56d69` | `layout.test.ts` (2) | `sankey` listed, first-party, kit PASS; the lamp drawn: lamp 120, light 12, thermal 108 px tall and 12 wide, the sinks one rank right of the source; the inflow band 120, shine 12, heat 108 px at both ends within 0.5 px, no stray band; the two bands leaving lamp from its top, contiguous, to its bottom, 120 px, the one to the higher sink on top. In two processes the layout row and the drawn path are the same bytes | a band whose width ignores the scale or reads its node's height (`… the band is 120 px wide …, not its value × 2 px = 12 px`); bands stacked in edge-ID order (`the upper band leads to thermal, which stands below light`); a node as tall as its inflow only (`lamp is 0 px tall`); a layout that reads a hash map's order (`the layout's rows are the same bytes in a second process`) |
| 2 `#915.2eea8075` | `slider.test.ts` (1) | 61 samples, played: each band its value × 2 px within 0.5 px, none drawn at 0 W, each node at its rank's x, light and thermal in one order; the hash at 10 W ≠ at 50 W; a second process seeking the samples odd ones backward then even ones forward gives each sample's played hash | the layout re-ranks or reorders when values change (`… light and thermal swapped their order`); widths kept from the check's values (`at 0.5 s … not 24 px`); a band that steps from the previous frame (`sample k: seeked …, played …`) |
| 3 `#915.19e06746` | `balance.test.ts` (1) | Short by 4 W: the `kind_rules` row INVALID, `flow.balance` naming `lamp`, a time within the film and a gap of 4; with `store: {lamp: 4}`: presented, PASS, nothing raised | a check that ignores `store` (`… stores 4 W the graph balances`); one that names the sink instead of the node (`flow.balance names the source node lamp …`); one that warns, FAIL, instead of refusing (`is INVALID`). The sinks that don't add up are their own wrong program |
| 4 `#915.3c1cd792` | `labels.test.ts` (3) | The counter on `shine` reads `6 W`, no `number_unsourced`; typed `6 W`: `number_unsourced` naming `light_label`; `width: 12` on `shine`: an error naming `shine`, beside a clean lamp with no error | a label check that skips graph labels, or a counter that reads 0 (`reads 6 W`); the typed label and the typed width are their own wrong programs; a width column read and drawn (`an error naming the edge shine`) |
| 5 `#915.ce4ec90a` | `zero.test.ts` (2) | Zero: presented, no error, exactly two bands, each 108 px at both ends, no NaN, infinity or null-among-numbers in the drawn path, the graph's evaluated params or its place, a data hash; negative: the row INVALID with an error naming `shine`, beside the lamp's PASS | a 0 that divides by zero (`… holds null among its numbers`, or the path's NaN); a zero-width band drawn (`two bands are drawn …`); a negative value clamped to 0 instead of refused (`a negative value is INVALID`). The negative value is its own wrong program |
| 6 `#915.726c5f11` | `kit.test.ts` (1) | `deep_kinds` lists `flow.sankey@1` with kit PASS, a clean example raising nothing, each twin raising its code; the kind carries `flow.balance`; every rule has a twin among the pack's examples; each example shown in two processes expands and lays out to the same bytes (rows' `ms` aside), each clean one presented raising no rule, each twin raising its rule | a kit that builds once (`… built to other bytes the second time` when the layout isn't stable, or a kit verdict PASS with a twin that raised nothing); a rule with no twin |
| 7 `#915.46c63c3a` | `budgets.test.ts` (1) | 200 nodes and 400 edges; a warm-up and five processes, each reading the first check's layout `ms` and the values-only revision's; `judgeLimit` against 50 and 5 ms with each run's load; FAIL fails; otherwise INCONCLUSIVE, always | a relayout that lays every rank out afresh on a values change, five runs over 5 ms by more than the margin on a reference Mac (`no reading is over its limit`) |
| 8 `#915.1b6d99d8` | `taste.test.ts` (1) | The sourced lamp with its three labels drawn once, and the slider's 61 samples, from `eval`'s pixels; frames 10 and 50 differ; `lamp.png` and `slider.apng` written; then `TASTE.json` | a blank or still recording (`the bands move between the recording's frames`); a call recorded on other pictures (INCONCLUSIVE, naming both hashes) |

No other file reads a picture or the call.

## The taste call

`taste.test.ts` writes `target/acceptance/915/lamp.png` and `slider.apng` (61 frames, 33 ms each). They are attached
to the pull request and shown to the owner in the session; that is the implementer's. The answer goes in
`tests/acceptance/915/TASTE.json`, the one file added to this folder for it:

```json
{"issue": 915, "criterion": "#915.1b6d99d8", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"lamp.png": sha256, "slider.apng": sha256}, "note"?: string}
```

With no call recorded the test is INCONCLUSIVE; a call on other SHA-256s is INCONCLUSIVE; `looks_wrong` fails;
`looks_right` on exactly this run's files passes.

## Readings where the issue and the design leave a choice

1. **Which bands and nodes criterion 1's graph holds.** Three nodes, `lamp` the source and `light` and `thermal` the
   sinks, and three bands: the lamp's own inflow (60 W, 120 px) and the two edges (12 and 108 px). This is the one
   reading every sentence fits: "one source (lamp input, 60 W) and two sinks" counts three nodes; "the two bands
   leaving the source node stack to its full 120 px height" puts both edges on the source, so the 120 px band can't
   leave it and must enter it; Scope's "A source's inflow is its own bound value" gives the source that value; and
   criterion 3's sinks of 6 and 50 W leave the *source* node 4 W out, with the store on the source making it pass. A
   fourth node `input` feeding `lamp` would put the gap on a node that isn't a source and leave the source node one
   band.
2. **"Fails `flow.balance`"** (criterion 3) is read with Scope's "A node out of balance is `INVALID`": the
   `kind_rules` row INVALID, as a refusing rule makes it (#902). "The sample time" is a time the issue names, within
   the film; the graph is constant, so any sample the check takes is out of balance.
3. **"At 30 samples a second while the slider moves"**: one track entry a frame, k W at k/30 s, sampled half a frame
   later; 0 W draws no band, as criterion 5 says. "Keep their rank and order": each node's x as at 1 W, within 0.5 px,
   and the sinks' order in their rank. "Seeked or played": one process evaluating in order, another in a jumbled order.
4. **"Fails, naming the edge"** (criterion 4) is an error naming `shine` on the show; "INVALID, naming the edge"
   (criterion 5) the row's result with such an error on the show or the row.
5. **"No NaN anywhere in the evaluated data"**: the data hash covers each drawn item's fields and transform, so the
   test reads the graph item's path, its evaluated params and its place: no `NaN` or infinity in any text, and no
   `null` beside numbers in a list, which is how a non-finite number reaches JSON.
6. **"Every example builds to the same bytes twice"**: each example shown in two processes, its `expansions` and its
   `provided` rows, each row's `ms` left out (it is a wall time).
7. **"On a reference Mac … against its merge base"**: the reference Macs are `scripts/benchmark.mjs`'s `references`,
   read through `judgeLimit` (imported, never copied); this machine, a Mac17,10, is one. The merge base has no `sankey`
   to time, and the criterion is measured "in the scheduled budget window", which a test run isn't, so the test takes
   the readings, fails on a FAIL, and is otherwise INCONCLUSIVE; the PR says `Part of #915` until the window closes it.

## Legs that read BLOCKED or INCONCLUSIVE

- `budgets.test.ts`: always `INCONCLUSIVE:` after its readings, with the load and `judgeLimit`'s reason, unless every
  run is over a limit by more than the margin on a fit reference Mac, which fails. Never a PASS.
- `taste.test.ts`: `INCONCLUSIVE:` with no call, or a call on other files.

## Not settled

- How `flow.balance` reads the derived graph's evaluated values at each sample, and which samples the check takes; the
  tests read only what it names.
- Whether a driver on an instance's graph column reaches the derived graph in the frame; criterion 2 needs it.
- `kit.test.ts`'s run time: it starts one process a page of `deep_kinds` until it finds the kind.

## Not tested, because no criterion asks

`direction: down`, `align`, `node_width` and `gap` set, `tolerance` set, a sink's store, a cycle's refusal, `route.mode`
written out, a node label, the 3D ribbons (#1051), and that the canvas core gains nothing.

## At the base

`BASE-FAILURE.txt` is the suite's run at `4fc6eee26`, one file at a time through the throttle: 8 files, 12 tests,
all failing at this suite's first assertion, `flowManifest`'s "the first-party flow pack is in the checkout at
packs/flow-1.0.0/pack.json", none at a load, a build or a type error. No control passes at the base by its nature,
since every test asks for the pack first. Each file took 2 to 4 s once `deep-show` was built; a warm passing run will
be longer (kit.test.ts pages `deep_kinds`, budgets.test.ts runs six processes on 200 nodes), and wasn't timed.
