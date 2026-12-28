# Acceptance tests for #1471: `ui.radial@1`, a weapon or emote wheel as a pack widget

Written first, from issue #1471 (its Scope, Runs on, five acceptance criteria, Proof, Not in scope and Depends on), the
design sections it links and those they lean on, and the base commit `85e6785c48` ("Merge pull request #5789"), by a
job that never saw an implementation; none existed, and no other worktree, branch or pull request was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one test a criterion, and one planted twin for each of the four behaviour criteria.

## What was read

- The issue (`gh issue view 1471`).
- `docs/technical-design.md` (Dogfooding; tests, proof and taste calls). `docs/canvas-primitives.md`: Time and the
  flick; Pack; Pack: programs; Recipe (its `control` and `logic` steps); Logic `logic@1`; Control; Control: point (its
  closing sentence names `ui.radial@1`); Control: kinds as a registry (replay at 30, 60 and 120 frames a second, the
  keyboard path); Input track. AGENTS.md.
- At the base, only for surfaces: `crates/deep-show` (`main.rs`'s calls, `input.rs`'s events and key routing, `ring.rs`'s
  keyboard focus, `points.rs`'s point control, `track_call.rs`, `packs.rs`), `crates/deep-canvas-input` (`point.rs`,
  `session.rs`'s choice `keys`), `crates/deep-canvas/src/document/packs.rs` (`PACK_KEYS` with `programs`, recipe input
  types with `records`) and `packs/step_ops.rs` (`control` and `logic` steps); how first-party packs sit under `packs/`;
  the suites `413/` (pack programs, the `logic` call), `540/` (the point control's events), `541/` and `308/` (one
  input-track hash at several rates), `1051/` and `535/` (a taste call: `TASTE.json` and screenshots from `eval`).

Every expected value comes from the issue and the design; no other suite's expected values stand in for them.

## The base, not run

This job did not build or run anything (the brief's machine rules: no cargo, no `deep-show`, no vitest on this
machine). The base run is the implementing session's. At the base there is no `packs/ui-1.0.0`, so **every test fails
at its first assertion**, `packOnDisk()`'s "the first-party pack deepbuild/ui@1.0.0 is in the checkout at
packs/ui-1.0.0/pack.json", before it runs `deep-show`.

Checked here: `npx tsc -p tests/acceptance/1471/tsconfig.json`, `node scripts/comment-ratchet.mjs`,
`node scripts/wait-ratchet.mjs`, `node scripts/repo-rules.mjs` and `node scripts/public-text.mjs` (none names these
files).

## Run them

```sh
npm ci                     # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  npx vitest run --root tests/acceptance/1471 --testTimeout=1800000 --no-file-parallelism
npx tsc -p tests/acceptance/1471/tsconfig.json
```

Each file builds `deep-show` once in `beforeAll` (`cargo build --locked --bin deep-show`, default features, honoring
`CARGO_TARGET_DIR`) and copies it to a temporary folder. Evidence stores are temporary and deleted. The one output kept
is criterion 5's two screenshots in `target/acceptance/1471/`. Node built-ins and vitest only; no process is started but
`cargo` and `deep-show`, each waited for. `lane.json` runs the folder alone (it builds a binary out of `target/`); nothing
in it is timed. The suite makes seven `deep-show run` calls in all, none longer than a few hundred logic steps.

## The surface under test

The issue names a pack widget over a `choice` and a `point`, its options, radius and dead zone, its keys, a replay at
three frame rates and a fixture document, but no pack name, folder, step, array or call. **Every name below that the
issue or the design doesn't give is this job's choice, the smallest the criteria need; the implementer builds exactly
these, or a dispute goes to a blind redraft.**

### The pack

