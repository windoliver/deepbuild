# Acceptance tests for #6006: shadows as play, `light.shade@1`

Written first, blind, from issue #6006 (its Scope, Fields, seven acceptance criteria and Proof line), the design sections
it links (Logic: between-step services; Light and the light policy; Light: casters; Light policy: cascades; Cut, or
deferred) and its closed dependencies #213, #446, #458 and #3979, at base commit `ee0024e7c9` ("Merge pull request
#6183 …"), by a job that never saw an implementation; none existed, and no other branch, worktree or pull request was
read. There is no oracle page. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live (`gh issue view 6006 --repo windoliver/deepbuild`), and `node scripts/design-section.mjs --issue 6006`.
- `docs/canvas-primitives.md`: Units and axes (+Y up, R = Rz·Ry·Rx); Logic `logic@1` (writes, a driver var reading a
  logic f64 array).
- At the base, for surfaces and conventions only: AGENTS.md; `crates/deep-logic/src/services.rs` (the services region:
  one request and one result layout a service, `max_per_step`, `fuel_per_request`, a count past the cap traps
  `services`); `crates/deep-play/src/cast.rs` and `crates/deep-show/src/physics.rs` (how physics.cast@1 is bound and
  planted); `crates/deep-gpu-layer/src/calls.rs` (the calls `deep-gpu run` takes); `crates/deep-canvas-scene3d`
  (`spec.rs`'s solid size, the kinds); the suites `213/` (README, helpers, programs, fixtures: the `logic` call, the
  services region, `regions`, `seeks`, `traps`, handles, the scenario's `planted`), `3979/` (a service's answers on
  three hosts), `446/` (lights, `casters` as collections, `collections`, `light_policy`, `deep-gpu run`), `458/relations/`
  (targets read as numbers), `537/` (a JSON glTF), `172/` (the web player, `probe()`), `190/`, `1805/`, `2012/` (Linux
  x86_64 in the lane's pinned linux/amd64 image), `2009/helpers.ts`; `scripts/proof-change.mjs` (`criterionId`).

Every expected value comes from the issue's text; every f64 reference (a box's or card's corners projected along a
light's rays onto the floor, their convex outline, point in polygon, distance to an edge, the walking body's x) is
reviewed code in `helpers.ts`.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run --root tests/acceptance/6006 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/6006/tsconfig.json
rm -rf tests/acceptance/6006/node_modules/.vite
```

Every file but `ac6` builds `deep-show` (`cargo build --locked -p deep-show --bin deep-show`, #213's helper) and #544's
assembler (read only) once; `ac6` builds `deep-gpu` (#446's helper) and draws on Metal. `ac5` also builds `deep-show` for
linux/amd64 in the lane's pinned image (`scripts/lane-x86.json`, never pulled; caches under
`target/acceptance-6006-linux/`) and plays a web export in headless Chrome (#172's helpers: `CHROME_BIN` or the usual
path, WebGPU on). `lane.json` runs the folder alone.

Gates: `ac5` is `BLOCKED:` off macOS arm64, without Docker or the lane's linux/amd64 image, or without Chrome or its
WebGPU; `ac6` is `INCONCLUSIVE:` off macOS or when `deep-gpu` answers `unsupported_platform` or `gpu_unavailable`. None
is a pass. No reading here depends on time or load.

## Assumed surfaces

The issue names the service, its two requests, their fields and results, the refusal codes, the trap kind, the check
`shade.agree` and the planted wrong programs, but no byte layout, call, reply field or switch. Each below is this job's
choice, the most natural extension of the base's own surfaces (#213's services region and `logic` call, #446's lights
and collections, #172's web player, #458's numeric reads); the implementer provides exactly these, or a dispute goes to a
blind redraft.

1. **The service entry.** `light.shade@1` in `logic.service@1`, bound for a document's logic items by `deep-show run`'s
   `logic` call, by `deep-show`'s web export's player and by `deep-gpu`, as physics.cast@1 is. A logic item asks it with
   `services: {"light.shade@1": {"max_per_step": m}}` and `services_at`; the service takes `max_per_step` up to at least
   100 and caps footprints at 8 a step.
2. **The request layout**, 64 bytes, little-endian: `+0 kind u32` (0 `lit`, 1 `footprint`), `+4 light u32` (its item
   handle), `+8 caster u32` (a footprint's caster's item handle; 0 for `lit`), `+12` 4 zero bytes, `+16 point vec3`
   (`lit`'s point; a footprint's receiver point), `+40 normal vec3` (a footprint's receiver normal; zeros for `lit`).
   vec3 is three f64, in metres.
3. **The result layout**, 6,208 bytes: `+0 lit u32` (1 lit, 0 shadowed; 0 for a footprint), `+4 by u32` (the nearest
   blocking caster's item handle; 0xFFFFFFFF for none and for a footprint), `+8 refused u32` (0 none, 1 crosses_light,
   2 area_light, 3 not_a_caster, 4 too_large), `+12 names u32` (crosses_light: the caster's handle; area_light: the
   light's handle; not_a_caster: the collection handle of the light's caster set; too_large: the caster's triangle
   count; else 0), `+16 area f64` (m², net of holes), `+24 vertices u16` (all outlines' vertices together, ≤ 256),
   `+26 outlines u16` (≤ 16), `+28` 4 zero bytes, `+32` 16 × u16 each outline's vertex count in order, `+64` 256 × vec3
   the vertices, outline after outline, each in order around it.
4. **The services region** is #213's: at `services_at` a u32 request count and 4 zero bytes, `max_per_step` requests,
   then 8-aligned a u32 result count and 4 zero bytes and `max_per_step` results.
5. **Handles.** The `logic` reply's `handles` gains `items: {<item ID>: u32}` (every item, lights and casters among
   them) and `collections: {<collection ID>: u32}`, on every run; they depend on the document's IDs alone, so a probe run
   of the same document with an idle program reads the handles a program is then assembled with.
6. **The `logic` call** is #213's (`regions: true`, `seeks`, `traps`, `steps[k].arrays`); a trap on a footprint count
   past 8 is `{kind: "services", service: "light.shade@1", count}`.
7. **Fixture document forms.** Lights as #446 has them (`light.sun@1` aimed by `at.rot`, `light.point@1` at `at.pos`,
   `light.area@1 {shape, size}`, `shadow: true`, `casters: <collection ID>`); `collections: {ID: {members}}` and
   `light_policy` on the document. **A card is a `mark.box@1` of size `[1, 0, 1]`**, a box of zero height whose drawn
   triangles lie in its plane. **The 1,025-triangle caster** is a `mesh.asset@1 {sha256, node: {scene: 0}}` of a JSON
   glTF fan of 1,025 triangles, listed in the document's `assets` and the evidence store. **A logic item moves the cube**
   by a driver `{target: "items/cube/at/pos/0", expr: "x", vars: {x: "mover.x"}}` over its f64 write.
8. **The web player** (#172): `deep-show run`'s `{call: "export", doc, out, video: {codec: "web"}}` of a document whose
   logic item asks light.shade@1; its `probe().values["asker.sums"]` is the logic array as the app's arrays hold it.
9. **Linux x86_64**: `deep-show` built and run (`deep-show run`, the scenario on stdin, the evidence store mounted at
   `/evidence`) in the lane's pinned image as linux/amd64, with no network for the run.
10. **`shade.agree`** is `deep-gpu run`'s call `{"call": "shade_agree", "doc": <path>, "look", "size": [w, h], "light":
    <light ID>, "receiver": {"item": <receiver item ID>, "point": vec3, "normal": vec3}, "within": [min vec3, max vec3],
    "points": 400, "seed": n, "margin": 0.1}`. It draws seeded points on the receiver plane inside `within`, keeps those
    the receiver item shows at (the object-ID target) and at least `margin` from every edge of every footprint of the
    light's casters, asks `lit` at each, reads each point's pixel in the pre-tone frame of the document lit by that light
    alone and in the same frame with every caster of the light's sets hidden, and answers `{"check": "shade.agree",
    "result": "PASS" | "FAIL", "reason"?: text, "points": [{"point": vec3, "pixel": [x, y], "lit": bool, "by": ID | null,
    "value": number, "hidden": number}], "first"?: {"point", "lit", "value", "hidden"}}`, `first` naming the first point
    that breaks the rule. `unsupported_platform` or `gpu_unavailable` where it can't draw.
11. **Planted switches**: the scenario's `planted` on `deep-show run` and `--planted` on `deep-gpu run`, below.

## Planted twins

Each is one criterion's wrong program, reachable only through its switch, changing nothing else; the judge that passes
the real service must fail on it. `twins.json` maps each criterion ID to its names.

| Switch | Criterion | The wrong program |
|---|---|---|
| scenario `planted: "shade_projects_straight_down"` | 1 | footprints project the caster's triangles straight down (along −Y) whatever the light |
| scenario `planted: "shade_point_as_sun"` | 2 | a point light's rays are parallel, along the direction from the light to the receiver point, as a sun's |
| scenario `planted: "shade_tests_own_floor_square"` | 3 | `lit` is false only where the point lies over a caster's own floor square (its triangles projected straight down) |
| scenario `planted: "shade_answers_from_next_pose"` | 4 | step k's requests are answered with every caster at the pose step k + 1's frame draws |
| scenario `planted: "shade_outline_hash_order"` | 5 | an outline's vertices are ordered by iterating a hash map instead of around the outline |
| `deep-gpu run --planted shade_outline_shifted` | 6 | the service's outlines and `lit` answers are shifted 0.3 m along +x |

Criterion 7 names no wrong program.

## Criteria to tests

IDs are `#6006.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed,
the leading `- [ ] ` dropped (`criterionId`). Each test's title starts `AC<n> #6006.<id>`.

