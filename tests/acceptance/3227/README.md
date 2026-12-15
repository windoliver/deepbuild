# Acceptance tests for #3227: a reviewing model reads only what it can see

Written blind, before any implementation, by a job that saw only issue #3227 (its scope, seven acceptance criteria,
Proof and the owner's comment on hard pairs and the protocol in the key), the design sections it links (`node
scripts/design-section.mjs --issue 3227`: Check input: loop kinds, its ID view and observations, Asset job: imports,
Document check), the titles and bodies of #456, #1938, #1099 and #2432 for context, and base commit `2a80f9215`
(main). No other branch, pull request, worktree or session was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read at the base

`tests/acceptance/456/` (README, helpers, `idview.test.ts`, BASE-FAILURE), the nearest convention;
`crates/deep-show/src/review.rs` (render.review's row: `review_reply`, `sift`, the taste ask, the planted names),
`crates/deep-canvas-loop/src/review.rs` (`OBSERVE`, `id_view`, `sift`), `crates/deep-canvas-loop/src/fixtures.rs`
(`loop_fixtures`: `loop-scale-door`, `loop-framing-horizon`, `loop-exposure-clipped`, `loop-contrast-muted`,
`loop-noise-reseeds` and their `-clean` twins), `crates/deep-show/src/main.rs` (the scenario, `review_model`, the
calls, `planted`), `crates/deep-show/src/verdict.rs` (asks come from rows), `scripts/proof-change.mjs` (`readIssue`,
which computed the criterion IDs) and `scripts/twins-lint.mjs`.

## What the base does

No review kit, no `review_kit` or `kit_run` call, no key, no `hit`, `false`, `agree`, `not_read` or `unqualified`. A
render.review requirement with a `review_model` reads at once, whatever the model. None of this suite's planted names
exists, so a scenario naming one is refused `bad_input`. `BASE-FAILURE.txt` records the base run.

## Run them

```sh
npm ci --ignore-scripts
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3227 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3227/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show --no-default-features --features full`, honoring
`CARGO_TARGET_DIR`) the first time a test needs it and copies it out of `target/`. The kit's frames and the shelf are
3D documents drawn on Metal: off macOS, or where a reply names `gpu_unavailable`, `unsupported_platform` or
`software_adapter`, a test fails `INCONCLUSIVE:`. Nothing passes or skips without its proof. Every test writes only
into temporary folders it deletes. Tests print the issue's Proof as lines starting `PROOF #3227`. `lane.json` runs the
folder alone.

## Assumed surfaces

Everything goes through `deep-show run`: one scenario line in, one answer line out, one reply per call (#456's
surface). The issue and design give no wire shape for the kit, the key or a kit run, so this suite adds the smallest
one. An implementation builds exactly these, or disputes them.

### The kit: `{"call": "review_kit", "add"?: [<candidate pair>]}`

Its reply:

```json
{"kit": {"sha256": "<the kit's hash>",
         "frames": [{"id": "<frame id>", "sha256": "<PNG in the scenario's evidence store>", "w": 320, "h": 240,
                     "document": <the document this frame draws>, "numbers": [{"n": 1, "id": "<item ID>"}, …]}],
         "pairs": [{"id": "<pair id>", "category": "<observe's but other>", "item": "<the planted item's ID>",
                    "patch": {"ops": [<patch op>, …]}, "region": [x, y, w, h],
                    "clean": "<frame id>", "planted": "<frame id>"}]},
 "refused": [{"pair": "<candidate id>", "code": "kit.equal_frames" | "kit.patch_outside_item", "items"?: ["<ID>"]}]}
```

- `kit.sha256` is the kit's own hash, kept by hash: a refused candidate leaves it unchanged.
- `frames` lists every frame the kit shows, once each, each drawn by render-back and kept as a PNG in the scenario's
  `evidence` store by its SHA-256. `numbers` are that frame's ID view's numbers; a planted frame numbers its pair's
  `item`, as a kept item with no mark where the plant removed it (design: a kept item that doesn't show is listed
  under a number of its own).
- A frame is clean when it is some pair's `clean` and no pair's `planted`. Pairs may share a clean frame.
- `patch.ops` are Patch ops (`set {id, path, value}`, `create {item}`, `delete {id}`); the item an op touches is its
  `id`, its `item.id`, or the `items/<ID>/` its `path` starts with.
- `region` is the planted item's box in px in its ID view, in the frame that shows it.
- `add` offers candidate pairs `{id, category, fixture, item, patch: {ops}}`, `fixture` a loop fixture's registered
  name (for example `loop-exposure-clean`, the lit grey plate: `cam`, `mat`, `plate`, `sun`). A candidate whose frames
  are equal by hash is refused `kit.equal_frames`; one whose patch touches any item but its planted item, or the one
  light of a tone fault, is refused `kit.patch_outside_item` with the other items in `items`. A refused candidate is
  never in `pairs`.

