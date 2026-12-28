# Acceptance tests for #902: mech@1, spur gears, racks and cams built from their numbers (criteria 1 to 10)

Written first, blind, from issue #902 (its body: the opening paragraph, Epic and Design lines, Scope, Fields, ten
acceptance criteria, Proof, Not in scope and Depends on; it has no comments), the design sections it links and base
commit `91f756592`, by a job that never saw an implementation; none existed at the base (no `packs/mech-*`, and no
code names `mech@1`), and no other branch, worktree, pull request, plan or GitHub page was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, whole. Its spellings are kept: the pack `mech@1`, the kinds `mech.gear`, `mech.rack`, `mech.mesh` and
  `mech.cam` with the fields and defaults of Fields, the values `pitch_radius`, `base_radius`, `tip_radius`,
  `root_radius`, `pitch`, `length`, `ratio` and `<item>.lift`, the rules `mech.same_module`, `mech.center_distance`,
  `mech.parallel_axes`, `mech.cam_convex` and `mech.follower_contact`, and every number and tolerance in the criteria.
- `docs/technical-design.md`: Films and figures on the canvas; How we know version 0 works; Dogfooding. AGENTS.md.
- `docs/canvas-primitives.md`: Pack: kinds in any pack; Pack: kind rules and the kind kit; Provider `gen@1`; Driver:
  tables; Geometry audit; Control sweep; Driver; Recipe; Units and axes; Honest numbers. All through
  `node scripts/design-section.mjs`.
