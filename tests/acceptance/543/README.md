# Acceptance tests for #543: game input: camera goto and edge pan, mouse look, and the control kinds sealed and listed

Written first, blind, from issue #543 (its opening paragraph, its Scope, its Fields with their "It can never" line,
its nine acceptance criteria, its Proof line and its Oracle line), the parent #187 and the epic #219 for what the
sibling parts own, the issues it depends on (#540, #541, #542, #200), #308, #207 and #64 for the words it names, the
five design sections the issue links and those they lean on, and base commit `e98333d0d`, by a job that never saw an
implementation; none existed, and no other worktree, branch, pull request or session was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean:
one file per criterion, each test's name starting `AC<n> #543.<id>`, each file quoting its criterion in full in the
string its tests' names are made from. The Oracle line says no upstream test checks these criteria, so there is no
oracle folder.

**The base run.** No file has run under a throttle grant: the base build ended 1 h 54 min into the job and the first
grant asked for after it had not come when the suite was handed over. What ran instead, once, outside the throttle
(`BASE-FAILURE.txt`): eight of the nine files from a copy whose helpers take the base build's `deep-show` and
`deep-input` without calling cargo and whose two programs are encoded by hand. All 23 of their tests fail there, each
at an assertion or at a refusal the base gives because the behaviour is missing, in 33 s. `ac02`, whose builds need
cargo, has not run.

**Disclosure.** The base build made for this job had not ended when the tests were written, so call shapes were
probed with the `deep-show` binary the checkout's `target/debug/` already held when the job began (older than the
base build; this job can't tell its commit), copied to the job's scratch folder and run one scenario at a time,
outside the throttle. A throwaway stand-in for the change, a script in front of that binary that answered
`pointer_lock`, `motion`, the lock's releases, the look entries and the camera's moves, with a switch for each of
five planted faults, was run under copies of `ac01`, `ac03`, `ac04`, `ac05` and `ac08` in the scratch folder: the
tagged tests passed on it, but for the logic's read in `ac03`, and failed on each fault with the message the Wrong
programs table gives. It never stood for `deep-input`, the builds without logic, the timings or the pictures. The
stand-in, the copies and the binary's copy were deleted before delivery. `node scripts/repo-rules.mjs` was run with
no cargo on PATH, so its three cargo lines did not run.

## Where the issue and the design part

- **A point control's class.** Control: point says `kind: point` is class document; the linked goto section speaks of
  "a new entry on the named point control"; criterion 1 says the jump adds no entry to the input track and changes no
  golden. A document-class minimap would put its press and release on the track and in the goldens, which the
  criterion forbids, and the base's core already asks that `goto.to` name "a point control of class viewer"
  (`crates/deep-canvas/src/draw.rs`). So the fixture's minimap is a point control of class `viewer`, and the criterion
  is held to every entry: the track's entries and hash are the same before and after the click, the key and the pan.
- **A document's class.** The design's "document of class figure, data view or core view" is the budget class table's
  (The cost model): at the base a document names it in `budget.class` (`core_view`, `data_view`, `figure`,
  `work_product`, `showpiece`, `export`; `crates/deep-canvas/src/budget.rs`). Every look fixture names its class; what
  a document that names none is, is asked by no test.
- **The first motion.** Criterion 8 and the Scope's last line are not in the design sections: the tests take them from
  the issue alone, and criterion 3's two motions come after a first motion of (0, 0) px, so criterion 3 reads the
  same whether or not the router drops it.
- **`lock_end` and `raw`** (Control: actions: held actions and fine sticks) are not this issue's: no fixture declares
  `lock_end`, and a look entry's `raw` is read by no test.
- **Thirteen entries.** The design's list of control kinds holds fourteen, `device` among them, which is #207's and
  open; criterion 6's 13 are the base's nine and the four this task adds.

## What was read

- The issue as saved (`issue-543.md`, its body byte for byte for the IDs), #187, #219, #540, #541, #542, #200, #539,
  #308, #207 and #64 as saved; no live issue, pull request or other checkout.
- `docs/technical-design.md`: Camera and overlay. `docs/canvas-primitives.md`: Control; Control: point; Control:
  actions, key repeat and gamepads; Control: actions: held actions and fine sticks; Control: kinds as a registry;
  Input router, focus and gesture serial; Seam and backend; Camera `camera@1` and its goto and edge pan; Scope and
  input classes; The cost model (budget classes); Registry and seal: registries. AGENTS.md, CONTRIBUTING.md.
- At the base, for call shapes and conventions only: `crates/deep-canvas` (`session.rs`, `draw.rs`, `camera.rs`,
  `scope.rs`, `budget.rs`); `crates/deep-canvas-input` (`session.rs`'s ops, `KINDS` and planted names, `kit.rs`,
  `module.rs`, `point.rs`, `actions.rs`); `crates/deep-input`; `crates/deep-show` (`main.rs`'s calls, features and
  start plants, `input.rs`, `input/actions.rs`, `points.rs`, `played.rs`, `ring.rs`'s `route`, `placement.rs`'s
  reports, caps and card states, `present.rs`'s `card`, `track_call.rs`, `kinds/replies.rs`, `twins.rs`);
  `crates/deep-gpu-layer/src/host.rs` (#382's host kinds); `crates/deep-logic` (write types); `scripts/benchmark.mjs`'s
  exports and `scripts/lanes-lists.mjs`'s lane files; the suites `541/` (today's form), `539/`, `540/`, `542/`,
  `308/`, `400/`, `538/`, `228/` and `372/`.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and arithmetic on
them (Derivations).

## What the base already does, which these tests don't credit

- **The core's session** (`deep-canvas session`, #372) already eases a `camera.goto` to a viewer point control's
  entry given as a `control` op's value, by its `map` and `ease`, cuts it with `reduced_motion`, refuses an array
  path with `module_missing`, and pans at the edge from a `hover` op, inside the pan bounds, with no entry on its
  track. No test here drives that binary. What #543 adds is held through the app: a click the input module resolves
  to the minimap's cell, a key, the array as logic gives it, and the pointer resting in a panel.
- **`deep-show`** presents a document whose controls carry `verb: camera.goto` or whose camera carries
  `user.pan.edge` and moves no camera for either; a viewer-class control's entry changes nothing. It reads no `look`,
  takes no `motion` event (`bad_input`), holds no pointer lock (`window_caps` declares `pointer_lock: false`), and
  routes a press in a panel to that panel's keyboard focus. Esc in a context that binds it writes the action's entry
  (#541). The question card presents and arms from the scenario's `card` (#327, #400); `ask`, `activate`, `track`,
  `read`, `revisions`, `eval`, `scope`, `registries`, `deep_kinds` and `deep-show screen` exist.
- **`control@1`** holds nine entries (slider, toggle, choice, stages, transport, drag_along, turn, press, hover) with
  a kit of five parts; `--planted input_drag_along_recompute` and `input_tool_stamps_you` are refused at the seal.
  The build with `test-leave-out-logic` seals; `test-data-reads-logic-array` is #538's planted data module.
- **`deep-input`** plays key, pad, scroll and pointer ops at a frame rate and counts `input_work`; it has no `look`
  op.
- **A scenario the base can't read** (an event type or a call it doesn't know) is answered whole as `{"ok": false,
  "code": "bad_input"}` with exit 0, and a `--planted` name it doesn't know the same way with exit 2. So on the base
  every scenario that holds a `motion` event or a `pointer_lock` call fails where the test reads the answer.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/543 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=600000 [file]
node node_modules/typescript/bin/tsc -p tests/acceptance/543/tsconfig.json
```

Each file builds the binaries it drives once, in `beforeAll`, and copies them into a temporary folder, since a second
feature set rebuilds `deep-show` in place:

| Build | Command | Files |
|---|---|---|
| the app | `cargo build --locked --bin deep-show` | all but `ac02` |
| the input module's proof binary | `cargo build --locked --bin deep-input` | `ac03`, `ac07` |
| the app without logic | `cargo build --locked --bin deep-show --features test-leave-out-logic` | `ac02` |
| the app without logic, with the planted actions operator | `cargo build --locked --bin deep-show --features test-leave-out-logic,test-actions-reads-logic-array` | `ac02` (only once the manifest declares the feature) |
| the app, release | `cargo build --locked --release --bin deep-show` | `ac07`, only on a reference Mac at rest |
| #544's assembler | `cargo build --locked` in a copy of `tests/acceptance/544/wat` outside the checkout, into `target/acceptance-543-wat/` | `ac01`, `ac03`, `ac04`, `ac05`, `ac07`, `ac08`, `ac09` |

The assembler is built from a copy whose lock file leaves out the `[[patch.unused]]` rows, as #541's helpers do: at
this base the repository's patch table has moved past the assembler's lock.

**Safety.** Evidence stores and the binaries are temporary folders under the system's, named `deep-543-*`, removed
after each test or file. `ac09` writes its pictures into `target/acceptance/543/`. HOME is neither read nor written;
every message prints the checkout as `<checkout>`, the temporary folder as `<tmp>` and the home folder as `~`. What
is started: `cargo`, the assembler, `deep-show` and `deep-input`, each a child of the test that ends with its own
answer or is stopped by its PID at its time limit; nothing is stopped by name or port. No network; no model call.

**Lints.** The files hold no comment and no timer. The studied-names check prints nothing for this folder,
`node scripts/repo-rules.mjs` prints no `secrets:` finding, and `comment-ratchet.mjs`, `wait-ratchet.mjs`,
`public-text.mjs`, `glossary-lint.mjs`, `plant-lint.mjs` and `alone-lint.mjs` name no file of it.

**Times.** With the binaries built, each file but two takes 6 to 9 s at the base. `ac07`'s debug reading builds the
4,097 × 4,097 plate, which alone took 158 s at a load of 40 in a probe of the base's point control; `ac09` takes
nineteen pictures at about 4 s each once its facts pass. Neither was run past its first failing assertion here.

## The surface under test

The issue names fields, entries, read-region bytes, hashes, refusals, a registry's count and planted programs, and
almost no call. Two existing surfaces carry them, as the sibling suites drive them. **Every name marked *(chosen)* is
this job's, the smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind
redraft.** Times are flicks (705,600,000 a second; a 60 Hz step is 11,760,000).

| Surface | Stands for | Criteria |
|---|---|---|
| `deep-show run` (one JSON scenario in, `{"ok": true, "replies": [...]}` out) and `deep-show screen` (#1162) | the app: its router, the input seam's test backend (its `input` events), the camera session, the check, the seal, the logic module, the window | 1, 2, 3, 4, 5, 6, 8, 9; the timings of 7 |
| `deep-input input` (#308: a session of the input module per line, played at a frame rate) | the input module alone: a look's rounding and step sums at any frame rate, its work per frame | the frame rates of 3; the count of 7 |

Every scenario opens the app on one display of 1512 × 982 points at 2× with a window of that size, the reference
window, a 120 Hz clock (`lead` 2 ms, `check` 0.5 ms), and its documents each in a panel of its own.

### "Through the input seam's test backend"

The platform backends come with #207. Here the test backend is `deep-show run`'s `input` events, as #541's and #542's
suites read them: the only input the app's router takes there. These events stand for it:

| The backend reports | Event or call | New or existing |
|---|---|---|
| a press in the view, and its release | `{type: "down" \| "up", pos, button: "primary"}` | existing (#383, #540) |
| the mouse's relative motion | `{type: "motion", delta: [dx, dy]}`: px, +x right and +y down, with no position; it writes nothing unless the pointer is locked to a look control of that panel's document | **new** *(chosen)* |
| Esc, a key | `{type: "key", code, key, phase: "down"}` | existing (#541) |
| a press posted by another process, which holds no gesture serial | the press with `source: "synthetic"` | existing (#549) |
| keyboard focus moving to another panel | a press delivered to the other panel: `{call: "input", panel: "p2", event: {type: "down", …}}` | existing: the base's router gives a press's panel the keyboard focus |
| the window losing activation | `{call: "activate", window: null}` | existing (#140) |
| the question card presenting | the scenario's `card: {ask, question, options, size, at}` | existing (#327, #400) |
| an ask | `{call: "ask", panel, session, words, pointer}`: your words from the panel's ask box about a place in it | existing (#384) |
| the pointer resting at a place, no button held | `{type: "move", pos}` | existing |

While a lock is held the backend reports the pointer at the locked view's centre: an event to the locked panel is
read there whatever `pos` it carries.

### `deep-show run`

| Call or field | What the tests send | What they read | New or existing |
|---|---|---|---|
| scenario `reduced_motion` | `true`: the viewer's reduced-motion setting as the display seam's test backend reports it; false without it | | **new** *(chosen)* |
| scenario `docs.<doc>.inside` | `"return_card"`: the panel shows the document inside another, as a return card shows it (#382's host kind) | | **new** *(chosen; the base's app has no way to show a document inside another: #382's `host` call draws one through the GPU layer and takes no input)* |
| `deep_show` | `{session, doc, document, include: ["issues"], at}` | `outcome`, `issues`; for a look in a figure, a data view or a core view `outcome: "refused"` with an error whose JSON names the control and `look` | existing (#393); the refusal new |
| `input` | the events above; with `timings: true` *(chosen)* the reply holds `timings` | `appended` (#504), `serial`, `state.focus`; `timings.point_ns`, `timings.pick_ns`, `timings.focus_ns` | existing; `timings` **new** *(chosen)* |
| `pointer_lock` | `{call: "pointer_lock", at}` | `held`: `null`, or `{panel, control}` for the lock the router holds at `at`; `transcript`: every lock and release so far, in order, each `{t, event: "lock" \| "release", panel, control, cause, serial}`. A lock's `cause` is `"press"`, its `t` the press's flick and its `serial` the press's. A release's `cause` is one of `"esc"`, `"focus"`, `"activation"`, `"card"`, `"ask"`, and its `t` is no later than the flick of what caused it (the card's: its first frame) | **new** *(chosen)* |
| `scope` | `{panel, at}` | `state.camera.target`, `state.camera.view_width`: the camera as the session holds it at `at`, a goto's ease and an edge pan included | existing (#383); the moves new |
| `track` | `{doc, at}` | `track`, `hash` | existing |
| `read`, `revisions` | `{doc}` | `hash`; `revisions` | existing (#504) |
| `eval` | `{doc, t, pixels: true}` | `snapshots[0].sha256`: the document's own frame, the frame a golden records (#542's reading) | existing (#387) |
| `logic` | `{doc, steps, timings?: true}` | `steps[].arrays`; with `timings` *(chosen)* each step's `fill_ns` | existing (#539); `fill_ns` **new** *(chosen)* |
| `card` | `{at}` | `card.states`: `presented` at its first frame, then `armed` | existing (#327, #400) |
| `windows` | `{at}` | the main window's ID, for `activate` | existing (#400) |
| `registry`, `registries` | | `modules`; the registry `control@1`, its `kit` parts and each entry's `name` and `kit` result | existing (#200, #308) |
| `deep_kinds` | `{op: "list", registry: "control@1", cursor?}`, page by page | each entry of `control@1` | existing (#412); the four entries new |
| `deep-show run --planted input_point_no_keyboard` | a startup | the seal's refusal line | form existing (#308); the name **new** *(chosen)* |
| `deep-show screen` | the scenario with `out`, `t`, `scale` | the window's PNG | existing (#1162) |

**An entry** as `appended` and `track` list it: `{t, seq, control, value, writer: "you", serial}`. A look's `value` is
`{dx, dy}`, integers in 1/16 px *(the JSON form chosen; the design gives the fields)*; another field, such as the
design's `raw`, is not read. A look entry is stamped at the step its motions were stamped on, or one step later, as
#541's entries are; it is written by the time that step is over, so the tests read it from `track` and never from a
motion's own `appended`.

**The read region** (Control: actions; Logic `logic@1`): a look reaches a logic item as `u32 2`, `u32 0`, `i32 dx`,
`i32 dy` in the control's slot (`u32` count, 4 zero bytes, then each entry as `u32` player, 4 zero bytes and the
16 B). An entry stamped at step k is read by step k, k + 1 or k + 2.

**Timings** *(chosen)*: with `timings: true` the reply of the input that appends a point control's entry holds
`timings.point_ns`, the time that point took to resolve; the reply of the input that appends a pick's entry (at the
base, the click's release) holds `timings.pick_ns`, the time the pick took; the reply of a key that moves the rows'
focus holds `timings.focus_ns`; and a logic step holds `fill_ns`, the time it took to lay that step's entries out in
its items' read regions. Each is measured in the binary around that work alone, in nanoseconds, above 0 when the
work ran.

**`deep_kinds`' entries** hold, for each control kind, `value.value` (the kind's value fields, by name) and
`value.read_region: {bytes, layout}` (its read-region form: the bytes of one entry and its layout's digest), as the
registry's entry schema gives them (Control: kinds as a registry) and as the base lists its nine.

### `deep-input`

| Call | Meaning | New or existing |
|---|---|---|
| `{op: "look", delta: [dx, dy], t}` | one motion, in px, that the router delivers to the document's look control while the pointer is locked to it; the lock, its releases and the dropped first motion are the router's and are not played here | **new** *(chosen)* |
| `{op: "advance", t}` | #308's: `frames`, `input_work`, `appended`. `input_work` counts the units of work the input module does in the frames played, the new controls' among them: a frame that writes a step's look entry does at least one *(chosen)* | existing; a look's work **new** |

The answer is #308's `{ok, hash, track, results}`. The session's `fps` changes no entry.

## Fixtures

`fixtures.ts`. Programs are WebAssembly text assembled at test time, `reads_at` 0 and `writes_at` 16,384.

| Fixture | What it holds |
|---|---|
| The 2D map (`ac01`, `ac09`) | A figure of 240 × 120 u under an orthographic camera at (110, 80) with view width 60 and `user.pan: {bounds: content, margin: 0, edge: {margin: 8, rate: 0.5}}`, in a 480 × 240 px panel (8 px a u); `ground`, a rectangle over the whole page, so the pan bounds are x 0 to 240 and y 0 to 120; `mini`, a mark set of 1,024 rows on a square grid of 32 × 32 cells of 1 u whose cell (0, 0) is centred on (100.5, 60.5); `minimap`, a point control of class viewer on `mini`; `jump`, a viewer press control with `verb: camera.goto`, `goto: {to: "minimap", map: {origin: [0, 0], cell: 2}}` and no `ease`; `mark`, a document-class toggle whose one entry gives the track a hash. With `base`: the logic item `base` whose `pos` (a vec2) is (150, 30) through step 119 and (64, 100) from step 120, and `home`, a viewer press control with `goto: {to: "base.pos"}` and `keys: {h: 1}` |
| The look piece (`ac03`, `ac04`, `ac05`, `ac08`, `ac09`) | A 3D scene of budget class `work_product` (or the class a test names): a perspective camera at (0, 2, 6) looking at (0, 1, 0), a plate, `moves`, an actions control with `north` (W) and `close` (Esc) in one context and `look: {buttons: ["primary"]}`, and the 60 Hz logic item `rules`, which copies the slot's count and its first entry's four words into `count` and `first`. With `aim`: a point control on the plane y = 0 |
| The contexts document (`ac02`) | #541's control: `walk` (W: north, I: inventory) and `menu` (W: up, Esc: close), with `context: "rules.mode"` or without `context`; no logic item in either, since a logic item is itself refused in the build without logic |
| The plain document (`ac07`) | a slider and a toggle; and its twin with only the look control and the 60 Hz item `rules`, never run by `deep-input` |
| The plate, the rows, the text (`ac07`) | a terrain plate of 4,097 × 4,097 samples at 1 m under a point control; a mark set of 10,000 rows on a 100 × 100 grid under a pick control with `focus: {}`; a text control of `max_bytes` 16,384 read by `rules` |

## Derivations

- Criterion 1: origin + (cx + 0.5, cy + 0.5) × cell = (0 + 10.5 × 2, 0 + 20.5 × 2) = (21, 41). Minimap cell (10, 20)
  is centred on page (110.5, 80.5), panel px (244, 124). Rate 0.5 × view width 60 u × 2.0 s = 60 u, one view width:
  (170, 80); after 6 s an unbounded pan would be at x 290, past the bound 240.
- Criterion 3: 3.5 px is 56 sixteenths and 0.5 px is 8: 64; −1.25 px is −20 and 0 is 0: −20. Rounding the step's sum
  (4, −1.25) px to whole px gives (4, −1) px, (64, −16).
- Criterion 8: (812 + 1, −340 + 0) × 16 = (13,008, −5,440); with the first dropped, (1, 0) px is (16, 0).
- Criterion 5: the camera's axis is (0 − 0, 1 − 2, 0 − 6) ÷ √37.

Each test checks its own arithmetic against the criterion's numbers before it asks the program.

## Criteria to tests

A criterion's ID is `#543.` and the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed,
from the issue's body as saved. Each file's `criterion(n, text)` hashes the text it quotes and throws when it isn't
the issue's. Test count: 5 + 2 + 2 + 5 + 3 + 3 + 2 + 2 + 1 = 25.

| ID | File (tests) | What it asserts, and the wrong programs it fails |
|---|---|---|
| AC1 `#543.21a4f8a2` | `ac01-goto-edge-pan.test.ts` (5) | (1) A click on minimap cell (10, 20): the target is strictly between (110, 80) and (21, 41) at 0.1, 0.2 and 0.3 s, nearer each time, the view width kept, and is (21, 41) at 0.4 s and at 1 s. (2) `h` at step 180: the target is (64, 100), the point `base.pos` holds then, not (150, 30). (3) The pointer at (476, 120): after 1.0 s the target is (140, 80), after 2.0 s (170, 80), after 6 s and 10 s (240, 80); in a run of its own each, with the window inactive and with the middle button held at the edge, 2.0 s move nothing, and once that ends and the pointer is moved to the edge again 2.0 s pan one view width. (4) After the click, the key and the pan moved the camera: no input appended an entry, the track's entries and hash, `read`'s hash, the one revision and the golden's frame are as before. (5) With `reduced_motion`, one step after the click the target is (21, 41). Fails: the base; a camera that never moves; a jump to the cell under the click; an ease of another length; an array read at step 0; a pan by frames; a pan past the bounds; a goto on the track |
| AC2 `#543.a50a59a6` | `ac02-without-logic.test.ts` (2) | (1) The build with `test-leave-out-logic`: `registry` lists input and not logic; `control@1` holds all 13 kinds; the document with `context: "rules.mode"` is refused with an error `module_missing` naming logic; the same document without `context` is presented and W writes `{action: 0, repeat: 0}`. (2) The planted build's startup is the seal's refusal, naming the input module and a logic array. Fails: the base; the four kinds registered only where logic is; a context read that waits for a press |
| AC3 `#543.0c2a96d4` | `ac03-mouse-look.test.ts` (2) | (1) The press and its release append nothing; `pointer_lock` holds `moves` in p1, with one lock by the press, at its flick with its serial; after a first motion of (0, 0), (3.5, −1.25) and (0.5, 0) px inside step 300 leave one entry on the track, the look (64, −20), yours with a serial, stamped at step 300 or 301; one logic step between 300 and 302 reads `[2, 0, 64, −20]`. (2) `deep-input` at 30, 60 and 120 frames a second: looks (64, −20), (20, 8) and (−32, 12) at steps 300, 302 and 303, the same entries and one hash. Fails: the base; no lock; a sum rounded to whole px; a motion rounded after the sum; a sum by frame |
| AC4 `#543.b5de2937` | `ac04-release.test.ts` (5) | Each after a lock whose motion (1, 0) px wrote (16, 0). (1) Esc, which wrote `close` before the lock, appends nothing while locked and releases with cause `esc`; two motions then write nothing; the next press locks and (3, 0) px writes (48, 0). (2) The card created at step 240: a release with cause `card` no later than its first frame, a motion at step 300 writes nothing, and its states equal those of the same card with no lock. (3) A press in p2: a release with cause `focus`, then as (1). (4) `activate` with no window, and `ask`: releases with causes `activation` and `ask`. (5) A synthetic press: no lock, an empty transcript, no look; the hardware press after it locks. Fails: the base; Esc reaching the action; a lock kept under the card; a lock kept after focus moves; a synthetic press that locks |
| AC5 `#543.b63c2d1d` | `ac05-look-classes.test.ts` (3) | (1) The look piece of class `figure`, `data_view` and `core_view`: refused, an error naming `moves` and `look`; of class `work_product`: presented, and its press locks. (2) Shown with `inside: "return_card"`: no lock, an empty transcript, no look; on its own: locked, and (1, 0) px writes (16, 0). (3) With `aim`: the press that locks appends nothing; the next press, sent at (20, 20) px, appends one entry of `aim` whose ray's direction is within 1e-9 of the axis and whose origin is within 1e-9 m of the axis through the eye. Fails: the base; a check that allows look in every class; a lock inside another document; a ray through the press's own position |
| AC6 `#543.9e3ef31a` | `ac06-kinds-sealed.test.ts` (3) | (1) `control@1` holds exactly the 13 kinds, and point, actions, text and scroll each pass every part of the registry's kit. (2) `deep_kinds` lists the four with their value fields (a point's `phase`, `button` and `ray`; an action's `action`, `repeat`, `dx` and `dy`) and their read-region forms: 248 B, 16 B and 8 B for point, actions and scroll, and a text's, each with its layout. (3) Without the plant, point passes the kit's keyboard part; `--planted input_point_no_keyboard` is refused at the seal, naming `control@1`, `point` and `keyboard`. Fails: the base; a kind sealed without its kit; a listing without read regions |
| AC7 `#543.f5ff3dd2` | `ac07-budgets.test.ts` (2) | (1) `deep-input`: 60 look motions, one a step, each step played before the next motion, write 60 entries and show `input_work` above 0; the plain document over 600 frames shows `input_work` 0. (2) `benchmarks/budgets.json` holds the task `canvas-game-input` with the criterion's targets, margin 0.5, this criterion's ID and a reason naming #543, and the lane's validator accepts it against the merge base's; one debug reading of the four times, each above 0 on its fixture; then, only on a reference Mac at rest, five release runs each judged with `judgeLimit`. Elsewhere `INCONCLUSIVE:` with the reading and the load |
| AC8 `#543.923cb7c0` | `ac08-first-motion.test.ts` (2) | One run, two locks. (1) After the first press, (812, −340) and (1, 0) px inside step 300 write one look (16, 0). (2) After Esc and a second press, (500, 250) and (2, 0) px inside step 400 write one look (32, 0). Fails: the base; a router that keeps the first motion; one that drops only the first lock's |
| AC9 `#543.bb7eda16` | `ac09-taste.test.ts` (1) | No other test file takes a picture or reads the call. In the reference window: the click's target is on its way at 0.2 s and (21, 41) at 0.5 s; 2 s at the edge pan to (170, 80); the look piece locks and (40, −12) px write (640, −192). Then `deep-show screen` takes five stills at 2× and fourteen frames at 1×; the three goto stills are three pictures and the two edge stills two, by their bytes; the files go to `target/acceptance/543/`. Then `TASTE.json`: none, or a call on other pictures, is `INCONCLUSIVE:`; `looks_wrong` fails |

### Wrong programs

The merge base fails every test. The criteria plant seven wrong programs; two are planted modules a test starts
itself, and five are twins the implementer plants after the work, as `twins/<name>/lines.json` listed in
`twins.json` (`scripts/proof-runs.mjs`): the work with a few lines replaced, reached by no environment variable, flag
or name the shipped program takes.

| Criterion | The wrong program, in a sentence to plant from | How it is reached | The test that fails, and what its message names |
|---|---|---|---|
| AC1 | `goto-written-to-track`: a goto also appends an entry on its `camera.goto` control, holding the point it jumps to, to the document's input track | twin | `ac01` (4): `the press on minimap cell (10, 20) appends the entry {control: jump, …} to the input track`, and `the input track's hash changed from … to …` |
| AC2 | `test-actions-reads-logic-array`: the input module registers one more operator whose read set names a logic array itself, not the core's column view | cargo feature of `deep-show`, built with `test-leave-out-logic` | `ac02` (2) passes only when the seal refuses that build, naming the input module and the array |
| AC3 | `look-rounds-step-sum`: a step's motions are summed in px and the sum is rounded to whole px before it is written in 1/16 px | twin | `ac03` (1): `the entry {control: moves, step 300, value {"dx":64,"dy":-16}}, want the look entry (64, -20)` |
| AC4 | `router-keeps-lock-under-card`: the question card presenting leaves the pointer lock held | twin | `ac04` (2): `the question card ask:01JB543A0000000000000001, whose first frame is at step …: the pointer is still locked to moves in p1 while the card shows` |
| AC5 | `check-allows-look-in-every-class`: the check refuses a look in no budget class | twin | `ac05` (1): `the document of class figure whose actions control moves has look is presented, want refused at check, naming the control moves` |
| AC6 | `input_point_no_keyboard`: the input module's point kind declares no keyboard path, and its keys do nothing | `deep-show run --planted` | `ac06` (3) passes only when the seal refuses it, naming `control@1`, `point` and `keyboard` |
| AC8 | `router-keeps-first-motion`: the router delivers the first motion of a lock | twin | `ac08` (1): `the entry {control: moves, step 300, value {"dx":13008,"dy":-5440}} holds the lock's first motion (812, -340) px, 16 × (813, -340), which the router drops` |

Criteria 7 and 9 plant nothing. One wrong program for each clause, named here:

| Clause | The work with one fault | The test that fails, and what its message names |
|---|---|---|
| AC7, a point on the plate | the point control walks every sample quad of the plate at the gesture | `ac07` (2) on the reference Mac: `a point on the 4,097 × 4,097 terrain plate resolves against 100 µs: {"status":"FAIL", …}` |
| AC7, a pick on 10,000 rows | a pick tests every row's box | `ac07` (2): `a pick on the set of 10,000 rows against 100 µs: …FAIL` |
| AC7, a focus move | a focus move sorts the set's rows again | `ac07` (2): `a focus move against 50 µs: …FAIL` |
| AC7, the read-region fill | the fill copies the text through its JSON form, a character at a time | `ac07` (2): `filling a read region with the 16 KiB text entry against 20 µs: …FAIL` |
| AC7, no work per frame | every frame asks each document's controls whether a look is locked | `ac07` (1): `a document without these controls does 600 units of input work over 600 frames, want 0` |
| AC9 | the session eases the camera but the window draws it only at the next input, so the picture 0.2 s into the ease is the one before the click | `ac09`: `the window before the click, 0.2 s into the ease and at the target are three pictures` |

## Gates, none of them a pass

- **Criterion 7's times** are judged only on a reference Mac at rest. Elsewhere, after `budgets.json`, the count and
  one debug reading have passed, `ac07`'s second test fails `INCONCLUSIVE:` with the reading and the load; that box
  stays unticked.
- **Criterion 9** is `INCONCLUSIVE:` until `tests/acceptance/543/TASTE.json` records the call on exactly this run's
  pictures, and on a platform where the app's window doesn't draw.
- No Rust toolchain and an assembler that doesn't build are each `BLOCKED:`.

## The taste call

`ac09` prints the six files it wrote under `target/acceptance/543/` with their SHA-256s. They are attached to the pull
request and shown in the session; whoever judges them (AGENTS.md, Delivery: delegated) writes
`tests/acceptance/543/TASTE.json`:
`{"issue": 543, "criterion": "#543.bb7eda16", "verdict": "looks_right" | "looks_wrong", "who", "when" (ISO 8601),
"maker": {"person": …} | {"agent": …}, "screenshots": {<name>: <sha256> × 6}, "note"?}`. The look piece has no camera
its logic turns (a pose from logic is the camera rig's, outside this task's Scope), so the recording's four look
frames show the piece's window before the press, locked, after the motion and after Esc; what the look writes is
criterion 3's.

## Readings where the issue leaves a choice

- **"A click on minimap cell (10, 20)"** is a press at the cell's centre and its release one flick later, so 0.4 s
  from the press and from the release are the same instant. **"Over 0.4 s"**: no `ease` is written, so 0.4 s is the
  default's; the target is on its way at 0.1, 0.2 and 0.3 s and there at 0.4 s. The curve between is not held.
- **"A key bound to camera.goto with the array base.pos"** is a viewer press control with `verb: camera.goto`,
  `goto: {to: "base.pos"}` and `keys: {h: 1}`, and one `h` key event. **"The point that array holds"** is the point
  the logic module gives at the key's flick: the fixture's array changes at step 120 and the key comes at step 180.
- **"Resting at the right edge for 2.0 s"** is one `move` to 4 px from the panel's right edge at mid height and no
  other input; the camera is read from `scope` 1.0 s, 2.0 s, 6 s and 10 s later. **"Stops at the pan bounds"**: one
  run reads both facts, since the bound is 70 u further than one view width: the 2.0 s reading holds the rate, the
  6 s and 10 s readings the bound, the content's right edge with `user.pan.margin` 0. **"Pan while the window
  lacks focus or a button is held"** (the Fields): two more runs, one with `activate` given no window before the
  pointer comes to the edge, one with the middle button pressed there and held. Whether a pointer already at the
  edge starts to pan the instant focus returns or the button lifts is not held: a `move` to the edge follows one
  flick later, and the 2.0 s are counted from it.
- **"Neither adds an entry … or changes the golden or the document's hash"**: see A point control's class. The
  document's hash is `read`'s, with one revision; the golden is `eval`'s frame at 1 s.
- **"With reduced motion the jump cuts"**: one 60 Hz step after the click the target is there.
- **"Seals with every control kind"** is the 13 names in `control@1` of the build without logic. **"The same
  document with context: none"** differs in that one field, so neither document holds a logic item.
- **"A press in the view"** is a press at the panel's centre. **"Stamped on one step"**: both motions arrive inside
  step 300's sixtieth of a second, a quarter and a half of the way through.
- **"The same recorded motions replayed at 30, 60 and 120 frames a second"** is `deep-input`'s `fps`, the same ops
  each time, with two more motions on steps 302 and 303, which one 30 Hz frame covers.
- **"Though the current context binds Esc"**: before any lock, Esc writes `close`'s entry.
- **"Before the card's first frame"**: the release's `t` is no later than the card's `presented` state. **"The card
  arms as usual"**: its states are those of the same scenario with no press.
- **"Focus moving to another panel"** is a press delivered to a second, empty panel.
- **"Any ask"** (the Scope) is #384's: your words sent from the panel's ask box about a place in it, the one ask
  `deep-show run` carries beside the card's own. **"Its window losing activation"** is `activate` with no window.
- **"After each release, motion writes no look entry until the next press"**: a motion after the release writes
  nothing; after the next press, a first motion and one more write the look.
- **"Shown inside another document, as on a return card"**: the scenario's `inside` on the document's panel.
- **"Within 1e-9"**: each component of the unit direction, and the origin's distance from the axis.
- **"Each passing the kit"**: every part the registry lists, PASS, in `registries`.
- **"The reference window"** is 1512 × 982 points, the panel across its top.

## Not tested, because no criterion reaches it

A goto to a ground point without `map`, to a vec3 in 3D, to a pick control's row, `goto.fit` and `geo`;
`camera.follow`; a diagonal pan in a corner; a goto or a pan "for an agent" (the base gives an agent no input to a
viewer-class control); a goto under way taken over by a drag; `look.buttons: ["secondary"]`; `lock_end` and `raw`;
a look's 16 B beside other entries in one step; the platform backends, the web player's Pointer Lock and what a
browser without it does (#207); a lock while the piece lacks keyboard focus; touch zones; a document that names no
budget class; `lod_open` and `sheet_cell` hosts; the kit's planted entries for the three other new kinds; `device`;
the cost lines beyond criterion 7. They are follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- **`crates/deep-show/Cargo.toml`**: the feature row `test-actions-reads-logic-array = []`, and its planted module
  beside #538's in `twins.rs` and `main.rs`'s `modules`.
- **`crates/deep-show`**: the start plant `input_point_no_keyboard`; `motion` events; the `pointer_lock` call; the
  scenario's `reduced_motion` and `docs.<doc>.inside`; `timings` on `input` and `logic`; the camera's goto and edge
  pan in `scope`'s state and in `deep-show screen`'s window.
- **`crates/deep-canvas-input`** and **`crates/deep-input`**: the `look` op, the four kinds in `control@1`, the
  planted point kind.
- **`benchmarks/budgets.json`**: the task `canvas-game-input` with `targets: {point_resolve_ms: 0.1, row_pick_ms:
  0.1, focus_move_ms: 0.05, text_fill_us: 20, plain_frame_work: 0}`, `margin: 0.5`, `criteria` holding
  `#543.f5ff3dd2` and an `initialReason` naming #543, with the benchmark the lane runs for it.
- After the work: `tests/acceptance/543/twins/<name>/lines.json` and `tests/acceptance/543/twins.json` (Wrong
  programs), and `tests/acceptance/543/TASTE.json` (The taste call). Nothing in `scripts/lanes-lists.mjs`:
  `lane.json` says how the folder runs.