| ID | File (tests) | What it asserts |
|---|---|---|
| AC1 `#6006.a0c4a92c` | `ac1-sun-footprints.test.ts` (2) | The cube (0, 1, 0)–(1, 2, 1) under `sun45` (rays (1, −1, 0)) and `sun60` (60° elevation in the same plane), receiver y = 0: each footprint's vertices lie on the floor and on the rectangle's edges, its extent x 1…3 / 0.577…2.155 and z 0…1 and its area 2 / 1.577 m², all within 1e-9. `shade_projects_straight_down`: fails, a failure naming `light sun45` and `area 1.000…` |
| AC2 `#6006.ac68bb5c` | `ac2-point-card.test.ts` (2) | The 1 m card at y = 2 under `lamp` at (0, 4, 0): the square x −1…1, z −1…1, area 4 within 1e-9. `shade_point_as_sun`: fails naming `light lamp` and area 1.000 |
| AC3 `#6006.f8397e0b` | `ac3-walk-on-shadow.test.ts` (2) | `lit` under sun45: (2, 0, 0.5) false by the cube's handle, (3.2, 0, 0.5) and (0.5, 0, 0.5) true by none. The walker at x = 1.5 + k ÷ 60 asks `lit` at its feet every step: the answers to steps 0…89 are shadowed by the cube, step 91's is lit, it stands through step 90 and has fallen by step 92, from the answer to step 91 (or step 90's, x = 3.000 on the edge). `shade_tests_own_floor_square`: fails naming the answer to step 0 |
| AC4 `#6006.1b91e6ab` | `ac4-step-pose.test.ts` (3) | `mover` writes x = 0.5 m, 1.0 m from step 300, driving the cube's x, and asks the cube's footprint every step: step 0 reads no answer; step k reads one, the answer to step k − 1, its outline x 1…3 before step 300 and 1.5…3.5 from it, within 1e-9 (so step 300 reads x 1…3 and step 301 x 1.5…3.5); a seek to 400 reads play's services region byte for byte. 8 footprints at step 10 are answered; 9 at step 20 trap `{step: 20, kind: services, service: light.shade@1, count: 9}`. `shade_answers_from_next_pose`: fails naming the answer to step 299's request |
| AC5 `#6006.def6b027` | `ac5-hosts.test.ts` (3) | The village (40 seeded houses, a sun and a lamp): 1,000 seeded `lit` (600 sun, 400 lamp) and 64 footprints (40 sun, 24 lamp) over 18 steps; `hasher` writes each answer's FNV-1a-64 over its 8-byte words into `sums`, checked against the answer bytes in macOS's regions. Linux x86_64's `sums` and headless Chrome's web player's equal macOS arm64's, naming any request that differs. `shade_outline_hash_order`: fails naming a footprint request |
| AC6 `#6006.8a1ac9b8` | `ac6-shade-agree.test.ts` (2) | `shade_agree` on the cube (sun45), card (lamp) and village (sun): PASS, 400 points each on the floor in the box, at least 0.1 m from every edge of each caster's reference footprint, `lit` matching the reference, a shadowed point's value ≤ 2% of its hidden value and a lit one's within 2% of it, both kinds present. `--planted shade_outline_shifted` on the cube: FAIL with `first` naming a point and both values, which break the rule |
| AC7 `#6006.e570de39` | `ac7-refusals.test.ts` (1) | One step asks six requests: a footprint and a `lit` under the area light `panel` are `area_light` naming `panel`'s handle; a footprint of `floor` under sun45 (casters `blocks`) is `not_a_caster` naming `blocks`' handle; a footprint of the 1,025-triangle `fan` under `sun_big` (casters `big`) is `too_large` naming 1025; the step's good footprint and `lit` are byte for byte their answers asked alone two steps later |

Test count: 2 + 2 + 2 + 3 + 3 + 2 + 1 = 15.

## Readings where the issue leaves a choice

- **The floor y = 0** is the receiver `{point: [0, 0, 0], normal: [0, 1, 0]}`; the cube's floor isn't in its sun's caster
  set, so nothing but the cube can shade the floor's points.
- **"Within 1e-9 m"** holds the extent, every vertex and the area (in m²). An outline may hold collinear vertices; each
  must lie on the rectangle's edge.
- **The walking body** (AC3): x at step k is 1.5 + k ÷ 60 m; x = 3.000 m at step 90 lies exactly on the shadow's edge,
  which the issue skips, so the fall comes from the answer to step 91 or step 90; it never comes from an answer to a step
  up to 89. The body is the logic item itself: it stands while its feet's last answer is shadowed.
- **"Arrives at step 301"**: step 301's services region, as #213's `regions` shows it before the step runs, holds the
  moved outline, and step 300's holds the unmoved one. The planted twin's first wrong answer is step 299's (it reads step
  300's pose).
- **"Past 8 footprints"** is 9 in one step of an item whose `max_per_step` is 16; 8 in a step is answered.
- **"The same answer bytes"** is each answer's 6,208 bytes, compared by a 64-bit FNV-1a over its words that the program
  computes in its sandbox (so the web player's `probe()` carries 1,064 sums, not 6.6 MB); on macOS every sum is checked
  against the bytes in the services region.
- **"With the caster hidden"** is every caster of the light's sets hidden. **"An outline's edge"** is an edge of any one
  caster's footprint.
- **"Naming the point and both values"** is `first` with its point, value and hidden value.

## Not tested, because no criterion reaches it

`crosses_light`, spots and their cone and range, outlines with holes, `fuel_per_request`, the registry listing and its
kit, the in-step services, the `services` trap of a `lit` count, and the reference Mac's timing. They are follow-ups for the
implementer's own tests.

## The run at the base

`BASE-FAILURE.txt`: 15 of 15 fail because the surface is absent. 13 meet the refusal "light.shade@1: no service in
logic.service@1 answers it in this build", the document's only issue; `ac6`'s two meet `bad_input` for the unknown call
and switch. No assertion on an answer, no planted run, no linux/amd64 build and no web player was reached.