- At the base, for call shapes only: `tests/acceptance/405/` (the geometry audit as a claim's requirement, sweeps, the
  verdict's row; its helpers are imported unchanged), `202/` (pack kinds, the kit's result in `deep_kinds`), `192/voxel`
  and `192/packs` (`provided`, a provider's mesh and its `ms`), `3604/` (the nearest first-party pack with rules, a kit
  and planted programs; its readout document), `971/` (a taste call on the run's own pictures), `142/`, `1720/` (a
  first-party pack offered to `deep-show run`), `490/` (function tables), `467/` (PNG and APNG, imported),
  `crates/deep-canvas/src/document/pack_kinds.rs` and `mod.rs` (a kind rule's issue, the kit's result),
  `crates/deep-show/src/{main,verdict,frames,packs,sandbox,math_twins}.rs` (scenario fields, `planted`, `eval`'s `paths`
  and `texts`, the row's result and refusals), `scripts/{proof-change,lanes,taste,benchmark}.mjs`.

## What the base already does, and these tests don't credit

Pack kinds backed by recipes with rules at rest, at times and over a sweep, the kind kit and its result in
`deep_kinds` (#202); `gen@1` providers run once per content key at check, with their mesh and `ms` in `provided`
(#192); the geometry audit and control sweeps as a claim's requirement (#405); function tables read as
`table(<pack>.<name>, x)` (#490); drivers and controls (#489); honest numbers and `number_unsourced` (#406); `eval` with
`paths`, `texts` and `pixels`. No test passes because of any of it: every test first needs `deepbuild/mech@1.0.0` to
install from `packs/mech-1.0.0`, and by the base's source fails there (BASE-FAILURE.txt: no file was run on the base,
no build grant came). What the base lacks beyond the pack
itself: a driver var or a table name that reads a pack kind instance's value, a kind whose expansion names a provider
of its own pack, a rule that reads two other items or a built mesh, and an INVALID from a kind rule.

## Run them

```sh
npm ci --no-audit --no-fund                          # once, in a fresh worktree
export PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/902 \
  --no-file-parallelism --testTimeout=600000 <file>   # one file, or none for all ten
node node_modules/typescript/bin/tsc -p tests/acceptance/902/tsconfig.json
```

Each file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features full`,
#405's `useBuilds`, honoring `CARGO_TARGET_DIR`). `ac09-budget.test.ts` also builds it in release, only on a machine
`judgeLimit` says can judge a timing now. `ac10-taste.test.ts` writes its pictures to `docs/evidence/902/`. Every test
passes #405's one-hour timeout. Nothing else is written outside temporary folders.

## The surface a right program offers

**Every name below that the issue and the design don't give is this job's choice**, the smallest consistent with the
design and the base; the implementer builds exactly these, or a dispute goes to a blind redraft.

- **The pack.** The folder `packs/mech-1.0.0/` with `pack.json`, offered to `deep-show run` as the scenario's
  `packs: [{id: "deepbuild/mech", dir}]` (as the other first-party packs are); the `packs` call's row for
  `deepbuild/mech` `1.0.0` reads `state: "installed"`. A document names it `packs: ["deepbuild/mech@1.0.0"]`.
- **The kinds**, as items of a `scene` document (and one `film`, criterion 7): `mech.gear@1` with params
  `{teeth, module, width}` (and the defaults of Fields for the rest); `mech.rack@1` `{teeth, module, width, height}`;
  `mech.mesh@1` `{driver: <item ID>, driven: <item ID>}`; `mech.cam@1` `{lift: {x, y, mode}, base_radius,
  follower: {flat: {face}}, width}`. Bare numbers are in each field's unit (mm, deg). An item's `at.pos` (m) is a gear's
  or cam's center and `at.rot` (deg) turns it.
- **A value is read by a driver** as the var `<item ID>.<value>`: `gear20.pitch_radius`, `pair.ratio`, `rack1.pitch`,
  `rack1.length`, each in the issue's unit (mm; `ratio` a number for a gear, mm per radian for a rack). The cam's table
  is read as `table(<item ID>.lift, x)`, x in degrees, giving mm. The suite reads a value through a driver that writes
  it to a small box's `at/pos/0` and `eval`'s `paths`; criterion 7's label reads it through a driver that writes a
  `data` entry a text counter shows.
- **The built mesh** is read with the `provided` call (#192): the one row whose `item` is the instance's ID or a
  derived item of it (`<ID>.<step>`), whose `provider` is `mech.<name>` and whose `out.mesh` holds `positions` and
  `indices`. The row's `ms` is the provider's wall time at this check (criterion 9).
- **Rule results** are read from a claim's requirement `{kind: "kind_rules"}` and the `verdict` call (#202, #403): the
  row's `result` is `PASS`, `FAIL` or `INVALID`. A failing rule's issue has `code` the rule's code (as #490's do). What
  an issue or a refusal names is read from its fields other than `what`, `fix` and `close`: an item's ID as a whole
  word; a distance as a number (41, in mm, or 0.041, in m); a sweep's angle as `sweep: {value}` (as #405's sweep
  failures carry it) or `angle`, in degrees; a range of angles as `range: [lo, hi]`, in degrees (as #405's
  `sweep_unbounded` carries a range). A refusal is read from the document's `issues`, the row's `issues` and its
  `blocked` or `refused` list.
- **The geometry audit** is #405's: `{kind: "geometry.audit", scope: "scene", tolerance: {sunk, touch, land: 0.00001},
  sweeps: {theta: <samples>}, support: {floating: [<instance IDs>]}}`, the slider `theta` in degrees. An overlap is
  `geometry.overlap` naming both instances (an ID of a derived item names its instance) with `sweep: {control, value}`.
- **Two planted programs only the pack can carry**, each reached by the scenario's `planted` (as #233's twins of
  math@1 are) and changing nothing else: `mech_straight_teeth` (a `mech.gear` is built by a provider that draws
  straight-sided teeth) and `mech_other_table` (a `mech.cam`'s lobe is built by a provider that reads another table
  than the item's). How the pack carries the two programs is the implementer's (circuit@2 lists its own in `plants`).
- **The kit** is read from `deep_kinds` (`op: "list"`, `registry: "kind@1"`): each of the four kinds listed with
  `kit: {verdict: "PASS", examples: [{example, raised: []}], twins: [{example, expect, raised}]}` (#202's shape), and
  from `pack.json`: `kinds.<kind>.examples: [sha256]` and `twins: [{example: sha256, expect: code}]`, each an asset of
  the pack (`assets: [{path, sha256}]`) whose bytes are a document the suite shows as it is.
- **Pictures** are `eval`'s `pixels` snapshots, read from the evidence store by their `sha256`.

## Criteria to tests

IDs are `#902.` and the first 8 hex digits of SHA-256 of each criterion's text, whitespace collapsed
(`scripts/proof-change.mjs`); each test's name starts with `AC<n> <ID>`. The Base column is read from the base's source:
the suite was not run there (BASE-FAILURE.txt).

| Criterion | File (tests) | What it asserts | Base |
|---|---|---|---|
| 1 `#902.bf4327ab` | `ac01-gear.test.ts` (2) | (a) the four radii read 20, 18.794 (within 0.0005), 22 and 17.5 mm; all 40 flanks of the built mesh, 32 points each, within 0.01 mm of the involute of the 18.794 mm base circle. (b) under `mech_straight_teeth` the reader fails, its first failure naming flank 0 | not run; by the source it fails where mech@1 must install; (b) is refused as `bad_input`, the base not knowing the planted name |
| 2 `#902.e3b6c551` | `ac02-mesh.test.ts` (1) | 40.5 mm: `kind_rules` PASS, nothing raised, `ratio` 0.5; 41 mm: FAIL, `mech.center_distance` naming both gears and 41 mm; modules 1.5 and 2 (centers 49.5 mm): INVALID, a refusal naming both gears | not run; by the source it fails where mech@1 must install |
| 3 `#902.5290b7d4` | `ac03-pair-sweep.test.ts` (2) | (a) at 73 samples of 0° to 360° the built outlines never cross and their nearest flanks are within 0.05 mm (0.01 mm of reading); the audit over the sweep PASSes. (b) the driver written with 0.48: the outlines cross, the audit FAILs, and the least angle its overlaps name is between 2.6° and 12° | not run; by the source it fails where mech@1 must install |
| 4 `#902.0ca755cd` | `ac04-rack.test.ts` (1) | `ratio` 64 mm per radian, `pitch` 4π mm, `length` the built rack's; the rack at 180° is 201.06 mm (within 0.01) from the rack at 0°; the audit over 0° to 180° PASSes | not run; by the source it fails where mech@1 must install |
| 5 `#902.41ee36ab` | `ac05-cam.test.ts` (2) | (a) at 720 angles the built lobe's support toward the follower is base radius + lift within 0.01 mm, and the follower's lift, read from its evaluated position, is the table's within 0.001 mm; `kind_rules` PASS. (b) under `mech_other_table` the reader fails the lobe, `kind_rules` FAILs, and `mech.follower_contact` names `cam1` and an angle | not run; by the source it fails where mech@1 must install |
| 6 `#902.171a27b2` | `ac06-convex.test.ts` (1) | the 30° cam: `kind_rules` INVALID, the document not presented, a refusal naming `cam1` and a range within 1° of 15.64° to 44.36°; at base radius 140 mm: presented and PASS | not run; by the source it fails where mech@1 must install |
| 7 `#902.3674a552` | `ac07-label.test.ts` (1) | the label's text reads "40 mm" with no `number_unsourced`; typed "40 mm": `number_unsourced` naming the label | not run; by the source it fails where mech@1 must install |
| 8 `#902.86ebd2b8` | `ac08-kit.test.ts` (1) | each kind's kit PASS with a clean example raising nothing and each twin raising its code; every one of the five rules has a twin; each example shown in two processes expands and builds to the same bytes, each clean one presented with no mech rule raised, each twin raising its rule | not run; by the source it fails where mech@1 must install |
| 9 `#902.5d923cfa` | `ac09-budget.test.ts` (1) | the 400-tooth gear's 800 flanks pass the reader and its row reports `ms`; on a machine that can judge, five release runs judged against 50 ms by `judgeLimit` with loads; else `INCONCLUSIVE:` | not run; by the source it fails where mech@1 must install |
| 10 `#902.358e9a2c` | `ac10-taste.test.ts` (1) | three screenshots and two recordings written from the run's own frames; the recordings' frames differ; the recorded call on exactly those bytes says `looks_right`; with none `INCONCLUSIVE:` | not run; by the source it fails where mech@1 must install |

## Planted wrong programs, and who carries them

| Wrong program | Criterion | Carried by |
|---|---|---|
| straight-sided teeth | 1 | the pack, reached by `planted: "mech_straight_teeth"` |
| a lobe built from another table | 5 | the pack, reached by `planted: "mech_other_table"` |
| a driver with the wrong ratio (0.48) | 3 | this suite (`pairScene`, `ratio: 0.48`) |
| a label typed as text | 7 | this suite (`labelled`, `typed`) |
| the kit's planted twins, one or more per rule | 8 | the pack (`kinds.<kind>.twins`), read by hash |

## Conventions fixed, and what is read instead of assumed

- **Read from the built mesh, not assumed:** a gear's, rack's or cam's axis (the axis of its width, its smallest
  extent); the mesh's unit (its width reads the item's in mm or in m); a gear's phase (each flank's involute is fitted:
  its hand and its start angle on the base circle); which way a rack's teeth face, its pitch line (one module under its
  tips) and its tooth centers; the direction of the cam's follower and which way the table's angle runs round the lobe
  (fitted to the lobe's peak). The outline is the loop of edges where wall triangles stand on the low end face.
- **A flank** is a stretch of the outline between the base circle + 0.05 module (or the root circle + 0.3 module,
  if higher) and the tip circle − 0.05 module; 32 points evenly along it; flank 0 is the first met counterclockwise
  from the root nearest the first axis.
- **Fixed:** a gear, a rack and a lobe are each one outline extruded along the width, its end faces flat; values in mm
  as Fields gives them; `at.rot` about the axis the mesh shows, right-handed, in degrees
  (Units and axes); a gear's and a cam's axis through its item's `at.pos`; a rack extruded along the same local axis as
  a gear, so the suite places it without turning it (it fails naming this line otherwise); the driven gear's rest angle
  and the rack's rest position are the document's, worked from the built meshes so a tooth faces a space; the cam's
  `follower` written `{flat: {face}}`; the lift table written inline as a function table, half a degree a knot,
  `mode: "monotone"`, rise from 0°, fall straight after it, 0 to 360°.
- **"The follower"** of criterion 5 is the document's own plate, lifted by a driver reading `table(cam1.lift, angle)`
  along the direction the lobe shows; its face touching the lobe is read from the built lobe (a flat face rides the
  lobe's support in its direction). The cam turns with time: 12 s at 60 frames a second, half a degree a frame.
- **"In contact within the backlash"**: the nearest points of the two built outlines are at most 0.05 mm apart (plus
  0.01 mm of reading) and no edges cross, at each sample, with the driven gear turned by 0.5 × θ.
- **"The first angle where teeth pass"**: the least `sweep.value` among the audit's overlaps of the two gears. A lag of
  0.02 × θ uses up half the backlash at 2.65° and twice the backlash and the tolerance by 11.8°, whichever way the pack
  shares the backlash between the two gears.
- **"INVALID"**: the `kind_rules` row's result. **"Doesn't play"**: the document's `outcome` isn't `presented`.
- **"Naming the range"**: within 1° (two knots) of where the cycloidal law gives base_radius + s + s″ ≤ 0.
- **Budget**: the provider's own `ms` on the 400-tooth gear's row, an absolute 50 ms: the merge base has no mech@1 to
  time beside it.

## The taste call

`ac10-taste.test.ts` judges no picture. It writes `gear-20.png`, `pair-18-36.png`, `cam-flat.png`,
`pair-turning.apng` and `cam-turning.apng` to `docs/evidence/902/` and reads `tests/acceptance/902/TASTE.json`:
`{issue: 902, criterion: "#902.358e9a2c", verdict: "looks_right" | "looks_wrong", who, when, files: {name → sha256},
note, maker}`. With none, or one made on other bytes, it is `INCONCLUSIVE:`; `looks_wrong` fails. This job records no
call. No other test reads a picture.

## Not asserted, because no criterion says so

`mech.parallel_axes` and `mech.same_module` by their codes outside the kit's twins; a roller follower; `bore`; the
tooth thickness and the backlash's share per gear; the root fillet; the rack's flank angle; field ranges and defaults'
refusals; `deep_kinds`' schema and cost; the kit's determinism part by name; that the canvas core gains nothing.

## What the implementer adds outside this folder

`packs/mech-1.0.0/` with its providers, examples and twins and the two planted programs; whatever lets a kind expand
through its pack's provider, a driver and `table()` read an instance's values, and a kind rule read another item, a
built mesh and a sweep of the driving angle; `TASTE.json` here and the pictures under `docs/evidence/902/`.

## Files

`geometry.ts` (the involute, rack, contact and cam readers, and the lift law), `helpers.ts` (the pack, calls and
readers), `scenes.ts` (the documents and what is read from the built meshes to place them), the ten `ac*.test.ts`,
`lane.json`, `twins.json`, `tsconfig.json`, `BASE-FAILURE.txt`.

## Checked before the base run

A scratch script (outside the checkout) ran `geometry.ts` on meshes it made: extruded involute gears of 18, 20, 32, 36
and 400 teeth on each axis and in mm and m pass the reader and their straight-sided twins fail at flank 0; the 18 and
36-tooth pair stays 0.047 mm apart at ratio 0.5 and first crosses at 5.35° at 0.48; a rack's frame; a lobe from the
table rides within 1e-13 mm and one from a 4 mm rise fails; the 30° law's range. A second printed the documents `scenes.ts` writes. The type-check
ran clean. Not checked: anything of an implementation, and the suite against `deep-show` on the base, which waited 40
minutes for a build grant that didn't come (BASE-FAILURE.txt).
