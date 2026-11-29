# Acceptance tests for #3263, criterion 4: a `nav.reach` need holds a pair to its bridge, and a route that skips it fails `nav.skipped`, naming the link

**This folder is criterion 4's first draft** (`#3263.a50d3e46`), written apart from `tests/acceptance/3263/` because
that suite held no test for it: the caller's ruling left the criterion out there, and the owner has since asked for
it. It answers that README's "Criterion 4 has no test here". Nothing under `tests/acceptance/3263/` changes, and no
file here imports one of that folder.

Written first, blind, from issue #3263 (its opening paragraph, Scope, `Runs on:` line, criterion 4 and Proof line; it
has no comments), the design sections it links and the base commit a7ae0e804 (its last merge is #3696), by a job that
never saw an implementation; none existed, and no other worktree, branch, pull request, plan or session was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one test for the criterion, and one more for the two Scope lines that one more call each holds on
the same fixture.

## What was read

- The issue as saved for this job, its criterion's ID computed from its body by `scripts/proof-change.mjs`'s rule, and
  #183, #271 and #272 as saved, which keep the navigate job, the search `nav.reach` has today, its link kinds and
  its tags.
- `docs/canvas-primitives.md`: Check input: `nav.reach`; Asset job: navigate (the graph's fields, a drop link, the
  `inside` tag); World and backend `physics.world@1`. `docs/technical-design.md`: Navigation. `docs/parallel-proof.md`,
  section 7 (a suite's own lane file). `AGENTS.md`, `docs/adr/0001-code-carries-no-comments.md`.
- At the base, for names and shapes only: `crates/deep-canvas-sandbox/src/layouts.rs` (`NAV1_DOC`, `NAV2_DOC`, the
  validator, `nav_level`) and `layouts/judged.json`; `crates/deep-physics-rapier/src/runner.rs` and `runner/audit.rs`
  (the calls `deep-physics` takes and how `query` and `audit` spell a reply); `crates/deep-canvas-physics/src/doc.rs`
  (a world's `shapes` and `bodies`); `tests/acceptance/2009/helpers.ts`, `1919/README.md`, the head of
  `415/README.md`, and `tests/acceptance/3263/` (README, BASE-FAILURE.txt); `scripts/lanes-lists.mjs` (`LANE_FILE`).

What the base does. `nav.reach` is a row of `crates/deep-canvas/src/registry/check_kinds.rs` and a design section: no
check, runner, job or fixture of it is in the tree. `deep-physics` takes no call `reach` and answers it
`{"ok":false,"code":"bad_input"}`, exit 0. None of the base's physics checks reports INCONCLUSIVE: a reply's `verdict`
is `PASS`, `FAIL` or `BLOCKED`, and the word is in no file of `crates/deep-physics-rapier` or
`crates/deep-canvas-physics`.

**What has run.** The file once on the base, through the throttle (BASE-FAILURE.txt): two tests, each failing at its
first judged reply of `reach`, none at load. No implementation existed, so no reply past that was judged on a check.
Those parts rest on the judges' own run, a plain node script, on replies of the shape each must pass and on wrong
ones (161 cases, seven wrong checks among them): each judge passes the good reply and fails each wrong one, naming
what its criterion names.

## Run it

```sh
npm ci                          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/3263-redraft-ac4 --testTimeout=600000 --no-file-parallelism ac04-bridge.test.ts
npx tsc -p tests/acceptance/3263-redraft-ac4/tsconfig.json
rm -rf tests/acceptance/3263-redraft-ac4/node_modules
```

The file needs one build, which #2009's helper starts itself, once, honoring `CARGO_TARGET_DIR`: `cargo build --locked
--bin deep-physics`, debug, copied into a temporary folder that is deleted after the file. No workspace package is
imported, so no `npm run build`. With the binary fresh the file took 2.2 s on the base at a one-minute load of 86; on
an implementation it makes one `check` and five `reach` calls in two processes. Each test passes #2009's timeout of 60
minutes above `--testTimeout`.

The folder runs alone by its own `lane.json`, reason `binary`. Nothing of it is in `scripts/lanes-lists.mjs`.

Gates. Cargo that isn't on the machine is `BLOCKED:` (#2009's helper), a failed test. A binary that doesn't build, a
process that doesn't exit 0 or answer each call, a reply without `ok: true`, a verdict, `failures` or `result.pairs`,
each fails its test, naming what is missing. Nothing here is INCONCLUSIVE as a test's outcome: no reading depends on
load or a device. No test waits for time. The only processes are `cargo` and `deep-physics`, each waited for.

## The surface

The issue and the design name, and this suite takes as given: `nav.reach` with `world`, `graph`, `starts`, `goals`
and `kinds: [walk | jump | drop | wall] = [walk, jump, drop]`; `needs: [{start, goal, through: [box | item ID]}]`;
the code `nav.skipped`, naming the pair and the route's nodes and links; a need INCONCLUSIVE, named, on a graph with
no node inside a `through` entry; one failure and no need judged for a pair the plain search doesn't join; the
result's `pairs: [{start, goal, reachable}]`; the layout `nav.graph@2`. They name no call.

**Every name below marked yours is this job's choice**, the least criterion 4 and those Scope lines need, in the
place the base's nearest check, `physics.query`, has its call. The implementer builds exactly this much of `nav.reach`
under this issue, or a dispute goes to a blind redraft.

| Call to `deep-physics`, one JSON line | Reply, one JSON line; the process exits 0 |
|---|---|
| `{"call": "reach", "world": World, "graph": base64, "starts": [point], "goals": [point], "kinds"?: [Kind], "needs": [{"start": point, "goal": point, "through": [ID]}]}` | `{"ok": true, "verdict": "PASS" \| "FAIL" \| "INCONCLUSIVE" \| "BLOCKED", "result": {"pairs": [{"start": point, "goal": point, "reachable": bool}]}, "failures": [Failure], "inconclusive"?: [{"start": point, "goal": point, "through": [ID]}]}` |

- **Yours: the call's name, `reach`**, beside `check`, `query` and `audit`.
- `world`: a `physics.world@1` document, inline, as `check` and `query` take one.
- **Yours: `graph`**, the graph's bytes in the registered layout `nav.graph@2`, as standard base64 with padding, as
  the runner's checkpoints carry their `state`. **`reach` doesn't refuse a graph by its `source`** (Readings).
- `starts`, `goals`: points `[x, y, z]` in m, each placed on the node under it as the design says. `kinds`: the
  design's names; absent, `[walk, jump, drop]`.
- `needs`: the issue's. **Yours:** a need names its pair by value, its `start` an entry of `starts` and its `goal`
  one of `goals`; a `through` entry here is an item's ID, a string.
- **Yours: the reply.** `verdict`, with `INCONCLUSIVE` a fourth word beside the base's three (no test here reads
  `BLOCKED`). `result.pairs`: one object a start and goal, with `start` and `goal` as given and `reachable`, what the
  plain search over `kinds` found, whatever a need says; a pair's other fields (the design's `step`, `nearest`)
  aren't read. `failures`: a list of objects, empty when nothing fails. `inconclusive`: the needs that couldn't be
  judged; absent reads as empty. Any other field (`what`, `kind`, `key`) is free.
- **Yours: how a route names its nodes and links.** A node is its 0-based index in the graph's nodes; a link is its
  0-based index in the graph's links, in the bytes' order (sorted by (a, b)).

One well-formed call, the twin's with `kinds` (the graph's 2,376 characters stand as a placeholder):

```json
{"call": "reach",
 "world": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4, "gravity": [0, -9.81, 0], "seed": 2009, "mode": "dynamic",
           "capacity": {"bodies": 64, "shapes": 64, "joints": 64, "contacts": 256, "particles": 0}, "backend": {"name": "rapier3d", "version": "=0.36.1"},
           "shapes": {"near": {"kind": "box", "half": [1, 0.5, 0.5]}, "step": {"kind": "box", "half": [0.5, 0.75, 0.5]}, "ledge": {"kind": "box", "half": [1, 1, 0.5]},
                      "bridge": {"kind": "box", "half": [2, 0.125, 0.625]}, "far": {"kind": "box", "half": [1, 0.5, 0.5]}, "quay": {"kind": "box", "half": [0.5, 0.5, 1]},
                      "jut": {"kind": "box", "half": [1.5, 0.5, 0.5]}, "post": {"kind": "box", "half": [0.25, 1, 0.25]}},
           "bodies": {"near": {"kind": "static", "shapes": [{"shape": "near"}], "pose": {"pos": [1, -0.5, 0.5]}},
                      "step": {"kind": "static", "shapes": [{"shape": "step"}], "pose": {"pos": [0.5, -0.25, 1.5]}},
                      "ledge": {"kind": "static", "shapes": [{"shape": "ledge"}], "pose": {"pos": [1, 0, 2.5]}},
                      "bridge": {"kind": "static", "shapes": [{"shape": "bridge"}], "pose": {"pos": [4, -0.125, 0.5]}},
                      "far": {"kind": "static", "shapes": [{"shape": "far"}], "pose": {"pos": [7, -0.5, 0.5]}},
                      "quay": {"kind": "static", "shapes": [{"shape": "quay"}], "pose": {"pos": [7.5, -0.5, 2]}},
                      "jut": {"kind": "static", "shapes": [{"shape": "jut"}], "pose": {"pos": [5.5, -0.5, 2.5]}},
                      "post": {"kind": "static", "shapes": [{"shape": "post"}], "pose": {"pos": [3, -3, 2]}}}},
 "graph": "<base64 of the twin's 1,780 bytes>",
 "starts": [[0.5, 0, 0.5]], "goals": [[7.5, 0, 0.5]], "kinds": ["walk"],
 "needs": [{"start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5], "through": ["bridge"]}]}
```

The five calls differ only in the graph, `kinds` and `through`:

| Call | Graph | `kinds` | `through` | Reply |
|---|---|---|---|---|
| bridged | the bridge world's | absent | `["bridge"]` | a pass |
| dropped | the twin's | absent | `["bridge"]` | `nav.skipped` |
| walked | the twin's | `["walk"]` | `["bridge"]` | a pass |
| unjoined | the twin's | `["drop"]` | `["post"]` | a pair the plain search doesn't join |
| unsure | the bridge world's | absent | `["post"]` | INCONCLUSIVE |

### A pass

```json
{"ok": true, "verdict": "PASS", "result": {"pairs": [{"start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5], "reachable": true}]}, "failures": []}
```

`verdict` is `PASS`, `failures` is empty, `inconclusive` is absent or empty, and `result.pairs` holds exactly one
pair, naming the start and the goal by their points, `reachable: true`.

### `nav.skipped`

```json
{"ok": true, "verdict": "FAIL", "result": {"pairs": [{"start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5], "reachable": true}]},
 "failures": [{"code": "nav.skipped", "start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5],
               "route": {"nodes": [0, 8, 10, 11, 12, 13, 14, 15, 9, 7], "links": [1, 17, 21, 23, 24, 26, 28, 29, 18]},
               "what": "a route joins the pair with every node inside bridge blocked"}]}
```

`verdict` is `FAIL` and `failures` holds **exactly one failure**, whose

- **`code`** is `nav.skipped`;
- **`start` and `goal`** (yours) name the pair, each the point the call gave;
- **`route`** (yours) is `{"nodes": [node], "links": [link]}`, the route the search found with the bridge's nodes
  blocked.

What holds it to be a route (`judges.ts`, `routeWrong`): `nodes` starts at the start's node and ends at the goal's;
`links` holds one link a step, `links[k]` going from `nodes[k]` to `nodes[k + 1]` in its own direction; each link's
kind is one of the call's `kinds` (here the default three); and no node is one on the bridge. **Naming the link**:
`links` holds the drop link's index, 23 of the twin's 31. No particular route is held. The pair is still
`reachable: true`, and `inconclusive` is absent or empty.

### A pair the plain search doesn't join

```json
{"ok": true, "verdict": "FAIL", "result": {"pairs": [{"start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5], "reachable": false}]},
 "failures": [{"start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5], "nearest": 0, "what": "no route joins the pair over drop links"}]}
```

`verdict` is `FAIL` and `failures` holds exactly one failure, which names the pair by `start` and `goal` and whose
`code`, if it has one, isn't `nav.skipped`. Its code, its `nearest` and its wording are free: they are the failure
`nav.reach` has today, #183's to spell. The pair is `reachable: false`, and `inconclusive` is absent or empty: the
need isn't judged.

### INCONCLUSIVE

```json
{"ok": true, "verdict": "INCONCLUSIVE", "result": {"pairs": [{"start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5], "reachable": true}]}, "failures": [],
 "inconclusive": [{"start": [0.5, 0, 0.5], "goal": [7.5, 0, 0.5], "through": ["post"], "what": "no node of the graph lies inside post"}]}
```

`verdict` is `INCONCLUSIVE`, never `PASS`; `failures` is empty; `inconclusive` holds exactly one object, which names
the need by its pair, `start` and `goal`, and by its `through`, as the call gave it; the pair is `reachable: true`.

## The fixture (`graph.ts`)

One world, #2009's `world()` with eight static bodies, each one box of the same ID, in m, y up. The bridge world and
its twin share it; they differ in the graph alone.

| Body | x | y | z | Nodes on its top |
|---|---|---|---|---|
| `near` | 0 to 2 | −1 to 0 | 0 to 1 | 0, 1 |
| `step` | 0 to 1 | −1 to 0.5 | 1 to 2 | 8 |
| `ledge` | 0 to 2 | −1 to 1 | 2 to 3 | 10, 11 |
| **`bridge`** | 2 to 6 | −0.25 to 0 | −0.125 to 1.125 | 2, 3, 4, 5 (the deck) |
| `far` | 6 to 8 | −1 to 0 | 0 to 1 | 6, 7 |
| `quay` | 7 to 8 | −1 to 0 | 1 to 3 | 9, 15 |
| `jut` | 4 to 7 | −1 to 0 | 2 to 3 | 12, 13, 14 |
| **`post`** | 2.75 to 3.25 | −4 to −2 | 1.75 to 2.25 | none |

In plan, x to the right and z down, each node a square of 1 m with its index:

```
      x 0    1    2    3    4    5    6    7    8
  z 0   +----+----+====+====+====+====+----+----+
        | 0S | 1  [ 2    3    4    5  ] 6  | 7G |   floor 0: near, the bridge's deck, far
  z 1   +----+----+====+====+====+====+----+----+
        | 8  |           the gap           | 9  |   8 on the step, floor 0.5; 9 on the quay, floor 0
  z 2   +----+----+    p    +----+----+----+----+
        | 10 | 11 | ~drop~> | 12 | 13 | 14 | 15 |   10, 11 on the ledge, floor 1; 12 to 15, floor 0
  z 3   +----+----+         +----+----+----+----+
```

`S` is the start `[0.5, 0, 0.5]`, on node 0; `G` the goal `[7.5, 0, 0.5]`, on node 7, across the gap; `p` the post,
which stands in the gap with its top 2 m under the floors. The near side is `near`, `step` and `ledge`; the far side
`far`, `quay` and `jut`; the bridge alone spans the gap.

**The graph**, written by `graphBytes` in `nav.graph@2`: the mesh form (form 1; a grid cell carries no place in the
world to hold against a box), capsule radius 0.25 and height 1.5, climb 0.5, slope 45, cell 0.125, no tag. Sixteen
nodes, each a polygon of four vertices at its floor's height, tags 0. Thirty walk links, one each way between 0–1,
1–2, 2–3, 3–4, 4–5, 5–6, 6–7 (the row over the bridge); 0–8, 8–10, 10–11 (up the step to the ledge, 0.5 a step, the
climb); 7–9, 9–15, 15–14, 14–13, 13–12 (round the quay onto the jut). A link's cost is the distance between its two
nodes' centres and its rise the difference of their floors. Every coordinate, floor and rise is a binary fraction,
which f32 holds exactly. 1,756 bytes.

**The twin's graph** is that graph with one more link, link 23 of its 31: **the drop link** from node 11, on the
ledge, to node 12, on the jut, rise −1, one way. 1,780 bytes.

**`source`** is the SHA-256 of the text `tests/acceptance/3263-redraft-ac4: the bridge world`: this suite's own 32
bytes, since the base defines no hash of a world's static shapes (Readings).

Each test first holds the fixture to what the criterion says of it (`fixtureFacts`), by this suite's own writer and
its own breadth-first search over the links, each in its own direction:

- the writer gives #415's registered fixture level byte for byte: its SHA-256 is the one `layouts/judged.json` lists
  as valid for `nav.graph@2`;
- each node stands on exactly one body; the nodes on the bridge are 2, 3, 4 and 5, and those beside it 1 and 6; the
  start and the goal each lie on one node, within the capsule's radius across and the climb up;
- every link of the bridge world is a walk link between two nodes that share an edge, within the climb, with its
  link back; the twin differs by one link, a drop link down by more than the climb, one way, from the start's side
  to a node on the goal's side that is neither on the bridge nor beside it;
- the pair is joined in both graphs, and in the twin over walk links alone; over drop links alone the search never
  leaves the start;
- by each of eight readings of "inside" (Readings), the nodes inside the bridge are one on it at least and none but
  those on it and beside it, and no node is inside the post;
- with any such set of nodes blocked (each of the 60 sets), the bridge world's pair is not joined, the twin's is,
  and the twin's over walk links alone is not: so the twin's route goes by the drop link alone.

## Criterion to tests

| ID | Criterion (short) | Test, and the wrong program it fails on |
|---|---|---|
| AC4 `#3263.a50d3e46` | on a world with a goal across a gap and one bridge, `through: [bridge]` passes; its twin with a drop link that lands past the bridge fails `nav.skipped`, naming the link; the same twin with `kinds: [walk]` passes | `ac04-bridge.test.ts`, first test: the world passes its document check; bridged is a pass; dropped is one `nav.skipped` naming the pair and a route off the bridge whose links hold link 23; walked is a pass. Fails on the base (no call `reach`), a check that reads no needs, one that blocks no node, one that counts no node standing on an item inside it, one that follows every kind whatever `kinds` says, one that names no route, another link, a route over the bridge or against a link's direction |
| AC4 `#3263.a50d3e46`, the Scope's fourth and fifth lines | a pair the plain search doesn't join stays one failure and its needs aren't judged; a graph with no node inside a `through` item makes the need INCONCLUSIVE, naming it, never PASS | `ac04-bridge.test.ts`, second test: unjoined is one failure naming the pair, not `nav.skipped`, nothing inconclusive; unsure is INCONCLUSIVE, naming the pair and `post`. Fails on the base, a check that judges the need of a pair it doesn't join, one that passes or fails a need with no node to block, one that names no need |

What proves each pass can fail: bridged and dropped are one call on two graphs that differ by one link, and dropped
and walked one graph under two `kinds`. Unjoined asks `through: [post]` so that a check that judged its need would
show it, as INCONCLUSIVE.

## Readings where the issue and design leave a choice

- **How a test drives `nav.reach`.** As a call of `deep-physics`, where the physics module's nearest check has its
  own, with no hub or extension between: the design says the physics module registers `nav.reach`.
- **A world fixture** is a world document and a graph the test gives as bytes: no navigate job exists (#183). So
  the graph is drawn by hand as a job could bake it: nodes on the tops of static shapes, walk links across shared
  edges within the climb, one drop link down by more than the climb. Its nodes aren't eroded by the capsule's radius.
- **`source` isn't held to the world.** The design's `nav.reach` refuses a graph whose `source` isn't the hash of
  the world's static shapes. The base defines no such hash, so no test can give one, and the refusal is #183's, with
  the job that writes it. Under this issue `reach` must take this suite's graphs, whatever their `source`.
- **"A goal across a gap and one bridge."** The start's side and the goal's side are joined by walk links over the
  bridge's deck alone; the goal is a point on the far side.
- **"Inside `through`": a node that stands on an item lies inside it.** The design blocks a node as an overlay does,
  by its index, and tags a node `inside` "whose floor point lies in one of its boxes"; #272 counts a floor's nodes
  inside a box that starts at the floor, so a box's faces count. An item's nodes are the ones on its top, where a
  body walks: `through: [bridge]` blocks the deck. A check that counts only points strictly within the box finds no
  node inside the bridge and can't pass the criterion. `bridge` is the world's body of that ID and its one shape, so
  either reading of "item ID" finds the same box.
- **What the fixture leaves open**, each reading giving the same replies: whether a node's floor point is its
  polygon's centre or its vertices, all or any; whether its footprint must lie within the box or only overlap it;
  whether the box is taken as it is, grown by the capsule's radius across and the climb up, or in plan at any
  height. So nodes 2 and 5, whose edges lie on the bridge's end faces, and nodes 1 and 6, which touch those faces
  from outside, may each be blocked or not. Not played, so open too: a node under an item; a `through` entry given as
  a box; an item with several shapes, a shape that isn't a box, or a pose that turns it; a grid-form graph; an ID
  that names nothing in the world.
- **"A drop link that lands past the bridge."** One way, down by more than the climb, from a node on the start's
  side to a node on the goal's side, off the bridge and not beside it: past the gap the bridge spans, not past the
  bridge's far end along x.
- **"Naming the pair and the route's nodes and links", "naming the link".** The failure's own fields, as the base's
  `audit` failures hold what they name: the pair as the two points the call gave, the route as node and link
  indexes, and the link by its index among the route's links. A link's two nodes and its kind follow from its index
  and the graph, so no other name is read. The message's wording is free.
- **`kinds: [walk]`** passes with the drop link still in the graph: the same bytes as the call that fails.
- **A pair the plain search doesn't join** is made by `kinds: [drop]`, over which nothing leaves the start, on the
  same twin. "The pair `nav.reach` names today" is held as the pair's two points on one failure.
- **INCONCLUSIVE, "naming it".** The need is named by its pair and its `through`. The base's physics checks have no
  INCONCLUSIVE, so the word in `verdict` and the list `inconclusive` are this job's. The need here has one entry, so
  whether `through` lists the whole need's or only the entries with no node, and what a need reads when only some
  of its entries hold a node, stay open.

## Not asserted (scope with no criterion here)

- The navigate job and what it bakes; the refusal of a stale graph; stored paths and their sweeps; the node and link
  overlays; a walker; `return`; `level`; tags; jump and wall links; a start or goal given as an item ID or placed
  off the graph; a missing graph as BLOCKED: #183's, #271's and #272's.
- The unjoined pair's code, its `nearest` node and its wording; that a link is never followed against its direction,
  beyond the route a failure names.
- Several pairs or needs in one call; a need whose pair isn't in `starts` and `goals`; what a call reads when one
  need fails beside one that is INCONCLUSIVE; a `through` of several entries.
- "Needs come from the brief or the definition": criterion 5's, held for `grid.reach` in `tests/acceptance/3263/`.
- That `deep_kinds`, a registry or a codes list names `needs` or `nav.skipped`; the design's Fields lines; the
  evidence the Proof line asks for ("the bridge and its drop link"), which a test can't reach.
- A budget: criterion 6's is `grid.reach`'s.

## What the implementer adds outside the folder

- The call `reach` in `deep-physics`, as The surface spells it, built by `cargo build --locked --bin deep-physics`.
- Nothing else: no manifest, registry, budget or lane list. `lane.json` lands with the folder, and
  `tests/acceptance/3263/` stays as it is.

## Files

`README.md`, `BASE-FAILURE.txt`, `tsconfig.json` (the first suite's), `lane.json`, `graph.ts` (the layout's writer,
the world's boxes, the two graphs, this suite's own search and `fixtureFacts`; it imports `node:crypto` alone),
`judges.ts` (each reply's judge and `routeWrong`; it imports types of `graph.ts` alone, so plain node runs both),
`helpers.ts` (the world, the call, the registered fixtures' hashes) and `ac04-bridge.test.ts`. Imports: Node
built-ins, vitest, and `../2009/helpers.ts` (`world`, `box`, `check`, `issuesOf`, `admittedFailures`, `none`, the
build of `deep-physics` and its runner), which #2010's helpers import for the same things. No file holds a comment.