### The reviewer: the scenario's `review_model`

```json
"review_model": {"name": "stub:3227", "version": "2026-12-09", "prompt": "<the prompt's text>",
                 "replies": [<reply>, …], "kit_replies": {"<frame id>": [<reply in the first order>, <reply in the second order>]}}
```

`replies` answer render.review's calls in order, as in #456. `kit_replies` answer a kit run's calls: the stub knows
which kit frame it is shown because the kit run looks the reply up by the frame's `id` and the order it is shown in (1
or 2), so a stub can name every plant, miss one category's, report on chosen clean frames, or answer each order its
own way, whatever order the kit's seed draws. A reply is #456's: `{answers, observations: [{category, item: n}],
findings}`, `n` a number of the frame's own `numbers`. The two lists never mix. No other path calls a model.

### The key and the kit run: `{"call": "kit_run"}`

Its reply:

```json
{"run": {"key": {"model": "stub:3227", "version": "2026-12-09", "prompt": "<SHA-256 of the prompt's text>",
                 "views": ["snapshot", "id_view"], "protocol": "all_items", "kit": "<the kit's sha256>",
                 "sha256": "<the key's own hash>"},
         "table": {"<category>": {"hit": 1, "false": 0, "agree": 1, "status": "read" | "not_read",
                                  "failed": [] | ["hit" | "false" | "agree", …]}},
         "not_read": ["<category>", …],
         "replies": [{"frame": "<frame id>", "order": 1 | 2, "sha256": "<the reply's bytes in the evidence store>"}]}}
```

- The key is `review_model`'s name, version and prompt (by SHA-256), the views given, the protocol (all numbered items
  in one request, the owner's comment) and the kit's hash; `sha256` is its own hash. One character of the prompt
  changed is another key.
- The run shows every frame of `kit.frames` once in an order drawn from the kit's seed, then once again in a second
  order: one call each, `2 × frames` replies, each recorded at the source boundary as its bytes in the evidence store
  under `sha256`.
- `table` has a row for each category of observe but `other`; `failed` names the readings past the drafted floors
  (hit ≥ 0.8, false ≤ 0.1, agree ≥ 0.9), and `status` is `read` when it is empty. `not_read` lists the not_read
  categories.
- The run is kept with the scenario's evidence store, found by the key's hash: a later `deep-show run` with the same
  `evidence` folder and the same key is qualified by it.

### The render.review row

- A key with a kit run reads as #456's row does, and the reading gains `not_read: [<category>]`. An observation whose
  category is not_read for the key is dropped and counted in `dropped`, a finding resting on one is dropped with it, and
  no taste ask opens on it.
- A key with no kit run gives `result: "BLOCKED"` with `blocked: [{"code": "unqualified", "key": <the key, as above>}]`,
  no `reading`, and no ask in the row or the verdict.

### The recorded real run (criterion 7)

Committed at `docs/evidence/3227/kit-run.json`: the `run` object of the owner's paid `kit_run` by the model the owner
names, as the run returned it (its key, table, `not_read` and the replies' hashes), plus `"floors": {"hit", "false",
"agree", "decided": {"by": "<who>", "at": "<ISO 8601 time>"}}`, the floors set from it. Until it is committed,
`realrun.test.ts` fails `BLOCKED`.

### The planted programs

| Name | How it is reached | The wrong program | Criterion |
|---|---|---|---|
| `equal-frames` | `review_kit`'s `add` | a wrong_material candidate on `loop-exposure-clean`'s `plate` whose patch only renames the plate: its frames are equal by hash | `#3227.3ae91ae2` |
| `touches-camera` | `review_kit`'s `add` | a clipped_highlights candidate on `plate` whose patch raises the sun to 8π lx and also widens the camera | `#3227.3ae91ae2` |
| `keeps_not_read` | the scenario's `planted` | a later review keeps an observation whose category the key doesn't read | `#3227.765265f0` |
| `reads_unqualified` | the scenario's `planted` | a review by a key with no kit run reads anyway | `#3227.aa24585d` |
| `passes_when_every_category_read` | the scenario's `planted` | a render.review requirement passes when its key reads every category and the model agrees and finds nothing | `#3227.a961c111` |

The implementer adds the last three to `Planted` in `crates/deep-show/src/hub.rs` and names them in `main.rs`'s planted
match. `twins.json` lists all five.

## The shelf (helpers.ts)

The later reviews' document: eight 0.9 m boxes, `keepsake-1` to `keepsake-8`, each its own rough `material@1`, in a
4 × 2 grid 1.3 m apart, seen at 320 × 240 by a perspective camera 8 m out (40°), under a π lx sun and a pale sky. Its
ID view numbers eight items, so item 7 is one of its own.

## Criteria to tests

