# Acceptance tests for #541: game input: actions in contexts a logic array picks, key repeat stamped at steps, and gamepads

Written first, blind, from issue #541 (its Scope, its Fields with their "It can never" line, its twelve acceptance
criteria, its Proof line and its Oracle line), the parent #187 for what the sibling parts own, the four design sections
the issue links and those they lean on, and base commit `b78ab9d33`, by a job that never saw an implementation; none
existed, and no other worktree, branch, pull request or session was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per
criterion, each test's name starting `AC<n> #541.<id>`, each file quoting its criterion in full in the string its
tests' names are made from. The Oracle line says no upstream test checks these criteria, so there is no oracle folder.

**The base run.** All 22 tests fail at the base, 21 at an assertion or at a refusal the base gives because the
behaviour is missing, and one as `BLOCKED:` on the open issue #940 (`BASE-FAILURE.txt`). The suite takes 74 s there.

**Disclosure.** While waiting for a build grant, one process listing showed command lines of other sessions' builds in
other worktrees, by folder name and cargo command; none was of #541, and nothing was read from them.

## Where the issue and the design part

- **The design is silent on six of the issue's Scope lines.** At the base neither design document holds `triggers`
  and tag 5, `bindings` and `actions.binding`, a text run's `{prompt: action}`, `outer` and `curve`, the documented
  code table, or the pad families' glyphs. The tests take each from the issue alone.
- **`prompt.agree`.** The design has it as a code of the playtest extension's `shell.journeys` (Check input: shell
  journeys); the issue's Fields call it a check kind. The tests run it as a check kind (The surface under test).
- **A stick's dead zone, inside the issue.** Scope and criterion 3 give round(64 × value) outside the dead zone:
  (0.5, −0.25) writes (32, −16) at dead zone 0.2. Criterion 8's numbers rescale the reading from the dead zone to
  `outer`, and its planted shaper's 56 is 64 × (0.9 − 0.2) ÷ (1 − 0.2), a rescale with `outer` at 1, under which
  criterion 3's stick would write (24, −4). Both are tested as written: criterion 3 on a stick that declares only
  `dead_zone`, criteria 8 and 9 on one that declares `outer: 0.9`. What a stick that declares `outer: 1` writes is
  asserted nowhere.
