# Acceptance tests for #275: the logic guide for real-time arena games

Written blind from issue #275 (its opening paragraph, Scope, seven acceptance criteria and Proof line), the four
design sections it links (Logic: work across steps; Body `body@1`: character; Check input: net kinds; Net: lockstep),
the coordinator's surface brief and the base commit `bbd60b896c`. No implementation of #275 existed or was read. The
implementing agent doesn't edit these files; a dispute goes to a blind redraft (AGENTS.md, Proof).

Read for surfaces only: #546's suite (the logic guide's blocks, #532's assembler, `deep-logic`'s bake and budget, the
step ceilings), #532's (`web_runner`, `web_plan`, headless Chrome), #277's (the hub's `logic` call with
`check: "logic.determinism", compare: "web"`), #182's (a character body driven through `deep-physics` `bake`), #280's
and #551's (net.budget and net.rollback through `deep-show` `match`, the app and the web player in one live match, the
reference Macs), #412's (deep_kinds search and read, a gallery folder whose example bytes don't match its hash), a
library fixture's shape (`packs/process-1.0.0/fixtures/steady.json`, `crates/deep-logic/src/fixtures.rs`).

## The surface under test

- deep_kinds through `deep-show run [--planted <name>]`: `search` for the four phrases, `read` of each example by its
  hash (`{example, title, text, source: {file, text}}`), the guide `logic` read in pages, `step_ceilings`, and a
  scenario `gallery` folder.
- The guide's new fenced blocks, each exactly once: `json moves`, `json arena_course` and `json fixture <name>` for
  `arena_controller_course`, `arena_controller_feel`, `paint_stamp_rings`, `arena_match_rounds`, `shot_spread_shots`.
- `deep-logic`: `bake`, `budget` (`fuel_share: 1`), `determinism` (`compare: "same_machine"`), `web_runner`,
  `web_plan`, and the new `fixture` call (`{call: "fixture", fixture, assets}` answering `{ok, kind: "fixture",
  fixture, verdict, failures, determinism}`).
- `deep-show run`: `deep show` of an example's document, then `logic` with `check: "logic.determinism", compare:
  "web"` and the web player's step hashes as `web: {step_hashes: {<item>: [...]}}`; `match` with `check: "net.budget"`
  and `on: ["app", "web"]`, and with `check: "net.rollback"`; the live match of the app's copy and the web player's.
- `deep-physics` `bake` of the guide's course world with the character body `hero`.

Every example is read from deep_kinds and its served source assembled with #532's assembler; a test puts the
assembled program's own sha256 as the item's program, so a planted source runs as served.

### Planted twins (`deep-show run --planted <name>`)

| Name | Criterion | What changes |
|---|---|---|
| `example_controller_climbs_unopened` | 1 | the arena controller's served source opens every wall from step 0 |
| `guide_moves_body_climbs` | 2 | the guide's `json moves` table says the body makes `wall_climb` |
| `example_stamp_row_order` | 4 | the paint stamp's served source claims its cells in row order |
| `example_shots_from_step_seed` | 6 | the shot spread's served source draws each spread from the step's seed |

## Criteria to tests

IDs: `#275.` and the first 8 hex digits of the SHA-256 of each checkbox's text (trimmed, white space collapsed,
`- [ ] ` dropped).

| ID | File (tests) | What it holds | Wrong program it fails |
|---|---|---|---|
| 1 `#275.0dbe179f` | `ac1-controller.test.ts` (2) | The controller's source assembles to its program; its one data asset is the guide's course shapes; `arena_controller_course` and `arena_controller_feel` pass (verdict and same-machine determinism); baked on the course fixture's track its feet stand on the 0.35 m step (350 mm, x 2 to 4 m, on the ground) before any jump, on the 1 m ledge, reach the wall's face before step 300 and its top (3,000 mm) only from step 300, `open` 0 before step 300 and 1 from it; logic.determinism passes on this Mac and, from the web player's bake in headless Chrome, through the hub's `logic` call | `example_controller_climbs_unopened`: its feet reach the wall's top before step 300, and `arena_controller_course` reads FAIL with a first failure naming the fixture, the array and the step |
| 2 `#275.b8c6836b` | `ac2-moves.test.ts` (2) | The course world's body has the controller's capsule (0.3 m, 0.6 m); driven at 2 m/s with a jump before the ledge, then with a jump 3 steps before it lands and 3 steps after it walks off the ledge, hero walks the floor, steps up the 0.35 m step, jumps onto the 1 m ledge, doesn't jump on landing or after the edge, falls by gravity alone, and its lowest point never rises past its step height at the wall; each row's `body` matches that, `controller` is true on every row, rows in the stated order; the wall row says the body doesn't climb | `guide_moves_body_climbs`: a failure names `row wall_climb` |
| 3 `#275.9aed4c9c` | `ac3-stamp-budget.test.ts` (1) | With its share set to 9,216 (every cell) the stamp at the grid's centre spends between 1.2 and 3 times the showpiece class's web ceiling at its rate and under 10,000,000 at the step its entry lands in, ends there, and logic.budget on [app, web] fails with a ceiling failure naming that step, host web and the ceiling; as served it ends later with the same grid, every step under both hosts' ceilings at its rate and the smallest at 60 and 120 Hz, logic.budget passes on [app] and on [app, web] finds nothing, BLOCKED only on web; `paint_stamp_rings` passes | The merge base; the one-step stamp is the criterion's own negative |
| 4 `#275.e1c78a86` | `ac4-stamp-order.test.ts` (2) | At 60 Hz, at 120 Hz and with its entry one step later: claims numbered 1 to N, the claimed cells exactly the disc within its radius, in order of squared distance, then row, then column, cell by cell; no claim before the entry's step; its fixed share each step but the last; the three grids equal | `example_stamp_row_order`: a failure names the first claim out of order and its cell |
| 5 `#275.134c47a8` | `ac5-match-window.test.ts` (2) | The arena match seats two and states a window under 16; `arena_match_rounds` passes; a guide sentence names net.budget and lockstep; net.rollback passes at the stated window; net.budget on [app, web] passes at it, fails one more naming a host and `logic`, and passes window 0 measuring no window; the app's copy and the web player in one live match at the window with held-back messages reach the on-time run's full-state hashes and track | The merge base; window + 1 is the criterion's own negative |
| 6 `#275.b6cc38d7` | `ac6-shots.test.ts` (2) | For eight seeds, seat 1's shot at step 10 or 11, seat 2's at 20 and seat 1's again at 40: each spread (−60 to 60) the same either way, `shots` 2 and 1, and the first spreads not one value for all seeds; `shot_spread_shots` passes | `example_shots_from_step_seed`: a failure names step 11 |
| 7 `#275.1e6a7a8f` | `ac7-search.test.ts` (2) | Each phrase's first hit is its example by title with a sha256 its stored bytes hash to; each served source assembles to its item's program; the arena match holds the net item; in a gallery folder holding the four examples with the controller's bytes changed after its hash, reading it is refused naming its hash with no text while the paint stamp is served | The merge base; the changed bytes are the criterion's own negative |

## Readings

- Timings (criterion 5) count only on a reference Mac (#551's list) at a load below its cores; elsewhere or where
  net.budget doesn't decide, the test reads INCONCLUSIVE, never PASS.
- logic.budget's web part has no timed run yet (#1044): on [app, web] the split stamp passing is no failure and
  BLOCKED with one blocked entry for host web.
- Hosts: this Mac with `/Applications/Google Chrome.app` (or `CHROME_BIN`); `openssl` for the live match.