- **A first-party pack in `packs/ui-1.0.0/`**, installed as `packs: [{id: "deepbuild/ui", dir: "packs/ui-1.0.0"}]`;
  `pack.json` has `name: "ui"`, `version: "1.0.0"`, the recipe `ui.radial@1` under `recipes`, and at least one entry
  under `programs` (Pack: programs: the program's asset, reads, writes, budget and fixtures). The `packs` call must read
  its row `state: "installed"`, so its programs' fixtures pass at pack check.
- **The widget**, `kind: "ui.radial@1"`, a recipe used as an item (Recipe: "Used as an item"). Each test's document
  holds one instance, ID `wheel`, `at: {pos: [cx, cy, 0]}` (the wheel's centre, in page units), and one input:
  **`options`**, a `records` list of 1 to 8 rows `{label}`. Its steps, with these IDs:
  - **`point`**: a `control` step making a `point` control (Control: point), so its derived control is `wheel.point`.
  - **`choice`**: a `control` step making a `choice` control whose `keys` bind `1` to the first option, `2` to the
    second, and so on to the count, so its derived control is `wheel.choice`.
  - **`brain`**: a `logic` step running the pack's program, reading `point` and `choice`, writing **`picked`** (`i32`,
    count 1): the index in `options` of the option last picked, from 0, or **−1** before any pick. It reads as
    `wheel.brain.picked`.
  - Whatever marks draw the wheel are the implementer's.
- **Places.** Option 1 sits at W, 2 at E, 3 at S, 4 at N (the issue's fill order), then **5 at NE, 6 at SE, 7 at SW and
  8 at NW** (this job's order for the diagonals). The suite's documents label the options by their places: `W, E, S, N,
  NE, SE, SW, NW`, the first 4 for a 4-option wheel.
- **Bearings** are measured clockwise from N on screen, with y pointing down: a pointer at bearing θ and distance d from
  the centre is at `(cx + d sin θ, cy − d cos θ)`.
- **What picks.** A click (a press and a release at one place, 1/120 s apart) past the dead zone picks the option its
  bearing falls to, by the issue's rule; a click within 12 px picks nothing. A digit key picks its option. The suite
  only reads `picked`; how the program decides, and when the wheel closes, is the implementer's, inside the issue's
  rules. Each criterion 1 to 3 probe has a fresh wheel in a document of its own, so no probe depends on what an earlier
  pick or close does.
- **The fixture document**: `packs/ui-1.0.0/fixtures/radial.json`, a whole document naming `deepbuild/ui@1.0.0` in its
  `packs`, with a `size`, a transport at least 0.5 s long, and an item `wheel` of kind `ui.radial@1` with 8 `options`.
  Criterion 5 draws it as it is and with `wheel`'s `options` cut to its first four.

### The suite's documents

A `figure` of 400 × 400 page units, an orthographic camera on the page's centre with a view width of 400, in a panel
whose rect is `[0, 0, 400, 400]`, so a panel pixel is a page unit. The wheel's centre is (200, 200), so its 100 px
radius stays in the view and the centre never needs clamping. The transport is 4 s at 60 frames a second; the documents
require the `input` and `logic` modules.

### `deep-show run` (one scenario in, `{ok, replies}` out)

The scenario carries `clock: {refresh_hz, lead: 2 ms, check: 0.5 ms}`, `display: [1600, 900]`, one panel per document,
and the pack.

| Call | What the tests send | What they read |
|---|---|---|
| `packs` | | the `deepbuild/ui` 1.0.0 row's `state` |
| `deep_show` | the agent's `{session, doc, document, include: ["issues"]}` | `outcome: "presented"`, no error issue |
| `input`, pointer | `{panel, event: {type: "down" \| "move" \| "up", pos: [x, y], button: "primary"}}` (#540) | nothing; the entries are read from `logic` and `track` |
| `input`, key | `{panel, event: {type: "key", key: "1", code: "Digit1", phase: "down"}}`, then `phase: "up"` | nothing |
| `logic` | `{doc, steps}` | the last step's `arrays["wheel.brain.picked"]`; `track`: each entry's `control` and `value.phase` |
| `track` | `{doc}` | `hash`, and `track`'s entries |
| `eval` | `{doc, t: 0.5 s, pixels: true}` | `outcome: "evaluated"`, `snapshots[0].sha256`, the PNG in the evidence store |

A key is sent to its panel with no press before it in that scenario, so it reaches that panel (the router: with no
keyboard focus a key goes to the panel named).

## Criteria to tests

| ID | File | What it asserts |
|---|---|---|
| `#1471.a4436e0c` | `ac1-angles.test.ts` | Three fresh wheels, each clicked 80 px out: 4 options at bearing 40° picks N (3), at 50° E (1); 8 options at 40° NE (4). Each track holds the click's press and release on `wheel.point`. |
| `#1471.71d16221` | `ac2-dead-zone.test.ts` | Four 8-option wheels clicked 10 px out at 0°, 40° and 135° and 6 px out at 270°: `picked` stays −1, though each track holds the click's press and release; a fifth clicked 24 px out at 0° picks N (3), so the probe is live. |
| `#1471.f27e94f3` | `ac3-digits.test.ts` | Twelve fresh wheels, no pointer event in the run: on a 4-option wheel the keys 1 to 4, on an 8-option wheel 1 to 8, one key each; `picked` reads the key minus 1, the track holds one `wheel.choice` entry and none of `wheel.point`. |
| `#1471.69c289bd` | `ac4-replay.test.ts` | One session on an 8-option wheel recorded with the clock at 30, 60 and 120 Hz: a press 40 px out at 250°, the pointer moved once a display frame along a curve sweeping 510° clockwise as it goes out to 80 px, a release 80 px out at 40°, all within 0.5 to 0.9 s; the key 3 at 1.2 s; a click 80 px out at 180° at 1.5 s. Each track holds two presses and two releases of `wheel.point` and an entry of `wheel.choice`, something was picked, the picks agree, and **the three `track` hashes are one**. |
| `#1471.91ff50e6` | `ac5-shown.test.ts` | The taste call, below. |

## Planted twins (`twins.json`)

Each is a replacement of the pack's own files (`twins/<name>/packs/ui-1.0.0/…`), laid over the change, that changes one
thing; its programs' fixtures may change with it so the pack still installs.

| Name | Criterion | The wrong program | The test fails |
|---|---|---|---|
| `radial_fills_clockwise` | `#1471.a4436e0c` | the program places option i at bearing 45° × i clockwise from N (option 1 at N, 2 at NE, …) and picks the option nearest the pointer's bearing | 4 options at 40° reads 1 (its NE), not 3 |
| `radial_no_dead_zone` | `#1471.71d16221` | the program picks by bearing at any distance from the centre | 10 px at 0° reads 3, not −1 |
| `radial_digits_by_place` | `#1471.f27e94f3` | the choice's keys bind digit k to the k-th place clockwise from N among the wheel's options, not to the k-th option | key 1 on the 4-option wheel reads 3 (N), not 0 |
| `radial_point_drag_path` | `#1471.69c289bd` | the recipe's `point` step makes its point control with `drag: "path"`, nothing else changed, so the pointer's moves write entries whose number and places follow the frames the host delivered | the three hashes differ (the curve's chords differ by several px between 12 and 48 samples) |

Criterion 5 has no twin: it judges no program, and fails at the base on the missing pack.

## The taste call (criterion 5)

`ac5-shown.test.ts` installs the pack, presents the fixture document twice (as it is, and with its first four options)
in panels the document's `size`, evaluates each at 0.5 s with `pixels: true`, and takes each snapshot's PNG from the
evidence store as it is. The two must differ. It writes them to **`target/acceptance/1471/radial-4.png` and
`radial-8.png`** and prints their SHA-256s. The implementing session attaches them to the PR and shows them in the
session; no test can see that.

Then it reads **`tests/acceptance/1471/TASTE.json`**, which this job doesn't write: the person who makes the call, or
the agent they delegate it to, records it there:

```json
{
  "issue": 1471,
  "criterion": "#1471.91ff50e6",
  "verdict": "looks_right",
  "who": "…",
  "when": "2026-12-15T12:00:00Z",
  "screenshots": { "radial-4.png": "<sha256>", "radial-8.png": "<sha256>" },
  "note": "…"
}
```

No file, or a call recorded on other bytes than this run's, is **INCONCLUSIVE** (`expect.fail("INCONCLUSIVE: …")`), never
a pass; `looks_wrong` fails, quoting its note; `looks_right` on exactly these two files passes. Nothing here judges a
picture, and no other test reads one.

## Readings

- **"A pointer at 40° from N"**: a click 80 px from the centre at bearing 40° clockwise from N. 80 px is inside the
  100 px radius; 5° from each boundary, the probe holds under any rounding of the pointer to a whole pixel or a cell.
- **"Within 12 px"**: 10 px and 6 px, so a pixel's rounding can't carry it past 12.
- **"Each option picks by its digit key"**: every option of a 4-option and of an 8-option wheel, the digits on the
  number row (`key: "1"` … `"8"`).
- **"A session replayed at 30, 60 and 120 fps"**: the same session recorded three times with the scope's display clock
  at 30, 60 and 120 Hz, the pointer's moves sampled once a frame at that rate, as a host delivers them; presses,
  releases and keys at times on all three grids. "One input-track hash" is the `track` call's `hash`, equal in all three.
- **"Picks"** is `wheel.brain.picked` at the last step of a `logic` run well past the gesture.

## Not tested

Esc closing the wheel; a press in the dead zone closing it; hold and flick as its own rule (ac4's session flicks, but
only its hash is judged); the centre clamping into the view; options 5 to 7 and the band between 22.5° and 45° with an
adjacent eighth option on those counts; the radius; the program's hash and fixtures except through the `packs` row's
`installed`; the web player. The Proof line's "program hash" and "replay hashes" are printed by nothing here beyond
ac4's failure message.
