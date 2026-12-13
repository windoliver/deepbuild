# Acceptance tests for #1825: the building module's kind rules (openings, risers, rooms)

These tests were written before any implementation existed, by a job that saw only issue #1825 (saved byte for byte:
its opening paragraph, Scope, five acceptance criteria, Proof line, Oracle line and Depends on), the design and base
commit `47328f95a`. No other worktree, branch, pull request or issue comment was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1825, from which the five criterion IDs were computed (`#1825.` and the first 8 hex digits of the SHA-256 of
  each criterion's whitespace-normalised text, as `scripts/proof-change.mjs` computes them).
- `docs/canvas-primitives.md`: Building module (Fields; "Kind rules check that an opening clears its wall by 0.05 m and
  crosses no junction, risers are at most 0.18 m, and rooms close"; outputs: a stair's `risers`); Pack: kind rules and
  the kind kit (an instance whose rule is false gets the issue named by the rule's code, with the item and the fix);
  What holds a document to its rules (an issue's shape `{check, code, severity, ids, path, actual, t, what, fix}`; a
  `fix` is text unless it is patch ops); Check input (`kind_rules` among the core's kinds).
- `docs/technical-design.md`: Criteria to tests; Criteria in a checked shape; Wrong programs; Proven on the base;
  Dogfooding; the scene evaluation paragraph ("only parts whose shape changes are rebuilt").
- At the base, for call shapes only: `AGENTS.md`; `crates/deep-show/src/main.rs` (the scenario's `planted`,
  `deep_show`'s `include`), `crates/deep-show/src/verdict.rs` (the `kind_rules` row and its `results`),
  `crates/deep-canvas-scene3d/src/building.rs` (the builders, `keyed`, the stair's riser count),
  `crates/deep-canvas-scene3d/src/spec/building.rs` (the kinds' fields), `crates/deep-canvas-scene3d/src/building/timber.rs`
  (how #1219's kind rules raise their issues), `crates/deep-canvas/src/document/mod.rs` (an issue's JSON);
  `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`; and the suites `420/` (the building module, `eval`) and
  `1219/` (building kind rules, planted programs through the scenario, the `kind_rules` row), whose helpers these copy.

Code was read only to learn the surface. Every expected value comes from the issue.

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1825 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1825/tsconfig.json
rm -rf tests/acceptance/1825/node_modules/.vite
```

Every file first runs `cargo build --locked --bin deep-show --no-default-features --features full` (with
`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0` unless set, `/opt/homebrew/opt/rustup/bin` first on `PATH`), copies the
binary out of `target/` (honouring `CARGO_TARGET_DIR`) and fails each test if the build failed. `lane.json` runs the
suite alone for that reason. Each test writes only into temporary folders and deletes them. Node built-ins and vitest
only; no GPU, no timing budget, no load gate. Every test first runs every judge on its planted sets
(`judgeProblems()` in `helpers.ts`), so a judge that passes everything can't pass a file.

## The surface under test

No new binary and no new call. The tests drive `deep-show run` (one scenario line in, one answer line out) with the
working agent's `deep_show` (`include: ["issues"]`), #387's `eval` and #403's claims and `verdict`, as #1219's suite
does. Documents are `scene` documents in the agent's form naming `requires.modules: {scene3d: "^1", building: "^1"}`;
plan points `[x, z]` in metres, as at the base.

### A refusal and a check

- **Refused** means the `deep_show` reply carries an issue of severity `error` whose `ids` hold the item (ids are read
  with any `#part` cut off). The rules run at check on every revision (Scope), so the show's own reply is where a
  refusal is read. The tests don't read the show's `outcome` on a refusal, nor `what`, `path` or `t`.
- **Checks** means the show's `outcome` is `presented`, it carries no issue of severity `error`, and no item is skipped
  as `unknown_kind`.

### What each refusal must carry (names marked *mine* are this job's choice, the least the criteria need)

| Criterion | Item | `code` | `ids` hold | Also |
|---|---|---|---|---|
| junction | the opening `win` | `opening.crosses-junction` (the issue's) | `win` and the meeting wall `meet` | `fix` (text; if not a string, its JSON) contains `set at between 4.21 and 4.85`, case ignored |
| end | the opening `win` | any (the issue names none) | `win` | `actual.end` is `"a"`: the wall's field naming the end it is near (*mine*; `"b"` for the other end) |
| stair | the stair `stair` | any | `stair` | some number anywhere in `actual` is the built riser height, 2.8 ÷ 15 = 0.18667 m, within 1e-4 m |
| zone | the zone `room` | any | `room` | some number anywhere in `actual` is the gap's width, 0.1 m, within 1e-4 m |

- **`at_along` is the opening's centre along its wall, from the wall's `a`.** Criterion 1's numbers hold only so: a
  1 m window at 4.0 spans 3.5 to 4.5 m and crosses the junction at 3.54 to 3.66 m, its centre doesn't (so a
  centre-only rule passes it), and the centres that clear every junction and both ends by 0.05 m are 0.55 to 2.99 m
  and 4.21 to 4.85 m, the fix naming the range nearest. At the base the wall builder reads `at_along` as the opening's
  start; the implementation changes that, and criterion 2's fixture is placed by the centre too.
- A junction is where another wall's end meets this wall: `meet` runs from `[3.6, 0]`, on `w`'s centre line, to
  `[3.6, 3]`, 0.12 m thick, so it meets `w` from 3.54 to 3.66 m along.
- **deep_kinds lists the rules and their codes** (Scope) is not a criterion and has no test here.

### The planted programs (the scenario's `planted`, reachable only there)

Both names are *mine*. The implementer adds them to the building module's planted programs (`PLANTED` in
`crates/deep-canvas-scene3d/src/lib.rs`); an unknown name is `bad_input` at the base. Each changes the one thing it
names and nothing else.

| Name | The wrong program | Criterion |
|---|---|---|
| `opening_junction_centre_only` | the `opening.crosses-junction` rule tests only the opening's centre (`at_along`) against each junction widened by 0.05 m; the end rule and everything else stay as shipped | `#1825.afa76d2c` |
| `stair_risers_round_down` | the stair builder takes `floor(rise ÷ 0.18)` risers in place of the shipped count, and builds and answers them (`risers`, the riser height) as shipped would; the riser rule stays as shipped | `#1825.ad1e3fde` |

## Criteria to tests

Every test name starts with its criterion's ID, written literally.

| ID | File (tests) | Fixture | What it asserts | What fails it |
|---|---|---|---|---|
| `#1825.afa76d2c` | `ac1-junction.test.ts` (2) | `w` from `[0, 0]` to `[5.4, 0]`, 0.2 m; `meet` as above; `win`, a window 1 m wide (1.2 m high, sill 0.9 m), child of `w` | at 4.0: an error `opening.crosses-junction` naming `win` and `meet` with the fix "set at between 4.21 and 4.85"; at 4.5: checks. Planted `opening_junction_centre_only`: at 4.0 no `opening.crosses-junction` names `win`, and the same judge fails, its first failure naming `win` | the base (no rule); a centre-only rule; a rule without the 0.05 m spare would give another fix; a refusal that names only the opening; a warning in place of the refusal |
| `#1825.8942284c` | `ac2-end.test.ts` (1) | `w` from `[0, 0]` to `[4, 0]`; `win`, 1 m wide, at 0.52 (edge 0.02 m from `a`) and at 0.55 (edge 0.05 m from `a`) | at 0.52 an error naming `win` with `actual.end: "a"`; at 0.55 checks | the base; a rule that checks only the far end; a strict `>` 0.05 m bound that refuses 0.05 |
| `#1825.ad1e3fde` | `ac3-stair.test.ts` (1) | `stair`, straight, rise 2.8 m, width 0.9 m | shipped (16 risers of 0.175 m): checks. Planted `stair_risers_round_down` (15 risers of 0.18667 m): an error naming `stair` whose `actual` holds 0.18667 | the base (no rule, no plant); a rule that reads the count from the fields rather than what was built |
| `#1825.96b9f9d7` | `ac4-zone.test.ts` (1) | `room`, a zone outlined `[0,0] [4,0] [4,3] [0,3]`, walled on its outline's lines; the south side is two walls, `s1` to x = 1.95 and `s2` from x = 2.05 (gap 0.1 m), or meeting at x = 2 (closed) | open: an error naming `room` whose `actual` holds 0.1; closed: checks | the base; a rule that never looks at walls; one that refuses the closed room |
| `#1825.dfdc92ff` | `ac5-house.test.ts` (1) | two floors on levels `l0` and `l1`: 6 walls below and 7 above (`at.pos` y = 3 m), 22 openings (6 doors 0.9 m, 16 windows 1.2 m) each at least 0.8 m clear of every junction (the meeting wall's face) and end, a zone on each floor bounded by walls, and a straight stair of 3 m rise | the house checks; one process runs `deep_show`, `eval` (frame A), `verdict` on a claim whose one requirement is `{kind: kind_rules}`, `eval` (frame B). The row is PASS with `results` listing `opening.crosses-junction` on each of the 22 openings and some rule on each zone and the stair, every run holding; in frame A each of the 13 walls and 22 openings has a `building.build` node; in frame B no `building.*` node `ran` and every `building.build` node keeps its key | the base (no rule runs on the openings); a check that rebuilds items or moves their keys |

### The rebuild log

The rebuild log is `eval`'s node list (#387): every node with its `operator`, `item`, content `key` and
`run: ran | hit | kept`; a building item's build is its `building.build` node. "Without rebuilding any item" is read
as: in the frame after the check no node of the building module (`building.*`: `building.build`, `building.shade`)
ran again, and every `building.build` node keeps its key. Nodes of other operators are not read: at the base,
`core.lower` runs on every item in every frame, change or not (probed: two `eval`s of the unchanged house answer
`core.lower: ran` 40 times and every `building.*` node `kept`). Rules that build a second, private copy of an item
outside the scheduler would not show in this log; the design's rules read evaluated values (Pack: kind rules), which
this assumes.

## At the base

`BASE-FAILURE.txt` holds each file's run. Every test fails there at an assertion of its own, never at setup or a
timeout: the base builds walls, openings, stairs and zones but runs none of these rules, so no refusal is raised
(AC1, AC2, AC4), the planted names are unknown and the scenario is refused whole as `bad_input` (AC1's second test,
AC3), and the house's `kind_rules` row is INCONCLUSIVE with no `results`. AC5's rebuild half passes at the base, since nothing
there rebuilds on a check (probed separately); the test fails on the rules row before it. The halves that check (4.5, 0.55,
the shipped stair, the closed room) pass at the base; they aren't credited to this issue.
