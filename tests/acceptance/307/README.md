# Acceptance tests for #307: loops on instancers, mesh sequences played per element at a phase and rate from a hash or a logic column

Written first, from issue #307 (its opening paragraph, Scope, Fields with their "It can never" line, three acceptance
criteria, Proof line and Oracle line), the design sections it links and those they lean on, and the base commit
`c2c032b1f` ("Merge pull request #3908"), by a job that never saw an implementation: none existed, and no other
worktree, branch or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). The Oracle page gives no upstream test for any criterion, so
there is no oracle lane.

Lean: one test per sentence a criterion makes, each test's name starting with its criterion's ID, and the one planted
program the issue names. Ten tests in six files.

## What was read

- The issue, and for the words it cites: its epic #219, #537 (what it depends on, merged), #206 and #485 (light
  responses, which it is apart from), #3260 (a baked loop that closes: `loop: wrap` on a sequence is that issue's) and
  #2772 (the instancer's path answers).
- `docs/technical-design.md`: Mesh sequence; Scenes, physics and the canvas core ("a still scene costs nothing"); How we
  know version 0 works; Numbers version 0 has to hold. `docs/canvas-primitives.md`: Instance `instance@1`, its cycles and
  its logic columns; Mesh sequence `mesh.sequence@1`; Array and table: column view; Logic `logic@1`; Logic: checkpoints
  and bake; Level of detail, levels by error and proxies; the cost model and its budget classes ("Every class draws
  nothing while still"). `docs/parallel-proof.md`: sections 5 to 7 and 12a (the reading rule for "in the local
  preflight").
- At the base, for surfaces and conventions only: `crates/deep-gpu-layer` (`main.rs`'s `Planted` and `--planted`, an
  unknown name `bad_input`; `view3d.rs` and `view3d/parse.rs`: `fps`, `from`, `frames`, `seeks`, `capture`, `targets`,
  `counts`, `timings`, `evaluate`, `assets`, and each frame's fields; `fed.rs`: the logic bake a call runs);
  `crates/deep-canvas-scene3d` (`spec.rs`'s `mesh.sequence@1`, `fixtures.rs`'s `sequence`, `slots.rs`, `arrays.rs`,
  `lod.rs`, `scene.rs`'s prototypes); `crates/deep-canvas/src/columns.rs` (`out_of_range`); `crates/deep-show`
  (`deep_show`, `eval`, `deep_query` with `what: "logic"`, `deep_kinds` with `op: "field"`); `crates/deep-logic`
  (`piece.rs` and `piece/checks.rs` for an item's budgets, `bake.rs` for changed ranges; nothing about a cycle);
  `crates/deep-canvas-sandbox/src/rewrite.rs` (how fuel is counted); `scripts/benchmark.mjs` (`judgeLimit`,
  `fingerprint`, `validateBudgets`), `benchmarks/budgets.json`, `benchmarks/canvas-world.mjs`; the suites `537/`
  (documents, helpers, the README's form), `1383/` (the current form, `lane.json`, the taste test), `419/` and `1729/`
  (a `mesh.sequence@1` drawn), `548/` (`deep_query`'s logic read), `3150/` (`deep_kinds`), `2017/` and
  `269-redraft-ac6/` (the same budget sentence), `421/` and `173/` (a still scene), `3827/` (a reading under load).

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and this suite's own
program and meshes.

## Run them

```sh
npm ci && npm run build --workspaces     # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/307 --testTimeout=600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/307
```

- **Build.** Each file takes `deep-gpu` and `deep-show` from `DEEP_BIN_DIR` when a run supplies it, and otherwise runs
  `cargo build --locked --bin <name>` in its `beforeAll` (rustup's folder first on `PATH`, `CARGO_INCREMENTAL=0` and
  `CARGO_PROFILE_DEV_DEBUG=0` unless set) and copies the binary out of the target folder. #544's assembler
  (`tests/acceptance/544/wat`, read only) is built into `target/acceptance-307-wat/`. A binary or the assembler that
  can't be built fails the test `BLOCKED:`.
- **Platform.** Frames are drawn on Metal: off macOS, or where `view3d` answers `unsupported_platform` or
  `gpu_unavailable`, a test that draws fails `INCONCLUSIVE:`, never passing.
- **Isolation.** Each test writes into temporary folders of its own and deletes them. `ac3-taste.test.ts` writes into
  `docs/evidence/307/` and keeps what it writes. No process is started but `cargo`, the assembler, `deep-gpu`,
  `deep-show`, `git` (two reads, in the budget file) and `sysctl`, each waited for, none stopped by name or port.
- **Lane.** The folder runs alone (`lane.json`: the GPU is shared), and `ac2-budget.test.ts` is its timed file. Nothing
  is added to `scripts/lanes-lists.mjs`.
- **Time.** On the base, with the binaries built, the six files end in a minute to a minute and a half (`ac1-loops`
  41 to 52 s, `ac1-range` 11 to 27 s, the rest under 3 s each) on a Mac at a load of 35 to 66: 100,000 slots take
  under a second a frame in the debug build. On the work the budget file adds one run of 24 frames at 1080p, and five more on a quiet reference Mac,
  and the taste file 18 frames: a few minutes in all.

## The program

`programs.ts` holds one logic program as WebAssembly text, written out for a herd of N slots in C columns S m apart,
and its model in TypeScript. It exports `memory`, `init`, `step`, `reads_at` (0) and `writes_at` (4096), has no
imports, and writes six arrays in declaration order, each on an 8-byte boundary: `live` bool × N, `gen` i32 × N, `pos`
vec3 × N, `proto` i32 × N, `phase` f64 × N, `rate` f64 × N. The logic item declares `budget: {fuel: 10000000,
memory: 8}`; the 100,000-slot region is 5,200,000 B in 80 pages.

- Step 0 writes rate 1 into every slot, so no slot ever holds a rate out of range. Steps 0 to 3 each bring a quarter
  of the slots to life, slot i at step ⌊4 i ÷ N⌋: `live` 1, `gen` 1, `pos` ((i mod C − C ÷ 2) S, 0, ⌊i ÷ C⌋ S),
  `proto` i mod 3 (walk, run, idle) or one prototype for every slot, `phase` ((5 i) mod 16) ÷ 16, and `rate` the
  ⌊i ÷ 3⌋ mod 4th of 1, 0.5, 2, 8. So phases run over all sixteenths from 0, the closed end of [0, 1), and rates
  reach 8, the closed end of (0, 8]. Nothing is written after step 3 but one value.
- In the crowd, step 300 writes 1.2 into slot 24's phase, and it stays. Slot 24 is the criterion's element: a walker
  (24 mod 3 = 0) of phase 0.5 (120 mod 16 = 8) and rate 1 (⌊24 ÷ 3⌋ mod 4 = 0), `crowd#24.1`, at (−352, 0, 0).

| Herd | Slots | Columns, spacing | `proto` | Step 300 | Used by |
|---|---|---|---|---|---|
| `crowd` | 100,000 | 400, 2 m | i mod 3 | phase 1.2 in slot 24 | criterion 1; the taste call's element and recording |
| `walkers` | 100,000 | 400, 1 m | 0 (walk) | nothing | the budget; the taste call's crowd |
| `striding`, `standing` | 1,024 | 32, 1 m | 0 (walk); 3 (`stand`) | nothing | the still scene |
| `pack` | 16 | 8, 2 m | i mod 3 | nothing | whether a build plays cycles (the budget and taste files) |

Every expected frame is the model's: an element's fraction at t is (t × rate ÷ 1 s + phase) mod 1, its frame the floor
of 16 times that. At 2.25 s every rate lands every element on a whole frame (2.25 × 16 × rate is 18, 36, 72 or 288), so
no test reads a mix between two frames.

**Proven on the base** (`scratch`'s probe, through `deep-show run`, with the 100,000-slot `crowd` program feeding a
twin document the base takes: three boxes as prototypes, phase and rate read as `attrs` columns with `range: [0,
0.9999999]` and `[0.0000001, 8]`). `deep_show` presents it. `deep_query`'s logic read at steps 0, 3, 299 and 300: no
trap; 3,900,027 fuel at step 0 and 2,400,024 at step 3, of 10,000,000; 12 and 16 at steps 299 and 300; all six arrays
equal the model in every one of the 100,000 slots at each of the four steps, slot 24's phase 0.5 at step 299 and 1.2
at step 300. The base's column view raises exactly one `column.out_of_range` over the whole run, `{set: "crowd",
column: "attrs.phase", row: 24, value: 1.2, step: 300}`, at check and from `eval` at step 300, and none from `eval` at
step 299: phase 0 and rate 8 raise nothing. So a failure on the base is the missing cycle, never the program.
`ac1-range.test.ts` reads the same arrays again on the work before it judges, and is `BLOCKED:` if they differ.

## Fixtures

All generated in `fixtures.ts`; no file on disk. Metres, +Y up.

- **The walker.** Six boxes on a lattice of 1/32 m (every coordinate exact in f32): torso, head, a near leg and a far
  leg, a near arm and a far arm, 48 vertices and 72 triangles, one topology in every frame, facing +X. Frame f of a gait
  slides the legs fore and aft by ±round(stride × sin(2π f ÷ 16)) lattice steps, the arms the other way by
  round(swing × sin), and lifts torso, head and arms by round(bob × cos). Walk: stride 8, swing 4, bob 2. Run: 12, 8,
  4. Idle: 0, 2, 3. The far leg and arm are thinner and shorter than the near ones, so frames f and 16 − f, whose limbs
  trade places, have different outlines. `fixtureProblems` holds, with no binary, that the 48 frames have 48 different
  outlines seen from the side; each test that compares frames also requires the 16 reference pictures to be 16
  different pixel hashes on the build it runs.
- **The sequences.** `walk`, `run` and `idle` are `mesh.sequence@1` items in the form the base draws (#419's):
  `params: {frames: [16 SHA-256s of JSON glTFs], frame_rate: 16, start: "0s", interpolate: "linear"}`, 16 frames over
  1 s, each in a material of its own (orange, blue, green), `visible: false` as prototypes are.
- **The crowd.** `crowd`, an `instance@1` whose `of` is `["walk", "run", "idle"]`, fed by the logic item `herd`:
  `live`, `gen`, `pos`, `proto` as #537 writes them, and `cycle: {phase: {array: "herd.phase", as: "f32"}, rate:
  {array: "herd.rate", as: "f32"}}`.
- **Views.** *Alone*: orthographic, side on, 2.5 m by 2 m at 320 × 256 px (128 px a metre, so every edge of a walker
  lies on a pixel boundary), 10 m in front of one slot of the crowd's first row with the far plane 1 m behind it, so
  the frame holds that element and nothing else. *From above*: orthographic, 8 m across 256 × 192 px, over slots 24
  and 25. *The street*: a perspective view down the rows at 480 × 270 px. *The overview*: 1920 × 1080, 12 m up, over
  the `walkers` herd.
- **Unlit and lit.** Compared frames are unlit colors on a black sky in a plain look (tone map none). The budget's and
  the taste call's crowds are lit: a sun casting no shadow, a day sky and a grey ground.
- **The references.** The same sequence as an item of its own at the element's place, alone under the same camera,
  drawn at 16 frames a second from 0 s: frame f is the item at the fraction f ÷ 16. And the same document with no item.

## The surface under test

The issue names fields, ranges, a frame and a fraction, pixel hashes, a seek, an issue code and what it names, a
budget, "draws nothing" and one planted program, but no call. Two binaries at the base hold what it needs:

- **`deep-gpu run`'s `view3d`** for everything a frame shows. At the base it runs a scene's logic items (#537), draws
  frame n at n ÷ `fps` s, applies `seeks` inside one session, and reports each frame's `pixel_hash`, the object-ID
  target with `picks`, `evaluate` paths in `values`, and with `counts` and `timings` what the frame encoded, built,
  wrote and uploaded and its `gpu_ms`. **This suite adds no call field and no reply field to it.**
- **`deep-show run`** for what the document check says, the issues a frame raises (`eval`, #535 and #537), a logic
  item's arrays and fuel (`deep_query`, #548) and the listing (`deep_kinds`, #1971).

**Every spelling below that the issue or the design doesn't give is this job's choice, the smallest the criteria
need. The implementer builds exactly these, or a dispute goes to a blind redraft.**

| # | Surface | As this suite writes or reads it | From |
|---|---|---|---|
| 1 | The cycle | `params.cycle: {phase: <column>, rate: <column>}` on `instance@1`, a column that reads a logic array written `{array: "<logic>.<name>", as: "f32"}` over an f64 array | the issue's Fields; the place in `params` and `as` are #537's way |
| 2 | A sequence as a prototype | an ID in `of` naming a `mesh.sequence@1` item in the base's per-frame form; its span is frames ÷ `frame_rate` | the issue; the base's form |
| 3 | What a frame draws | `pixel_hash` of a frame holding one element, against `pixel_hash` of the sequence item alone, same build, same process | the issue |
| 4 | The elements | `evaluate: ["items/crowd/elements"]`: one `{id: "crowd#<slot>.<gen>", slot, …}` a live slot, in slot order | base (#537) |
| 5 | One instanced draw per sequence | `counts`' `draws`: the rows whose `of` is the instancer, one a sequence (a walker is one mesh) | base (#1636); the issue's Scope |
| 6 | Hidden | the object-ID target (`capture`, `targets: ["ids"]`, `picks`) at an element's place | base (#378, #537) |
| 7 | The issue | an entry of `eval`'s `issues` with `code: "column.out_of_range"`; the set is its `set` (or `reader`, or `ids`); the column is its `column`, `phase` or ending `.phase`, or its `path` through `/cycle/phase`; the slot is its `row` (or `slot`); `step` | base's shape (#535); the names are the issue's |
| 8 | The listing | `deep_kinds {op: "field", path: "instance@1.cycle"}` answers one row named `cycle`; `instance@1.cycle.phase` and `instance@1.cycle.rate` are read too when they answer | the issue's Scope; base (#1971, #1973) |
| 9 | The planted program | `deep-gpu run --planted cycle_advances_by_frames_drawn` | the issue names the program, this job the name |
| 10 | Impostor bands | `lod: {bands: [{below_px: 12, show: "proxy", params: {impostor: {views: 8, size: 32}}}], margin: 0.1}` on each sequence prototype | Level of detail: proxies |
| 11 | A still scene | `counts`' `encoded`, `meshes_built`, `instances_written`, `element_uploads` | base (#378, #1921; #2017 reads them so) |
| 12 | The budget's record | a task of `benchmarks/budgets.json` whose `criteria` hold `#307.3fbf67ca` and whose `command` holds `tests/acceptance/307/ac2-budget.test.ts` | docs/parallel-proof.md 12a; `benchmarks/canvas-world.mjs` |
| 13 | The taste call | `tests/acceptance/307/TASTE.json` | #1383's form |

The documents declare no `requires.kinds`, as #537's don't for the fields it added. The check reads a build's own
listing, so a build that defines `cycle` at a newer minor of `instance@1` takes them as they are.

## The planted program

One, the issue's: **`cycle_advances_by_frames_drawn`**, reachable only through `deep-gpu run --planted`, compiled in by
the implementer (`Planted` in `crates/deep-gpu-layer/src/main.rs`). It is the work with one fault: an element's
fraction at a frame is (n ÷ fps × rate ÷ span + phase) mod 1, n the number of frames the call drew before that frame,
in place of the frame's own t, whatever seeks came between; phase and rate are still the columns at the frame's t, and
hiding, issues, the draw and every other item are the work's.

Played from 0 s it draws what the work draws, since frame n has n frames before it. `ac1-loops.test.ts`'s fourth test
opens a session at 9.5 s, draws 9.75 s and 10 s and seeks back to 2.25 s, with `crowd#24.1` alone in the frame. Three
frames were drawn before, so the planted element stands at (3 ÷ 4 × 1 + 0.5) mod 1 = 0.25, frame 4, where the work
draws frame 12. The test requires the frame to be the walk item's frame 4 by pixel hash, so the program planted is this
one and still draws the element, and requires the criterion's judge to fail with a message naming `crowd#24.1`
("crowd#24.1 after the seek from 10 s back to 2.25 s draws frame 4 of its sequence, not frame 12"). At the base the
name is refused `{"ok": false, "code": "bad_input"}`.

## Criteria to tests

IDs are `#307.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed,
`- [ ] ` dropped (`scripts/proof-change.mjs`'s `criterionId`), computed from the issue's body. Tests: 4 + 2 + 1 + 1 +
1 + 1 = 10.

| ID | Sentence | File: test | What it asserts | Wrong programs it fails |
|---|---|---|---|---|
| `#307.e8c0d746` | 100,000 slots fed by a logic item, walk, run and idle sequences, phase and rate columns from logic arrays; one instanced draw per sequence (Scope) | `ac1-loops.test.ts`: "100,000 slots fed by a logic item are 100,000 elements …" | At 2.25 s the crowd's `elements` are `crowd#0.1` to `crowd#99999.1`; its `draws` are three; and four elements alone in a frame (slot 1 run 5/16 at rate 1, slot 5 idle 9/16 at 0.5, slot 6 walk 14/16 at 2, slot 9 walk 13/16 at 8) each draw their own sequence item's frame 9, 11, 6 and 13 by pixel hash | **the base** (every element at its sequence's own frame at t, held at frame 15); a rate column never read (slots 5, 6 and 9 land on frames 13, 2 and 1); a draw per frame in use; a logic item never run; a build that draws nothing |
| `#307.e8c0d746` | at t = 2.25 s an element with phase 0.5 and rate 1 draws frame 12 (the fraction 0.75), equal by pixel hash to a mesh sequence item shown at that fraction | `ac1-loops.test.ts`: "at t = 2.25 s the element with phase 0.5 and rate 1 draws frame 12 …" | The model gives slot 24 the fraction 0.75 and frame 12; `crowd#24.1` alone in the frame at 2.25 s has the pixel hash of the walk item at 0.75 s; the item's 16 frames are 16 pictures, none the empty frame | **the base** (frame 15); every element at its prototype's rest frame (frame 0); a phase column never read (frame 4); another prototype's sequence |
| `#307.e8c0d746` | seeking from 10 s back to 2.25 s draws what playing draws | `ac1-loops.test.ts`: "seeking from 10 s back to 2.25 s draws what playing draws" | The street view played frame by frame from 0 s to 2.25 s at 4 frames a second, and in another session drawn at 9.5, 9.75 and 10 s and then sought to 2.25 s: the two frames at 2.25 s have one pixel hash; the played frames at 1.75, 2 and 2.25 s differ, as do 10 s and 2.25 s; and `crowd#24.1` alone, after the same seek, draws frame 12 | **the planted cycle** (frame 4 after the seek, and another crowd); a seek that keeps the columns of 10 s, where slot 24 is hidden; **the base** (nothing moves past 1 s) |
| `#307.e8c0d746` | a planted cycle that advances each element by the frames drawn fails after the seek, naming the element | `ac1-loops.test.ts`: "planted cycle_advances_by_frames_drawn fails …" | Above | **the base** and any build without the name; a plant that is the work unchanged; a plant that draws nothing or another frame than 4 |
| `#307.e8c0d746` | a phase of 1.2 written at step 300 hides that element | `ac1-range.test.ts`: "… hides that element, and no other" | From above at 60 frames a second: at step 299 the object-ID target names `crowd#24.1` at slot 24's place and `crowd#25.1` at slot 25's; at step 300 nothing at slot 24's and `crowd#25.1` still at slot 25's | **the base** (`crowd#24.1` still drawn); a phase wrapped into range (1.2 drawn as 0.2); a set hidden whole; a build that draws nothing |
| `#307.e8c0d746` | and raises column.out_of_range naming the set, the column, the slot and step 300 | `ac1-range.test.ts`: "… raises column.out_of_range naming the set, the column, the slot and step 300" | `deep_show` presents the 100,000-slot crowd; the arrays at steps 299 and 300 are the model's; `eval` at step 300 raises exactly one `column.out_of_range`, naming `crowd`, its phase column, slot 24 and step 300, and `eval` at step 299 none | **the base** (refuses `cycle`: `unknown_field`); a cycle column outside the column view (nothing raised); an issue a step late, on another slot or naming the logic item; a rate of 8 or a phase of 0 raised |
| `#307.e8c0d746` | deep_kinds lists the cycle fields (Scope) | `ac1-kinds.test.ts` | The listing names `cycle`, its `phase` and `rate`, `hashed`, and the defaults `hashed` and `[1, 1]`, in a row's `default` or in its form | **the base** (`unknown_field`: "instance@1 has no field cycle"); a field checked and never listed |
| `#307.3fbf67ca` | 100,000 cycled walkers with impostor bands stay within the showpiece class's 10 ms of frame GPU at 1080p, on the reference Mac in the local preflight, compared with the merge base | `ac2-budget.test.ts` (timed) | The budgets table holds a task for this criterion that runs this file, valid against the merge base's table; the build plays cycles; the 100,000 lit walkers with their bands, in `budget: {class: "showpiece"}` at 1920 × 1080, are drawn, differ from frame to frame and carry `gpu_ms` on each of 24 frames; one reading (the median of the last 20) is printed with the load; then `judgeLimit` on five runs against 10 ms | **the base** (no task; plays no cycle); a frame GPU over 10 ms on a quiet reference Mac; a budget no lane compares with the merge base |
| `#307.3fbf67ca` | and a still scene draws nothing | `ac2-still.test.ts` | 1,024 slots standing on `stand`, a prototype that is no sequence, beside the three sequences and with the cycle columns: one picture over four frames, and after the first no batch encoded, no mesh built, no instance written, no element uploaded. The same crowd on its walk: a new picture every frame | a build that redraws or re-uploads an instancer every frame because it holds sequences or a cycle; **the base** (the walking crowd is frozen past 1 s); a build that draws nothing |
| `#307.8092462c` | Shown to you … one taste call, recorded; without it INCONCLUSIVE | `ac3-taste.test.ts` | Below | no call, or a call on other pictures: `INCONCLUSIVE:`; `looks_wrong`: fails |

`BASE-FAILURE.txt` is each file's run at the base: every test fails at an assertion of this suite's, naming what the
base lacks.

## Readings where the issue leaves a choice

- **Which element.** "An element with phase 0.5 and rate 1", "the element" the planted cycle names and "that element"
  a phase of 1.2 hides are read as one element, slot 24. So at 10 s it is hidden, and the seek back to 2.25 s draws it
  again at frame 12: the seek crosses the step that hid it.
- **"At t = 2.25 s"** is frame 9 of a call at 4 frames a second. **"Draws frame 12 (the fraction 0.75)"**: the frame
  holds the element alone, and its pixel hash is the walk item's at 0.75 s of the item's own clock, the item standing
  at the element's place under the same camera in the same `deep-gpu` process. Sixteen reference frames are drawn, so a
  failure says which frame the element drew. At the base an element and an item at one frame already have one pixel
  hash, for all three gaits.
- **"Mesh sequences of 16 frames over 1 s"** are written in the per-frame form the base draws. The design's other
  forms (an asset of positions, rows, `from_clip`) and `loop` belong to other issues. A sequence item at the base holds
  its last frame past its span; an element's cycle wraps by the issue's own formula, and no test reads the mix across
  the wrap.
- **"Playing"** is a session that draws every frame from 0 s at 4 frames a second; **"seeking from 10 s back"** a
  session that has drawn three frames up to 10 s. Three, because after one frame at 4 frames a second the planted
  cycle would stand at 0.5 + 0.25, the very fraction the work draws.
- **"Naming the element"**: the judge's failure message holds `crowd#24.1`, the element the frame holds alone.
- **"Hides that element"** is read at the object-ID target, as #537 reads what a slot draws, with the neighbour slot
  beside it so that a set hidden whole fails.
- **"Raises … naming the set, the column, the slot and step 300"** is read from `eval` at step 300's time, where the
  base's column view raises an excursion at the step it begins. The set is the instancer. The suite also requires it
  to be the only `column.out_of_range` there, which holds phase 0 and rate 8 inside their ranges.
- **"With impostor bands"**: nothing at the base is named impostor. The design gives the field on a band whose `show`
  is `proxy`, `params: {impostor: {views, size}}` (Level of detail: proxies), and says an element keeps its bands. So
  each walker prototype carries one such band below 12 px. What the band draws is the work's and the taste call's; the
  budget asserts that the crowd is drawn, cycles and is timed, and judges the time. At the base a proxy band draws a
  simplified mesh at `ratio` 0.5.
- **The budget's fixture.** 100,000 walkers 1 m apart, lit, on a ground, seen from 12 m up so that near walkers are
  about 90 px tall and far ones a few. The walker is this suite's 48-vertex one, lighter than the design's 600-vertex
  example. **"Frame GPU"** is `gpu_ms`. One run is 24 frames from 2 s at 60 frames a second, its reading the median of
  the last 20. A reading at the base, debug build, at a load of 37 on this job's machine: about 17.5 ms for the crowd
  held at one frame; it is a reading, not a result.
- **"On the reference Mac in the local preflight, compared with the merge base"** is the reading rule of
  docs/parallel-proof.md 12a: a task of `benchmarks/budgets.json` names the criterion, and the budget window measures
  it beside the merge base. The test holds that the task exists, runs this file (as `benchmarks/canvas-world.mjs` runs
  #265's and #269's, which is why the file holds one test) and passes `validateBudgets` against the merge base's
  table. Then it takes one reading whatever the load and prints it with the load (AGENTS.md, Delivery). Off a quiet
  reference Mac it ends `INCONCLUSIVE:` with that reading; on one, `judgeLimit` judges five runs: `FAIL` fails, anything
  but `PASS` is `INCONCLUSIVE:`.
- **"A still scene draws nothing"** is read by counters, as #2017's suite reads the same sentence, since `view3d`
  presents every frame it is asked for. A cycled walker moves at every t by design, its frame computed from t, so the
  still scene has none that walks: the crowd stands on a prototype that is no sequence, with the sequences and the
  cycle columns still in the document. The same crowd on its walk is the control, as #173's suite keeps one. At the
  base the standing crowd's counters already read nothing after the first frame; the control is what fails there.
- **Defaults.** `hashed` and `[1, 1]` are read in the listing. No test draws a hashed phase or a rate range: no
  criterion names a value for one.

## The taste call

`ac3-taste.test.ts` is the check run. It first requires the build to play cycles, so no picture is taken of a build
that doesn't. Then it draws, through `view3d`, each picture from a frame's final target, re-encoded so the same pixels
give the same bytes, into `docs/evidence/307/`:

- `walkers-100000.png`: the budget's 100,000 lit walkers with their bands at 2.25 s, 1920 × 1080;
- `element-phase-0.5-at-2.25s.png`: `crowd#24.1` alone at 2.25 s, criterion 1's own view at 640 × 512;
- `crowd.apng`: the recording, the lit crowd of walk, run and idle down the street from 2 s to 2.9375 s, 16 frames at
  16 a second, 480 × 270.

It prints their SHA-256s and reads `tests/acceptance/307/TASTE.json`: `{"issue": 307, "criterion": "#307.8092462c",
"verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {<each of the three names>: sha256},
"note"?}`. Absent, or recorded on other SHA-256s, is `INCONCLUSIVE:`; `looks_wrong` fails; `looks_right` on exactly
these passes. No other test reads a picture to judge it. This job wrote no `TASTE.json`.

## Not tested, because no criterion reaches it here

A hashed phase and a rate range drawn; a rate outside (0, 8] and a phase below 0; the mix between two frames and the
wrap from frame 15 to frame 0; a written column in `cycle`; a proxy band that names a sequence of fewer vertices; what
an impostor looks like; `rot`, `scale` and `attrs` beside a cycle; a slot reused under a new `gen` mid-cycle; the 4 B
more per element; rays, finals and the web player (#2772); the live window settling; skinned crowds and crowds that
steer, which the issue leaves out. They are follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- The work: `cycle` on `instance@1` and a mesh sequence played per element as a prototype, in the scene3d module, its
  check, its column readers and the renderer; `column.out_of_range` for a cycle column through the column view; the
  listing.
- `cycle_advances_by_frames_drawn` in `deep-gpu`'s `Planted`, as The planted program says.
- In `benchmarks/budgets.json`, a task whose `criteria` hold `#307.3fbf67ca` and whose `command` is `["node",
  "benchmarks/canvas-world.mjs", "tests/acceptance/307/ac2-budget.test.ts"]`, with its `initialReason`; and in
  `benchmarks/canvas-world.mjs`'s `TESTS`, that file with `#307.3fbf67ca`.
- `docs/evidence/307/`'s three files, which the taste test writes, and `tests/acceptance/307/TASTE.json` once the call
  is made.
- Nothing in `scripts/lanes-lists.mjs`, and no new field of `view3d`.

## What was checked, and how

- `npx tsc --noEmit -p tests/acceptance/307`: clean.
- The judges (`judge.ts`), the model and the meshes, on made-up replies both ways, with no binary: 114 checks, each
  judge passing a right reply and failing each wrong one with the message it should carry (the base's frame 15, a
  rest frame, an empty frame, the planted frame 4, a draw too many, an issue on another slot, step, column or set, a
  call on other pictures).
- The program on the base, as The program says.
- Each file once on the base, through the throttle, with the base's debug `deep-gpu` and `deep-show`:
  `BASE-FAILURE.txt`.
- The budget's and the taste call's drawing, which the base never reaches past their first assertions, were run once
  on the base by a throwaway test, deleted since: 100,000 lit walkers at 1080p with `timings` and `counts`, and the
  three pictures written to a scratch folder, to see that the helpers read them. No guess at the work was written.
- The lint lane's rules for a new suite: no comment in any file, no home path, `scripts/studied-names.mjs` finds
  nothing in the folder, and `node scripts/repo-rules.mjs` prints no `secrets:` line.