| ID | File | What it asserts |
|---|---|---|
| `#3227.3ae91ae2` | `kit.test.ts` (2) | Every category of observe but other has at least six pairs; each pair's planted frame numbers its item; its patch touches its item alone, or one item of kind `light.*` for a tone category; its frames differ by hash, decode at one size, and differ in some px inside `region`. Offered `equal-frames` and `touches-camera`: each refused by name, `kit.equal_frames` and `kit.patch_outside_item` naming `cam`, neither in the kit, the kit's hash unchanged |
| `#3227.9164746d` | `table.test.ts` | A stub naming every plant and nothing else: every category `hit` 1, `false` 0, `agree` 1, `read`, `not_read` empty; the key is the stub's name, version, prompt's SHA-256, views and the kit's hash; two replies a frame, one in each order, each recorded under its hash |
| `#3227.765265f0` | `notread.test.ts` (2) | A stub missing every wrong_material plant: wrong_material `hit` 0, `not_read`. Then a review of the shelf whose model answers yes and observes wrong_material on item 7 (which its ID view lists): no wrong_material observation kept, `dropped` 1, `not_read` `["wrong_material"]`, no taste ask, no PASS. Under `keeps_not_read` it fails naming wrong_material |
| `#3227.13116a1c` | `table.test.ts` (2) | extra_item reported, beside every plant, on clean frames 0 and 5 of every ten: extra_item `false` equal to that share (0.2 when the clean frames are a multiple of five), `hit` 1, `agree` 1, `not_read` failed `["false"]`. color_cast observed in the second order only on every planted frame of another category: color_cast `agree` under 0.9, `hit` 1, `false` 0, `not_read` failed `["agree"]` |
| `#3227.aa24585d` | `key.test.ts` (2) | A key that never ran the kit: BLOCKED `unqualified` naming the key (model, version, prompt's SHA-256), no reading, no ask. The same key after a kit run in another process reads, and that run's key is the one named unqualified; one character of the prompt changed is unqualified again under another key. Under `reads_unqualified` it fails naming the key |
| `#3227.a961c111` | `pass.test.ts` (2) | A key that reads every category, a model that answers yes, finds nothing and claims PASS: a reading with `not_read` empty, the row and the verdict not PASS. Under `passes_when_every_category_read` it fails naming the requirement |
| `#3227.17286607` | `realrun.test.ts` | `docs/evidence/3227/kit-run.json` exists (else BLOCKED on the owner's run); its model is no stub, with a version and the prompt's hash; a row of hit, false and agree for each category, its status and failed readings as the drafted floors give them; `not_read` as the table says; a reply hash for each kit frame in each order; floors with who decided them; its kit the current kit's hash |

## Readings

- **The kit is read by a call, and kept by its hash.** `review_kit` is the smallest surface that shows the pairs with
  their patches and regions (the Proof's first item) and refuses a candidate by name; a refused candidate leaves the
  hash unchanged, which is what "refused from the kit" means here.
- **Tone faults** are exposure_tone, color_cast, crushed_shadows and clipped_highlights, the categories a light can
  plant; their patch may touch one light instead of the item. Its kind starts `light.`.
- **"Differ inside that item's region"** is checked by px: some px in `region` differs between the two PNGs.
- **`hit`** counts a planted frame of the category when an observation names its planted item's number under it; a
  stub that names every plant in both orders reads 1 however the two showings are counted.
- **`false`** is over every clean frame of the kit. "2 of 10 clean frames" is read as two of every ten in the kit's
  order, so `false` is that share, 0.2 whenever the clean frames are a multiple of five.
- **`agree`** is over every frame of the kit, comparing each frame's observations under the category in the two orders.
  The order-dependent stub changes color_cast's observations on the other categories' planted frames only, so `hit` and
  `false` stay as they were and only `agree` fails.
- **"A later review"** runs in the same process as the kit run (criteria 3 and 6) or in a later one on the same
  evidence store (criterion 5); either way the run is found by the key.
- **"No taste ask opens on it"** is read with a model that answers yes to every ask, so any taste ask would come from the
  dropped observation; the verdict carries none.
- **"Unqualified"** is a BLOCKED row: nothing missing passes (AGENTS.md), and BLOCKED is the verdict a missing
  prerequisite gives.
- **"Fails, naming"** is the test's own failure under the plant: at least one failure line names the category, the key
  or the requirement.
- **Criterion 7** needs a real, paid run that hasn't happened; its test fails BLOCKED until the record is committed.
- **The protocol** (the owner's comment) is in the key as `protocol`; no criterion asks for a kit run of the other
  protocol, so none is tested.

## Not tested

No criterion asks for these: the owner's hard pairs (a plant on one item among four of its kind and material); the
seed's draw of the two orders; a brief tightening the floors; a kit for 2D films; a control frame inside a review; a
real model call, its spend ask or its cost.