- **`controls.agree` (#940) is open** and waits on this issue; its Scope leaves out gamepad dead zones. Criterion
  8's last clause is `BLOCKED:` (BLOCKED legs).

## What was read

- The issue as saved and live (`gh issue view 541`), its parent #187 (#539 picks, #540 the point control, #542 text
  and scroll, #543 the camera's goto, edge pan and mouse look: not tested here), and #940.
- `docs/technical-design.md`: Control and input track; Dogfooding. `docs/canvas-primitives.md`: Control; Control:
  actions, key repeat and gamepads; Control: actions: held actions and fine sticks; Control: kinds as a registry;
  Control: text; Seam and backend and its device classes; Input router, focus and gesture serial; Array and table:
  column view; Input track; Input track entries; Logic `logic@1`; Logic: saves (the profile record); Recipe: shell@1
  game shell; Text `text@1`, its keyed copy and entries; Export: web player; Check input: playtest and shell
  journeys; Replica `deep_drive`. `docs/parallel-proof.md`, section 7. AGENTS.md, CONTRIBUTING.md, GLOSSARY.md,
  `docs/adr/0001-code-carries-no-comments.md`.
- At the base, for call shapes and conventions only: `crates/deep-input`; `crates/deep-canvas-input` (`session.rs`'s
  ops and kinds, `track.rs`'s entry); `crates/deep-show` (`main.rs`'s calls, `input.rs`'s events, `points.rs`'s
  `source: synthetic`, `played.rs`'s `enter`, `picks.rs`'s `logic` call, `logic.rs`'s `deep_query`, `ring.rs`'s and
  `film_viewer.rs`'s `keymap`, `frames.rs`'s `eval` with `texts`, `export/web.rs`); `crates/deep-logic` (`piece.rs`'s
  slots and region map, `track.rs`'s entries, `profile.rs`, `shell/rules.rs`'s key and pad codes);
  `crates/deep-player` (`page.rs`'s `probe` and `input`, `play.rs`, `web/element.js`'s clock); `crates/deep-canvas-seams`
  (no input backend); `packages/checks/playtest` (`run.ts`, `judge.ts`, `shell.ts`, its manifest);
  `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (twins), `scripts/lanes-lists.mjs` and
  `scripts/lanes.mjs` (lane files); the suites `228/`, `3827/`, `2434/` (today's conventions), `539/`, `540/`, `542/`
  (the siblings), `308/`, `172/`, `276/record/` and `276/web/` (the Chrome driver and the bundle's server are cut down
  from its helpers), `851/`, `184/`, `548/`, `544/wat`, `3347/` (a criterion that waits on an open issue).

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and arithmetic on
them (Derivations).

## What the base already does, which these tests don't credit

- `deep-show` presents a document whose control is `kind: "actions"`, reads none of its fields and writes no entry
  for a key. It refuses a scenario with `layout` and an `input` event of type `pad`, each as `{"ok": false, "code":
  "bad_input"}`. A key event's `code` and `phase` are read by nothing. `keymap` answers `{bindings, conflicts}`.
- `deep-input`'s session refuses a control of kind `actions` (`out_of_range` at `controls/<id>/kind`), and
  `deep-input codes` is a usage error.
- The logic module reserves an actions control's slot (8 B and 16 entries of 8 + 16 B), keeps a profile record and
  enters it at step 0 through `deep-logic` (#276); `deep-show`'s `logic` call with `saves_dir` writes saves and no
  profile record. `eval` with `texts: true` answers what each text item draws; `deep_query` with `what: "logic"`
  answers an item's region map.
- The web player exports a document with an actions control, plays it on the page's frame callback and
  `performance.now()`, and reads no gamepad; `probe()` holds no `entries`, `track_hash` or `raised`.
- The playtest extension has `playtest.replay` for a bot's run and `prompt.agree` as a code of `shell.journeys`; it
  has no `controls.agree`.

## Run

```sh
npm ci                                             # once, in a fresh worktree
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/541 --no-file-parallelism [file]
node node_modules/typescript/bin/tsc -p tests/acceptance/541/tsconfig.json
rm -rf tests/acceptance/541/node_modules           # the runner's cache after a --root run
```

Each file builds the binaries it drives once, in `beforeAll` (`cargo build --locked --bin deep-show` or `--bin
deep-input`, debug, the default features, `CARGO_TARGET_DIR` honored, rustup's bin first on PATH where it exists) and
copies them into a temporary folder. `ac01`, `ac06` and `ac07` also build #544's assembler
(`tests/acceptance/544/wat`, read only) into `target/acceptance-541-wat/`, from a copy in a temporary folder outside
the checkout whose lock file leaves out the `[[patch.unused]]` rows: at this base the repository's patch table has
moved past every suite's assembler lock, so `cargo build --locked` inside the checkout refuses it. A first build of
`deep-show` took 30 minutes here under a build grant (`scripts/lease cargo build --locked --bin deep-show`); with the
binaries built the suite takes about a minute at the base. No file is timed. No file is listed slow: no run on a
passing program exists to time, and the longest file, `ac11`, plays four bundles of 620 frames.

**Safety.** Evidence stores, saves folders, bundles, Chrome's profile and the binaries are temporary folders under
the system's, named `deep-541-*`, removed after each test or file. HOME is neither read nor written; every message
prints the checkout as `<checkout>`, the temporary folder as `<tmp>` and the home folder as `~`. What is started:
`cargo`, the assembler, `deep-show`, `deep-input`, one `node` per served bundle and one headless Chrome per page, each
a child of the test and stopped by its PID (Chrome by its own process group's); nothing is stopped by name or port.
No network but loopback; no model call.

**Lints.** The files hold no comment but the wait ratchet's three `// deadline:` markers in `web.ts`, each on a
timer that only bounds a wait; the page is awaited by its `load` event and the player's `ready` event, Chrome by the
line it prints when its DevTools port opens. `node scripts/comment-ratchet.mjs` and `node scripts/wait-ratchet.mjs`
name no file of this folder.

**Gates.** No Rust toolchain, an assembler that doesn't build, no Chrome at `CHROME_BIN` or its default path, and a
Chrome with no WebGPU adapter are each `BLOCKED:`; none is a pass or a skip.

## The surface under test

The issue names fields, entries, read-region bytes, hashes, readings, checks and planted twins, and no call. Three
existing surfaces carry them, as the sibling suites drive them. **Every name marked *(chosen)* is this job's, the
smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft.** Times are
flicks (705,600,000 a second; a 60 Hz step is 11,760,000).

| Surface | Stands for | Criteria |
|---|---|---|
| `deep-show run` (one JSON scenario in, `{"ok": true, "replies": [...]}` out; #383, #504, #539, #542) | the app: its router, the input seam's test backend (its `input` events, as #542 reads them), the logic module, the keymap check, the web export | 1, 3, 4, 5, 6, 7; the bundles of 3, 5, 10, 11 |
| `deep-input input` (#308: a session of the input module per line, played at a frame rate) and `deep-input codes` | the input module alone: stamps, shaping, the pad mapping table's two rows, the code table | 2, 8, 9, 12; the codes of 6 and 7 |
| The web player in headless Chrome (#172, as `276/web` drives it) | the page's gamepads | 3, 5, 10, 11 |

### The control and the document

Documents are #539's figures: `{format: 1, id, profile: "figure", title, description, size: [480, 240], seed: 541,
camera: "cam", transport: {span: "12s", frame_rate: [60, 1]}, requires: {modules: {input: "^1", logic?: "^1"}},
items, assets?, controls}`.

| Field | As the tests write it |
|---|---|
| The control | `controls.moves: {kind: "actions", class: "document", label: "Moves", role: "application", actions, contexts, context?, sticks?, triggers?, bindings?}` (`role` *chosen*) |
| `actions` | `{north: {keys: ["KeyW"]}, jump: {keys: ["KeyW"], pad: ["south"]}, north: {keys: ["KeyW"], key_repeat: {delay: 0.1, rate: 10}}}`; a key chord is a `KeyboardEvent.code` (`KeyW`, `KeyI`, `KeyF`, `Escape`, `Space`) |
| `contexts`, `context` | `{walk: ["north", "inventory"], menu: ["up", "close"]}`, `context: "rules.mode"` |
| `sticks`, `triggers` | `{left: {dead_zone: 0.2, outer?: 0.9, curve?: 2}}`, `{r2: {dead_zone: 0.05}}` |
| `bindings` | `"rules.bindings"`, an i32 array of 4 × the number of actions; action i's slots are elements 4i to 4i + 3 *(chosen)* |
| A prompt | a `text@1` item with `params.text: {prompt: "jump"}` in place of a string *(chosen, as keyed copy and entry texts are written)*; the action is found in the document's actions control |
| An action's index | its place in `actions` in declaration order, from 0 |

**Entries** *(JSON forms chosen; the issue gives the fields)*, as `appended`, `track` and `probe().entries` list
them: `{t, seq, control: "moves", value, writer: "you", serial}` with `value` one of `{action: <index>, repeat:
<k>}`, `{stick: "left" | "right", x, y}`, `{trigger: "l2" | "r2", value}`. A press is `repeat: 0`. Letting a key or a
button go writes nothing here (no action declares `release`). A stick or a trigger at rest when a pad is first read
writes nothing: an entry comes when the pair or the value changes.

**The read region** (the issue's Fields; Logic `logic@1`): an action entry reaches a logic item as `u32 0`, `u32` the
action's index, `i32` the repeat, `i32 0`, in the control's slot (`u32` count, 4 zero bytes, then each entry as `u32`
player, 4 zero bytes and the 16 B). Criterion 1 reads it; a stick's, a look's and a trigger's 16 B are read by no
test. An entry stamped at step k's time is read by step k or k + 1.

### `deep-show run`

| Call or field | What the tests send | What they read | New or existing |
|---|---|---|---|
| scenario `layout` | `"us"`, `"azerty"` or `"ru"`: the layout the input seam's test backend reports as current; US without it | | **new** *(chosen)* |
| scenario `saves_dir` | the folder the app keeps a piece's saves and profile records in: when a document with a `profile` is first shown, the newest whole record there enters its input track as one entry at step 0 (#276) | | **new** *(chosen; the base takes the key and reads nothing from it)* |
| `deep_show` | `{session, doc, document, include: ["issues"], at}` | `outcome: "presented"` with no error; for two actions of one context holding one chord, `outcome: "refused"` and an error issue whose JSON names both actions | existing (#393); the refusal new |
| `input`, a key | `{type: "key", code: "KeyW", key: "w", phase: "down" \| "up"}`: `code` the physical key, `key` what the current layout produces from it (`"z"` under AZERTY, `"ц"` under Russian), each press followed by its release half a step later | `appended` | existing (#383); `code`, `phase` and the entry **new** *(chosen)* |
| `input`, a pad | `{type: "pad", button: "south", value: 1 \| 0, family?, source?: "synthetic"}`, `{type: "pad", stick: "left", value: [x, y]}` (+x right, +y away from the player), `{type: "pad", trigger: "r2", value: 0..1}`: the test pad as the test backend delivers it, already past the backend's row. `family` names the pad's family, a key of the code table's `families`. `source: "synthetic"` is #549's: posted by a process, so it holds no gesture serial | `appended`: `[]` for a synthetic event, and for a reading that changes no pair or value | **new** *(chosen)* |
| `input`, a settings entry | `{type: "control", control: "bind_jump", value: <code>}` on a slider of the fixture | | existing (#504) |
| the gesture's flick | the `input` call's `at`; an entry's `t` is the gesture's flick, or within one step after it | | existing |
| `keymap` | `{call: "keymap"}` | `chords: [{doc, control, action, chord, label}]`, one row for each key chord of each shown document's actions control, `chord` the physical key as declared and `label` its label under the scenario's layout | existing (#401, #501); `chords` **new** *(chosen)* |
| `logic` | `{doc, steps, track?, saves_dir?, check?: "prompt.agree", prompts?: {<text item ID>: <action>}}` | `steps[].arrays`, `steps[].hash`, `track` (the profile entry as #276 writes it, `{t: 0, profile: <sha256>, arrays, …}`, and the control entries above), `checkpoints.<item>[].deep_hash`; with `saves_dir`, `profiles: [{item, step, hash, file}]`, one for each profile record a step asked for, written there as #276's `bake` writes them; with `check`, `check: {kind: "prompt.agree", verdict: "PASS" \| "FAIL", failures: [...]}`, a failure's JSON holding `prompt.agree` and the text item's ID | existing (#539, #548, #189); `profiles`, the check and its `prompts` **new** *(chosen)* |
| `eval` | `{doc, t, texts: true}` | `texts.<item>`: what a prompt draws at t, read from the track as t has it; `issues`: `{code: "actions.binding", step, …}` whose JSON names both actions, at any t after the step that wrote the binding | existing (#387, #507); the prompt's text and the issue **new** |
| `deep_query` | `{session, doc, what: "logic", items: ["rules"], steps: [0]}` | `logic.rules.region_map.entries` (`moves`, `bind_jump`, `bind_fire`, `profile`, the writes), which the fixture's program is built against | existing (#548) |
| `export` | `{doc, out, video: {codec: "web"}, track: []}` after `deep show` from your shell | `outcome: "exported"`, `out/index.html` | existing (#172) |

**`prompt.agree`** *(chosen)*: over steps 0 to `steps` − 1 of the document's track, each text item `prompts` names
must draw the label of its action's current binding at that step: the current layout's label of the bound physical
key; after a pad's entry on the control, the bound button's glyph in that pad's family; after `bindings` changes, the
new key's or button's. It reads evaluated text, never pixels. A text item that draws anything else at a step fails,
naming the item.

### `deep-input`

| Call | Meaning | New or existing |
|---|---|---|
| `deep-input codes` | prints the documented code table as one JSON line and exits 0: `{keys: {<KeyboardEvent.code>: <i32 above 0>}, pad: {<button>: <i32 above 0>}, families: {<family>: {<button>: <glyph>}}}`. The tests read `keys.KeyJ`, `keys.KeyK`, `keys.KeyL`, the first family and its `south`, `east`, `west` and `north` glyphs (south's differs from the other three and from "W", "Z" and "L") | **new** *(chosen)* |
| `{op: "key", code, key, phase: "down" \| "up", t}` | a physical key to the document's actions controls; it names no `control` | **new** form |
| `{op: "pad", stick: "left", value: [x, y], t}` | a stick's raw reading, +x right and +y away, before the dead zone, `outer` and `curve` | **new** |
| `{op: "pad", row: "app", elements: {<element>: value}, t}` | the elements of the platform's extended controller profile that changed, by its names: `buttonA` (the bottom face button), `buttonB` (right), `buttonX` (left), `buttonY` (top), `leftShoulder`, `rightShoulder`, `leftTrigger`, `rightTrigger` (0 to 1), `leftThumbstick`, `rightThumbstick` (`[x, y]`, +y up) | **new** *(chosen)* |
| `{op: "pad", row: "web", buttons?: {<index>: value}, axes?: {<index>: value}, t}` | the standard-mapping indexes that changed, as the page reports them (axes 1 and 3 positive toward the player) | **new** *(chosen)* |
| `{op: "advance", t}` | #308's | existing |

The answer is #308's `{ok, hash, track, …}`. An entry's `t` is its op's `t`; a repeat's is the first logic step at or
after its time, where a step is that of the 60 Hz logic item that reads the control (`rules`, declared in each
fixture and never run by `deep-input`). The session's `fps` changes no entry.

### The web player

The test serves the bundle `export` wrote, unchanged, and opens it in headless Chrome with WebGPU. Three boundaries
of the page are the test's, installed before any script of the page runs *(chosen)*:

- **The pad list**: `navigator.getGamepads()` answers the fixture pads, each `{id, index, connected, mapping,
  timestamp, buttons: [{pressed, touched, value} × 17], axes: [4]}`, a slot `null` while its pad is disconnected;
  `gamepadconnected` and `gamepaddisconnected` are dispatched on `window` with `gamepad` set.
- **The frame callback and the clock**: `requestAnimationFrame`, `cancelAnimationFrame` and `performance.now()` are
  the test's. Nothing runs a frame until the test does; each frame advances `performance.now()` by 1000 ÷ 60 ms,
  applies the fixture's changes scripted for that frame, then calls the callbacks requested. The base's player
  advances exactly one step a frame this way (checked: after n frames `probe().step` is n).
- **play()** is called once, as a user's gesture, after the pads are plugged.

So a change scripted for frame f is first seen by the frame that shows step f. Its entry is stamped at step f, f + 1
or f + 2, and changes 10 frames apart give entries 10 steps apart.

`probe()` gains *(chosen)*: `entries`, the input track's entries in its order, in the form above; `track_hash`, the
track's hash; `raised`, the readings the player raised this session, each `{reading: "control.pad_unmapped", id}`
with `id` the pad's `id` as the page gives it. A reading is no entry.

## Fixtures

`fixtures.ts`, `programs.ts` and the pad scripts in the web files. Programs are WebAssembly text assembled at test
time, `reads_at` 0 and `writes_at` 16,384.

| Fixture | What it holds |
|---|---|
| Contexts (`ac01`) | `moves` with `north`, `inventory`, `up`, `close` (indexes 0 to 3), `walk` and `menu`, `context: "rules.mode"`; `rules` runs `mode`: `mode` is 0 through step 149 and 1 from step 150, `count` the slot's count and `first` the first entry's four words. The refused twin of the document adds `sprint: {keys: ["KeyW"]}` to `walk` |
| Key repeat (`ac02`) | `north: {keys: ["KeyW"], key_repeat: {delay: 0.1, rate: 10}}`, and the 60 Hz item `rules` |
| The test pad (`ac03`) | `jump: {pad: ["south"]}`, `sticks: {left: {dead_zone: 0.2}}`. On the page: button 0 down at frame 30 and up at 36, axes 0 and 1 at (0.5, 0.25) from frame 60 and (0.1, −0.1) from frame 120 |
| Walk (`ac04`) | `walk: {keys: ["KeyW"]}` |
| The trigger (`ac05`) | `triggers: {r2: {dead_zone: 0.05}}`. On the page: button 7 at 0.25 from frame 30 and 0.03 from frame 90 |
| Rebinding (`ac06`, `ac07`) | `jump` and `fire: {keys: ["KeyF"]}` in one context, `bindings: "rules.bindings"`; the settings screen's two sliders `bind_jump` and `bind_fire`, whose entry is the code to put in the action's first slot; `rules` runs `binder`, built against the region map: at step 0 it copies the profile record's `bindings` when the read region's flag is 1; a step that reads a slider's entry writes the code into slot 0 of that action and 1 into `request`, which writes the profile record (`profile: {arrays: {bindings: i32 × 8}, request}`); `count`, `first`, and `presses`, a running count of the action entries read, so the full state follows what was read. `ac07` gives `jump` `pad: ["south"]` and adds the text item `hint` |
| Shaped sticks (`ac08`, `ac09`) | `sticks: {left: {dead_zone: 0.2, outer: 0.9}}`, with `curve: 2` in `ac09` |
| Sixteen buttons (`ac10`, `ac11`) | `press_south` … `press_right`, one action a pad button in the standard mapping's order (indexes 0 to 15), both sticks, both triggers |
| Two rows (`ac12`) | `press_south` … `press_r1`, both sticks, both triggers; the physical presses, each 0.5 s after the one before and let go 0.25 s later |

## Derivations

- Criterion 2: a step is 1 ÷ 60 s, so 2.0 s is step 120. Repeat k comes at 2.0 + 0.1 + (k − 1) ÷ 10 s, step 126 +
  6 (k − 1): 126, 132, … 174 for k = 1 to 9. Repeat 10 would come at 3.0 s, which is not before the release.
- Criterion 3: round(64 × 0.5) = 32, round(64 × −0.25) = −16; 0.1 is inside 0.2, so (0, 0).
- Criterion 5: round(32,767 × 0.25) = round(8,191.75) = 8,192; 0.03 is inside 0.05, so 0.
- Criterion 8: (0.9 − 0.2) ÷ (0.9 − 0.2) = 1, round(64 × 1) = 64; (0.55 − 0.2) ÷ 0.7 = 0.5, 32. With `outer`
  ignored, (0.9 − 0.2) ÷ (1 − 0.2) = 0.875, 56.
- Criterion 9: 0.5² = 0.25, round(64 × 0.25) = 16; full tilt 1² = 1, 64; rest 0.
- Criteria 10 and 12: full tilt is 64 and a trigger at 1 is 32,767; the page's axis 1 at −1 is up, y = 64, and its
  axis 3 at 1 is down, y = −64.

Each test checks its own arithmetic against the criterion's numbers before it asks the program.

## Criteria to tests

A criterion's ID is `#541.` and the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed
(`scripts/proof-change.mjs`), from the live issue. Each file's `criterion(n, text)` hashes the text it quotes and
throws when it isn't the issue's. Test count: 3 + 1 + 2 + 2 + 2 + 3 + 2 + 2 + 1 + 1 + 2 + 1 = 22.

| ID | File (tests) | What it asserts, and the wrong programs it fails |
|---|---|---|
| AC1 `#541.0eda580d` | `ac01-contexts.test.ts` (3) | (1) The fixture's logic holds mode 0 through step 149 and 1 from 150. The W press at step 100 appends one entry of `moves` holding north's index 0 with repeat 0, yours, with a serial, stamped at step 100 or 101; the press at step 200, up's index 2. The logic run reads exactly two entries, at those steps, as `[0, index, 0, 0]`. (2) The recorded track replayed in a fresh process holds the same two entries, reads the same words at the same steps and has the run's step hashes. (3) `sprint` holding W beside `north` in `walk`: refused, an error naming both. Fails: the base; context 0 for every press; contexts numbered by name; an index by name order; an entry per context change; a replay that resolves again; a check that refuses W in two contexts |
| AC2 `#541.5c254a7d` | `ac02-key-repeat.test.ts` (1) | At 30, 60 and 144 frames a second: 10 entries, entry k holding north with repeat k at exactly step 120, 126, … 174. The failure starts with the first entry that differs between 30 and 144. Fails: the base; a repeat timed by frames; an 11th repeat at the release; a repeat count from the frame rate; no repeat |
| AC3 `#541.f6c8d9d9` | `ac03-pad-stick.test.ts` (2) | (1) Test backend: south writes jump's entry with a serial; its release nothing; the stick at (0.5, −0.25) one entry (32, −16); the same reading three more times nothing; (0.1, 0.1) one entry (0, 0); a synthetic press and release nothing. (2) The web player, the same pad in the standard mapping: exactly jump, (32, −16), (0, 0), each yours with a serial, equal to the test backend's. Fails: the base; a rescaled dead zone; an entry a reading; a synthetic event taken; a web backend that doesn't negate axis 1 |
| AC4 `#541.5dab715e` | `ac04-physical-keys.test.ts` (2) | (1) The physical W, producing "w", "z" and "ц", writes walk under each layout; each failure starts "the action walk". (2) `keymap`'s row for walk: chord `KeyW`, label "Z" under AZERTY and "W" under US. Fails: the base; a resolver by produced character; a label that ignores the layout |
| AC5 `#541.f525794d` | `ac05-trigger.test.ts` (2) | (1) Test backend: r2 at 0.25 one entry 8,192, yours; the same reading three more times nothing; 0.03 one entry 0. (2) The web player, button 7 at 0.25 then 0.03: the same two entries. Fails: the base; a trigger read as a button (32,767); a dead zone that isn't 0.05; an entry a reading |
| AC6 `#541.5bd0228a` | `ac06-rebinding.test.ts` (3) | (1) An earlier play writes a profile record binding jump to K. The run, started on that store: its track holds the record at step 0; K at step 300 writes jump; after `bind_jump` takes L's code at step 500, L at step 520 writes jump and K at step 540 nothing. (2) The run's track replayed in another process whose store binds jump to J: the same entries of `moves`, the same checkpoint hashes and last step's hash; a difference is reported as `playtest.replay` with the first step that differs and the entry the run read there. (3) K on jump at step 100 and on fire at step 200: one `actions.binding` issue naming jump, fire and step 200 (or 201); F still writes fire and K jump. Fails: the base; a control that records the key and resolves on replay; bindings read at the step, not the gesture; a replay that reads the replica's own record; a conflict taken, or one that drops the declared chord |
| AC7 `#541.c3425b24` | `ac07-prompts.test.ts` (2) | (1) `hint` draws "Z" under AZERTY and "W" under US at step 100; under AZERTY, south's glyph of the pad's family at step 220 and "L" at step 520; `prompt.agree` over 600 steps is PASS with no failure under both. (2) The same document with `hint`'s text the string "W", under AZERTY: `prompt.agree` is FAIL and a failure names `hint`. Fails: the base; a label by produced character or by US; a prompt that keeps the key after a pad entry or the old key after a rebind; a check that passes hard-coded copy |
| AC8 `#541.75984d25` | `ac08-outer.test.ts` (2) | (1) Raw x 0.9 writes one entry (64, 0) and raw x 0.55 one entry (32, 0); each failure starts "the stick left". (2) `BLOCKED:` until #940 (BLOCKED legs). Fails: the base; a shaper that ignores `outer` (56); no rescale (58 and 35) |
| AC9 `#541.c1707692` | `ac09-curve.test.ts` (1) | Readings 0.55, 0.9 and 0 at 1.003 s, 1.2531 s and 1.7049 s write (16, 0), (64, 0), (0, 0) at 30, 60 and 144 frames a second, and the three track hashes are equal. Fails: the base; a curve before the rescale or after the quantizing; a stamp from the frame |
| AC10 `#541.8f9bf5db` | `ac10-standard-mapping.test.ts` (1) | Buttons 0 to 5 and 8 to 15 down at frames 30, 40, … 160, each for 5 frames: 14 action entries in that order, entry n at step 30 + 10n to 32 + 10n and exactly 10 steps after the one before. Axis 1 at −1 at frame 200: left stick (0, 64). Axis 3 at 1 at frame 220: right stick (0, −64). Button 7 at 1 at frame 240: `{trigger: "r2", value: 32767}`. Each failure names the press and its step. Fails: the base; axes passed through; west and north swapped (at press 3); a stamp from the wall clock |
| AC11 `#541.e9649058` | `ac11-unmapped-pad.test.ts` (2) | (1) A pad whose `mapping` is `""`, all 17 buttons pressed in turn from frame 30 and both sticks swept from frame 45 to 595, gone at frame 300 and back at 330: no entry (a failure names the first entry and its step), `track_hash` equal to the run with no pad, exactly one `control.pad_unmapped` reading whose `id` is the pad's, none with no pad. (2) The standard pad with the same script writes more than 16 entries alone, and the same entries and hash at index 1 beside the unmapped pad at index 0, which raises its one reading. Fails: the base; pads read by index (south's action at step 30 to 32); a reading a connection; a reading as an entry; the unmapped pad shifting the standard one |
| AC12 `#541.484fc6e0` | `ac12-two-rows.test.ts` (1) | Each row writes, in order: south, east, west, north, l1, r1; left (0, 64), (64, 0), (0, 0); right the same; l2 32,767 and 0; r2 32,767 and 0. The two tracks are equal entry for entry (the failure starts with the first entry where they part) and in hash. Fails: the base; an app row that negates a stick's y; a row matched by letter (A at east); a web row that doesn't negate axes 1 and 3 |

### Wrong programs

The merge base fails every test. After the work, the implementer plants one twin for each wrong program the criteria
name, as `twins/<name>/lines.json` listed in `twins.json` (`scripts/proof-runs.mjs`): the work with a few lines
replaced, reached by no environment variable, flag or name the shipped program takes. Criteria 3 and 9 name none.
The web tests build `deep-show`, which embeds `crates/deep-player/web/`, and don't rebuild the player's wasm: a web
twin's lines sit where that build reads them, or the twin holds the rebuilt files whole.

| Criterion | Twin, in a sentence to plant from | The test that fails, and what its message names |
|---|---|---|
| AC1 `#541.0eda580d` | `resolves-in-context-0`: a press resolves in context 0 whatever the `context` array holds | `ac01` (1): `the W press at step 200, with mode 1 (context menu): the entry {control: moves, step 200, value {"action":0,"repeat":0}} holds north (index 0), want up (index 2)` |
| AC2 `#541.5c254a7d` | `repeat-timed-by-frames`: a repeat is written by the first frame at or after its time and stamped at that frame's step | `ac02`: `the first entry that differs between 30 and 144 frames a second is entry 1: at 30, the entry {… step 126 …}; at 144, the entry {… step 127 …}` |
| AC4 `#541.5dab715e` | `matches-produced-character`: a chord matches the character the layout produces, not the physical key | `ac04` (1): `the action walk: the physical W key under the Russian layout, where it produces "ц", writes 0 entries` |
| AC5 `#541.f525794d` | `trigger-read-as-button`: a trigger's value is 32,767 while its button is pressed, else 0 | `ac05` (1): `r2 held at 0.25: the entry {control: moves, step 60, value {"trigger":"r2","value":32767}}, want the trigger entry {"trigger":"r2","value":8192}` |
| AC6 `#541.5bd0228a` | `resolves-key-on-replay`: the control keeps each press's physical key beside its entry and, when a track is replayed, resolves it again under the bindings the replaying copy's own record gives | `ac06` (2): `playtest.replay: … first differs in the full-state hash at step 360; at step 300 the run read the entry {control: moves, step 300, …} and the replay read nothing`, or the entry named as missing from the replay's track |
| AC7 `#541.c3425b24` | none to plant: the prompt whose copy is "W" is this suite's fixture | `ac07` (2) passes only when `prompt.agree` fails it, naming `hint` |
| AC8 `#541.75984d25` | `shaper-ignores-outer`: the rescale runs from the dead zone to 1, whatever `outer` says | `ac08` (1): `the stick left, raw x 0.9: it writes the entry {… "x":56 …}, want one entry (64, 0)` |
| AC10 `#541.8f9bf5db` | `web-axes-passed-through`: the web backend hands the page's axes 1 and 3 on without negating them | `ac10`: `axis 1 at -1 at step 200: the left stick wrote the entry {… "y":-64 …}, want (0, 64)` |
| AC10 `#541.8f9bf5db` | `web-row-west-north-swapped`: the web row gives button 2 north and button 3 west | `ac10`: `press 3, button 2 at step 50: the entry {…} holds north's action (index 3), want west's action (index 2)` |
| AC11 `#541.e9649058` | `web-reads-pads-by-index`: the web backend reads every pad by the standard mapping's indexes, whatever its `mapping` says | `ac11` (1): `the unmapped pad writes the entry {control: moves, step 30, value {"action":0,"repeat":0}}, at step 30; its first press is button 0 at step 30` |
| AC12 `#541.484fc6e0` | `app-row-negates-stick-y`: the app row negates a thumbstick's y | `ac12`: `entry 6: the app row writes the entry {… "y":-64 …} where the web row writes the entry {… "y":64 …}` |

## BLOCKED legs

- **Criterion 8, "fails controls.agree's full-tilt speed (#940), naming the stick".** `controls.agree` is the check
  of #940, which is open and blocked by this issue. `ac08`'s second test throws `BLOCKED:` naming #940 while the
  playtest extension's manifest lists no `controls.agree`, and after that `BLOCKED:` asking for a blind redraft,
  since no test of that check could be written before it exists. It never passes. The numbers the clause rests on
  (64, 32 and the planted 56) are held by `ac08`'s first test, whose failure names the stick. So a pull request for
  this issue says `Part of #541` and lists this clause.

## Readings where the issue leaves a choice

- **"Through the input seam's test backend"** is `deep-show run`'s `input` events, as #542's suite reads them: the
  base has no input backend of its own, and the scenario's events are the only input the app's router takes there.
  The test pad reaches it by name (south, the left stick, r2), past the backend's row; the rows themselves are
  criteria 10 and 12.
- **"A W press at step 100"** is an `input` call at step 100's time; "writes north's index" is the entry that call
  appends, stamped at step 100 or 101, since the design's stamp may add a lead of one step. In `deep-input`
  (criterion 2) an entry's stamp is its op's `t`, as every op of #308's session, which is what makes 2.0 s step 120.
- **"The same on replay"** (criterion 1): the recorded track, read again by a fresh process, holds the same entries;
  the logic item reads north then up from it at the same steps, as the 16 B the Fields give; and every step hash is
  the run's.
- **"Refused at check, naming both"**: `deep_show` answers `refused` with an error issue whose JSON holds both action
  names as whole words. No code is held.
- **"The same at 30, 60 and 144 frames a second"** is `deep-input`'s `fps`, the same ops each time.
- **"Held … and nothing more until it moves"**: the backend delivers the same reading again three times and each
  appends nothing. A reading that differs and quantizes to the same pair is not sent.
- **"A synthetic button event from another process carries no serial and is refused"**: #549's `source: "synthetic"`
  on the event; it appends nothing, beside a hardware press of the same button that appended one entry.
- **"The same entries for the same test pad"** (criteria 3 and 5): the same values in the same order on `moves`,
  each yours with a serial. Stamps and serial numbers are not compared: the app's run and the page's run are two
  plays.
- **"The keymap check labels it Z under AZERTY"**: the `keymap` call's row for the action. US's "W" is read beside
  it, so a label that says Z under every layout doesn't pass.
- **"A profile record entered at step 0 binds jump to K"**: an earlier play of the same piece, in which the settings
  screen bound jump to K, wrote the record; the run starts on that store. **"The settings screen binds jump to L at
  step 500"**: an entry of the fixture's slider at step 500's time, which that step reads. **"After which"**: the L
  and K presses come 20 and 40 steps later.
- **"Binds jump to K"** writes K's code in jump's first slot and leaves the other three 0. Whether a nonzero slot
  replaces one declared chord or all of them is asked by no criterion: jump declares one key chord.
- **"A fresh replica whose app settings bind jump to J"** is a second `deep-show` process with its own evidence
  store and a saves folder whose only profile record binds jump to J. **"Fails `playtest.replay`"**: the playtest
  extension judges a bot's run, and a bot writes an action's entry, never a physical key, so its check can't play
  this run. The test compares the run and its replay by the rule the design gives that code (the full-state hash at
  every checkpoint and at the end, the first step that differs) and words its failure as `playtest.replay`. Neither
  the extension host nor `deep-drive` is started.
- **"Refused at the step they're written, naming both actions"**: `eval`'s `issues`, as #297's `entry.missing`, hold
  one `actions.binding` whose `step` is 200 or 201; "keeping the declared chord" is read by fire still firing on F,
  and K staying jump's.
- **"Draws"** is the text item's evaluated text (`eval`'s `texts`), never pixels. **"The south glyph of that pad's
  family"**: the issue gives no glyph and no family, so the test reads both from the code table and holds that the
  glyph is south's alone; the test pad says its family on its event.
- **"`prompt.agree` passes over the 600 steps"**: the `logic` call's `check` over steps 0 to 599, PASS with no
  failure. **"Naming the mark"**: a failure whose JSON holds the text item's ID.
- **"A coarse stick whose raw x holds 0.9"**: the left stick's reading (0.9, 0), given once and held for a second.
- **"The recorded entries replay to one input-track hash"** (criterion 9): the same three readings, at times off
  every frame grid, played at the three rates.
- **"Pressed one at a time 10 steps apart"**: each button is down for 5 frames, 10 frames after the one before;
  "naming the step" is the press's own step in the failure.
- **"Button 7 at a value of 1 writes r2's trigger"**: a trigger entry of 32,767 follows it. The fixture also binds
  r2 to an action, and whether that action's entry comes too is not asserted.
- **"Every button pressed and both sticks swept over 600 steps"**: 17 buttons, one every 30 frames from frame 30,
  and both sticks round a circle, a change every 10 frames from frame 45 to 595, so the first thing the pad does is
  the press the planted backend takes. **"Disconnects and connects again"**: its slot is `null` from frame 300 to
  329, with both events.
- **"What it writes alone"**: the same entries with the same stamps, and the same track hash.
- **"The app's row … the web's row"** (criterion 12) are the two rows of one table in the input module, each given
  the fixture through `deep-input`'s `pad` op, so both tracks are stamped by one clock and their hashes can be
  equal. The page's real backend is held to the web row by criterion 10. **"The platform profile's elements"** are
  the extended controller profile's own names.
- **"Each face button, each shoulder … both triggers to full"**: each pressed and let go, so a stick's return to
  (0, 0) and a trigger's to 0 are entries too.

## Not tested, because no criterion reaches it

`actions.context` for a value that names no context; a press no action holds; the caps of 256 actions and 32
contexts; `key_repeat`'s defaults and a button's repeat; `look` and everything of the pointer lock; `release`,
`lock_end`, `toggle`, fine and radial sticks (held actions and fine sticks); the 16 B of a stick, a look and a
trigger in a read region; a play interface's `trigger` args; the defaults of `dead_zone`, `outer` and `curve`; l2;
one entry a step at most; pad buttons in `bindings`; a prompt after a rebind to a pad button; the code table beyond
the three keys and one family's face glyphs; Russian's keymap label; the macOS backend on real hardware; a pad from
an agent; the control kit's parts for the kind; the cost lines. They are follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- **The input module** (`deep-input`'s session): the kind `actions` with `actions`, `contexts`, `sticks` (with
  `outer` and `curve`), `triggers`, `key_repeat`; the `key` op with `code` and `phase` and no `control`; the `pad` op
  in its three forms (`stick`, `row: "app"` with `elements`, `row: "web"` with `buttons` and `axes`); the three entry
  values; the pad mapping table's two rows; `deep-input codes` and the documented code table behind it.
- **`deep-show`**: the scenario's `layout` and what `saves_dir` now means; key events' `code` and `phase`; `pad`
  events (`button`, `stick`, `trigger`, `family`, `source`); action, stick and trigger entries in `appended`;
  `context` and `bindings` read through the column view at the gesture; the chord refusal at check; `keymap`'s
  `chords`; in `logic`, action entries in the read region, `profiles` under `saves_dir`, the profile record at a
  piece's start, and `check: "prompt.agree"` with `prompts`; a text's `{prompt: action}` in `eval`'s `texts`;
  `actions.binding` in `eval`'s `issues`.
- **The web player**: the gamepad backend on the page's frame callback, reading `navigator.getGamepads()` only for a
  pad whose `mapping` is `standard`; `probe()`'s `entries`, `track_hash` and `raised`; the rebuilt `web/dist/`.
- **The design**: the Scope lines it doesn't hold yet (Where the issue and the design part).
- After the work: `tests/acceptance/541/twins/<name>/lines.json` and `tests/acceptance/541/twins.json` (Wrong
  programs). Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the folder runs.
