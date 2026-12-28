# Acceptance tests for #302: fine aim for real-time games: i16 sticks with a radial dead zone, and look motion read before the platform's pointer acceleration

Written first, blind, from issue #302 (its opening paragraph, its Scope with its "Not in this task" line, its Fields
with their "It can never" line, its six acceptance criteria, its Proof line and its Oracle line), the parent #187, the
epic #219, the issues it depends on (#541, #543, #207, #172) and PR #4258's description, the three design sections
the issue links, and the base commit, by a job that never saw an implementation; none existed, and no other worktree,
branch, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per criterion, each test's name
starting `AC<n> #302.<id>`, each file quoting its criterion in full in the string its tests' names are made from. The
Oracle line says no upstream test checks these criteria, so there is no oracle folder.

**The base.** The brief named `974eb6fc0`; the worktree was checked out at `2787cb642`, main one merge later (#4992,
which touches #2359's suite and the known failures only). Everything here was read and run at `2787cb642`.

**The base run: not run.** `deep-show` and `deep-input` were built at the base under `scripts/lease` (exit 0). The one
ask for a test grant, `node scripts/throttle.mjs test --wait 60`, got none within 60 minutes (load 175 to 62), so no
file has run at the base, and none ran outside the throttle (`BASE-FAILURE.txt`). That each test fails at the base
for the missing behaviour is read from the base's code, not seen. The suite typechecks, and each file's quoted
criterion hashes to the issue's ID.

## What was read

- The issue as saved (its body byte for byte for the IDs), #187, #219, #541, #543, #207, #172 and PR #4258's
  description.
- `docs/canvas-primitives.md`: Control: actions: held actions and fine sticks; Control: actions, key repeat and
  gamepads; Seam and backend. AGENTS.md.
- At the base, for call shapes and conventions only: `crates/deep-canvas-input` (`pads.rs`, `actions.rs`'s stick
  path, `session/actions.rs`'s `pad` and `look` ops, `kit.rs`'s read-region rule, `kit/game.rs`'s actions value
  fields); `crates/deep-show` (`input/actions.rs`'s event fields and planted names, `input/look.rs`,
  `input/lock.rs`'s lock part); `spikes/245/` (a spike's record and its `rule.mjs`); `scripts/benchmark.mjs`'s
  `references` and `validateBudgets`; `scripts/budget-tasks.mjs`; the lints `wait-ratchet.mjs`,
  `comment-ratchet.mjs`, `twins-lint.mjs` and `alone-lint.mjs`; the suites `541/`, `543/`, `291/`, `207/` and `307/`.

Every expected value comes from the issue and arithmetic on it (Derivations).

## Where the issue and the design part, and how this suite reads them

- **The issue and the design agree** on every field, value, tag and range the tests read. The design adds that the
  1/16 px rounding and the step's sum stay as they are: a raw look rounds each motion before acceleration to 1/16 px
  and sums the step's.
- **"The 2% rule"** names no denominator. This suite reads it as: the lengths of the slow and the fast sweep's summed
  Game Controller deltas differ by at most 2% of the larger, and both are above 0; otherwise `no`. A planted 5% record
  and a 1% record give `no` and `yes` under any denominator.
- **"After which macOS reads accelerated motion with `raw` false"**: the macOS backend's choice reads the spike's
  verdict. The test hands the backend a planted record through the input seam's lock part (The surface under test)
  and reads which motion it reads and the look entries it writes.
- **"In the web player in Chrome on the reference Mac"**: the page's Pointer Lock API is wrapped by a test shim, so
  the lock is granted with or without `unadjustedMovement` by the shim, not by the machine; the test runs on any Mac
  whose headless Chrome grants a pointer lock and has WebGPU, and is `BLOCKED` elsewhere. The criterion names only
  the granted case; the shim that refuses `unadjustedMovement` is the "It can never: mark accelerated motion `raw`"
  line seen from the web, and is what makes the test fail on a page that marks every entry raw.
- **"A fine stick held still"** is the stick at rest, (0, 0), read 240 times a second for 10 s.
- **"A fine stick … swept"**: a coarse stick also writes at most 600 entries in the sweep, so the test also holds that
  the sweep's entries reach past x 64, the coarse range's end; otherwise the base, which ignores `precision`, would
  pass it.
- **"One swept for 10 s"** is the left stick read 240 times a second from 1/240 s to 10 s, y at 0.5 and x from 0.25
  to 0.95 and back, so the fine pair changes at every reading and never enters the dead zone; "at 60 Hz" is the
  logic's step rate, played by `deep-input` at 60 frames a second.
- **The two planted sticks of criteria 5 and 6** are one wrong program: an entry each frame the pair changed, in
  place of at most one a step. Both criteria select it by the same name.
- **"Every stick and look fixture"** is this suite's: the fine stick of criterion 1, the radial and axis sticks of
  criterion 2, a 1 s sweep of the fine stick, and criterion 3's look with and without the unaccelerated source.
- **"Read regions match the layout digest"**: the logic reads the fine stick and the look in the 16 B the design
  gives (criteria 1 and 3), and the actions kind's value fields, whose digest the read region carries, name the raw
  bit (the issue's Scope: "so the read region's digest holds the `raw` bit"), with the kit's `read_region` part PASS
  and 16 B an entry.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/302 --no-file-parallelism \
  --testTimeout=900000 --hookTimeout=3600000 [file]
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/302/tsconfig.json
```

Each file takes `deep-show` and `deep-input` from `DEEP_BIN_DIR` when it is set, and otherwise builds what it drives
once, in `beforeAll` (`cargo build --locked --bin deep-show` or `--bin deep-input`: debug, default features,
`CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set) and copies it into a temporary folder. The fixture
logic is WebAssembly written as bytes in `fixtures.ts`, so no assembler is built. `ac04`'s third test needs Google
Chrome (`CHROME_BIN` or the default path) with WebGPU headless; its second needs a window server and Accessibility
access for the macOS lock part, as #207's does.

**Safety.** Evidence stores, binaries, the bundle and Chrome's profile are temporary folders under the system's,
named `deep-302-*`, removed after each test or file. HOME is neither read nor written; every message prints the
checkout as `<checkout>`, the temporary folder as `<tmp>` and the home folder as `~`. What is started: `cargo`,
`deep-show`, `deep-input`, a page server and Chrome, each a child of the test, stopped by its own process group's ID
at its end; nothing is stopped by name or port. No network beyond 127.0.0.1; no model call. `ac06`'s third test runs
`git merge-base HEAD origin/main` and `git show` of that commit's budgets, as #291's does.

**Lints.** No comment but `// deadline:` markers on the three timers that bound a wait in `web.ts`; no fixed wait.

## The surface under test

The issue names fields, entries, read-region words, hashes, a spike's record and planted programs, and almost no
call. The existing surfaces carry them, as #541's, #543's, #291's and #207's suites drive them. **Every name marked
*(chosen)* is this job's, the smallest the criteria need; the implementer builds exactly these, or a dispute goes to
a blind redraft.** Times are flicks (705,600,000 a second; a 60 Hz step is 11,760,000).

| Surface | Stands for | Criteria |
|---|---|---|
| `deep-show run` (one JSON scenario in, `{"ok": true, "replies": [...]}` out) | the app: the input seam's test backend (its `input` events), the router, the logic module, the control kit, the macOS backend's lock part, the web export | 1, 3, 4, 5 (the digest) |
| `deep-input input` (a session of the input module per line, at a frame rate) | the input module alone | 2, 5 (the frame rates), 6 |
| `spikes/302/record.json` and `spikes/302/rule.mjs` | the spike's record and its verdict | 4 |
| the exported bundle in headless Chrome, read through `probe()` | the web player and its Pointer Lock backend | 4 |
| `benchmarks/budgets.json` and `scripts/benchmark.mjs`'s validator | the local preflight's budgets against the merge base | 6 |

### Fields and entries

| Field or entry | As the tests write or read it | Whose |
|---|---|---|
| A stick's precision and shape | `sticks: {left: {dead_zone: 0.2, precision: "fine", shape: "radial" \| "axis"}}` | the issue's |
| A stick entry | `{t, control, value: {"stick": "left", "x", "y"}, writer: "you", serial}`; fine: each axis an integer from −32,767 to 32,767 | existing form (#541); the fine values the issue's |
| A look entry | `value: {"dx", "dy", "raw"}`, `raw` a boolean on every look entry | `raw` the issue's; its JSON place *(chosen)*, beside #543's `dx` and `dy` |
| The read region | the logic item's slot of the actions control: `u32` count, 4 zero bytes, then each entry as `u32` player, 4 zero bytes and its 16 B: a stick `[1, 0 (left), x, y]`, a look `[2, 1 if raw else 0, dx, dy]` | the issue's Fields; the slot is #541's |

An entry stamped in step k is read by step k, k + 1 or k + 2, and by exactly one step.

### `deep-show run`

| Call or field | What the tests send | What they read | New or existing |
|---|---|---|---|
| `deep_show` | `{session, doc, document, include: ["issues"]}` | `outcome: "presented"`, no error | existing |
| `input`, a stick | `{type: "pad", stick: "left", value: [x, y]}` | | existing (#541) |
| `input`, a press | `{type: "down" \| "up", pos, button: "primary"}` at the view's centre, which locks | | existing (#543) |
| `input`, a motion | `{type: "motion", delta: [dx, dy], unaccelerated?: [dx, dy]}`: `delta` is the motion after the platform's acceleration, as at the base; `unaccelerated` is the same motion before it, which the test backend reports when the platform offers it. Withheld, the field is absent | | `delta` existing (#543); `unaccelerated` **new** *(chosen)* |
| `track` | `{doc}` | `track`, `hash` | existing |
| `logic` | `{doc, steps}` | `steps[].arrays["rules.count"]`, `["rules.read"]` | existing |
| scenario `planted` | `pad_backend_scales_coarse` or `look_backend_marks_accelerated_raw` | | the form existing (#291); the names **new** *(chosen)* |
| `registries`, `deep_kinds` | `{call: "registries"}`; `{op: "list", registry: "control@1", cursor?}` | the actions entry's `kit.rules[{rule: "read_region", verdict}]`; its `value.value` (value fields) and `value.read_region.bytes` | existing |
| `seam_suite`, the lock part | `{call: "seam_suite", seam: "input", part: "lock", backend: "input.macos", motions, record?}`: `record` is a spike record the backend's choice reads in place of `spikes/302/record.json` | `verdict` (`"yes"` or `"no"`, of the record in force); `source` (`"game_controller"` or `"accelerated"`: where the backend reads look motion from under that verdict); `looks`: the look entries the backend's own reads of the posted motions wrote, each `{dx, dy, raw}`; `code` `no_window_server` or `not_permitted` is `BLOCKED` | the call existing (#207); `record`, `verdict`, `source` and `looks` **new** *(chosen)* |
| `export` with `video: {codec: "web"}` | the look piece | the bundle | existing (#172, #207) |

### `deep-input`

| Op or field | Meaning | New or existing |
|---|---|---|
| `{op: "pad", stick: "left", value: [x, y], t}` | a stick reading | existing (#541) |
| `{op: "look", delta, unaccelerated?, t}` | a motion delivered to the look control while locked, after and before acceleration as above | `unaccelerated` **new** *(chosen)* |
| `{op: "advance", t}` | frames | existing |
| the line's `planted` | `stick_radial_zeroes_each_axis` or `stick_fine_writes_each_frame` | the form existing (#291); the names **new** *(chosen)* |

The answer's `track` lists the entries as `track` does, and `hash` is the input track's hash.

### The web player

The page asks `element.requestPointerLock({unadjustedMovement: true})` on the press that locks; when that request is
refused, it asks `requestPointerLock()` with no options. Each look entry it writes while the lock was granted with
`unadjustedMovement` has `raw: true`, and `raw: false` otherwise. `probe().entries` lists them, as at the base.

### The spike's record *(chosen)*

`spikes/302/record.json`, made on a reference Mac (`scripts/benchmark.mjs`'s `references`) by sweeping the mouse one
physical distance slowly and fast:

```json
{
  "issue": 302,
  "date": "<ISO 8601>",
  "base_commit": "<sha>",
  "host": {"model": "Mac15,12", "chip": "Apple M3", "os": "macOS", "os_build": "<build>"},
  "sweeps": {
    "slow": {"seconds": 4, "events": 480, "game_controller": [x, y], "accelerated": [x, y]},
    "fast": {"seconds": 0.5, "events": 60, "game_controller": [x, y], "accelerated": [x, y]}
  },
  "verdict": "yes" | "no"
}
```

`game_controller` is the sum of the Game Controller framework's mouse deltas over the sweep, `accelerated` the sum of
the accelerated deltas the same sweep gave the mouse events, both in px; the slow sweep takes longer than the fast.
`spikes/302/rule.mjs` exports `verdict(record)`, the 2% rule from the record's numbers, never its stored verdict, and
the app's macOS backend reads `game_controller` motion only under `yes`.

### The budget task *(chosen)*

`benchmarks/budgets.json` gains `{id: "canvas-fine-sticks", targets: {still_entries: 0, sweep_entries: 600}, margin:
0.5, criteria: ["#302.40b78728"], initialReason: "<naming #302>", …}`, with the command the lane runs for it, and the
lane's validator accepts it against the merge base's file.

## Derivations

- Criterion 1: round(32,767 × 0.6) = round(19,660.2) = 19,660; round(32,767 × −0.25) = round(−8,191.75) = −8,192. A
  coarse value scaled up: round(64 × 0.6) = 38 and 38 × 512 = 19,456; round(64 × −0.25) = −16 and −16 × 512 = −8,192.
- Criterion 2: |(0.3, 0.05)| = 0.304 > 0.2; round(32,767 × 0.3) = 9,830 and round(32,767 × 0.05) = 1,638; on its own
  axis 0.05 is inside 0.2: (9,830, 0). |(0.1, 0.1)| = 0.141 < 0.2: (0, 0).
- Criterion 3: before acceleration 3.5 px is 56 sixteenths and 0.5 px 8: 64; −1.25 px is −20: (64, −20). The test
  backend's accelerated motions are (5.25, −1.875) and (0.5, 0) px: 84 + 8 = 92 and −30 + 0: (92, −30).
- Criterion 6: 10 s at 60 steps a second is 600 steps; at 120 frames a second 1,200 frames, each with two readings
  and a changed pair.

## Criteria to tests

A criterion's ID is `#302.` and the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed,
from the issue's body as saved. Each file's `criterion(n, text)` hashes the text it quotes and throws when it isn't
the issue's. Test count: 2 + 2 + 2 + 3 + 3 + 3 = 15.

| ID | File (tests) | What it asserts |
|---|---|---|
| AC1 `#302.5b2a3e83` | `ac01-fine-stick.test.ts` (2) | (1) The left stick at (0.6, −0.25) at step 120: the track holds one stick entry `{stick: left, x: 19660, y: -8192}` on `moves`, yours with a serial; one step of 120 to 122 reads `[1, 0, 19660, -8192]`. (2) Planted `pad_backend_scales_coarse`: the failure names `the entry {control: moves, step 120, value {"stick":"left","x":19456,"y":-8192}}` |
| AC2 `#302.d6708cd3` | `ac02-radial.test.ts` (2) | (1) `deep-input` at 60: radial (0.3, 0.05) at step 60 writes (9830, 1638) and (0.1, 0.1) at step 120 (0, 0), nothing more; axis (0.3, 0.05) writes (9830, 0). (2) Planted `stick_radial_zeroes_each_axis`: the failure names the entry (9830, 0) at step 60 |
| AC3 `#302.e0635874` | `ac03-raw-look.test.ts` (2) | After a press locks and a first motion of (0, 0): (1) the two motions inside step 300 with `unaccelerated` write one look `{dx: 64, dy: -20, raw: true}`, stamped at step 300 or 301, yours, read as `[2, 1, 64, -20]`; withheld, one look `{dx: 92, dy: -30, raw: false}`, read as `[2, 0, 92, -30]`. (2) Planted `look_backend_marks_accelerated_raw`, withheld: the failure names the entry `{"dx":92,"dy":-30,"raw":true}` as marked raw |
| AC4 `#302.127bdd18` | `ac04-spike.test.ts` (3) | (1) `spikes/302/record.json`: issue 302, a reference Mac on macOS with its build, both sweeps' summed `game_controller` and `accelerated` deltas, the slow one longer, and the stored verdict the 2% rule's; `rule.mjs` gives the same. (2) `rule.mjs` gives `no` for a planted record whose sums differ by 5% and `yes` for 1%; the macOS lock part under the planted record reads `verdict: no`, `source: accelerated`, and writes look entries, each `raw: false`. (3) In headless Chrome: the press asks for `{unadjustedMovement: true}`; granted, every look entry is `raw: true`; refused and granted plain, every one `raw: false` |
| AC5 `#302.a292a2b4` | `ac05-replay.test.ts` (3) | (1) Six fixtures in `deep-input` at 30, 60 and 120, readings 0.37 of a step in: one hash each, at most one stick entry a step, the look fixtures' entries raw true or false as their source. (2) The actions kind: kit `read_region` PASS, 16 B, value fields naming `raw`. (3) Planted `stick_fine_writes_each_frame` on the 1 s sweep: hashes at 30 and 120 differ, and the failure names the first entry that differs |
| AC6 `#302.40b78728` | `ac06-budgets.test.ts` (3) | (1) `deep-input` at 60: held still 10 s, no stick entry; swept 10 s, at least 1 and at most 600, reaching past x 64, so they are fine values and not coarse ones. (2) Planted `stick_fine_writes_each_frame` at 120: the failure names `the stick left writes 1200 entries in the 10 s sweep at 120 frames a second`. (3) The budget task against the merge base; the sweep's track bytes printed with the load |

## Wrong programs

Every planted name is reached as #291's are: the scenario's `planted` for `deep-show run`, the line's `planted` for
`deep-input`, each the work with one fault, reached by no other name, flag or variable the shipped program takes.
`twins.json` maps each criterion's ID to its names. No `twins/` folder: the wait and comment ratchets keep a twin's
copied code out of a blind suite. At the base, which knows none of the names, each planted test fails where the
scenario or the line is refused.

| Name | Criterion | The work with one fault | Reached | The test that fails, and what its message names |
|---|---|---|---|---|
| `pad_backend_scales_coarse` | 1 | the input seam's backend turns a fine stick's reading into its coarse value, round(64 × v), and scales it up by 512 | scenario `planted` | `ac01` (2): `the entry {control: moves, step 120, value {"stick":"left","x":19456,"y":-8192}}, want the stick entry (19,660, -8,192)` |
| `stick_radial_zeroes_each_axis` | 2 | `shape: radial` zeroes each axis inside the dead zone on its own, as `axis` does | `deep-input`'s `planted` | `ac02` (2): `(0.3, 0.05) at step 60 writes the entry {control: moves, step 60, value {"stick":"left","x":9830,"y":0}}, want (9830, 1638)` |
| `look_backend_marks_accelerated_raw` | 3 | the backend marks every look entry `raw`, the accelerated sum included | scenario `planted` | `ac03` (2): `the entry {control: moves, step 300…, value {"dx":92,"dy":-30,"raw":true}} is marked raw, but its motions came after the platform's acceleration` |
| `stick_fine_writes_each_frame` | 5, 6 | a fine stick writes an entry at each frame its pair changed, in place of at most one a step | `deep-input`'s `planted` | `ac05` (3): `the first entry that differs between 30 and 120 frames a second is entry <n>: at 30, …; at 120, the entry {control: moves, …}`; `ac06` (2): `the stick left writes 1200 entries in the 10 s sweep at 120 frames a second` |

Criterion 4's planted record is data the test makes itself (`record()` in `ac04`), not a program.

## Not tested, because no criterion reaches it

The right stick; a fine stick with `outer` or `curve`; coarse radial sticks; the web player's gamepad backend for
fine sticks; the Game Controller framework's deltas on a real sweep inside the app (the spike's record holds them);
a look's `raw` across a lock's end; Linux and Windows backends; a response curve in the core, analog trigger values
and a pad's motion (the Scope's "Not in this task"). They are follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- **`crates/deep-canvas-input`**: `precision` and `shape` on sticks; fine and radial shaping; `raw` on a look's value
  and its read-region word; the actions kind's value fields naming `raw`; `deep-input`'s `look` op's `unaccelerated`
  and the planted `stick_radial_zeroes_each_axis` and `stick_fine_writes_each_frame`.
- **`crates/deep-show`**: a motion event's `unaccelerated`; the scenario plants `pad_backend_scales_coarse` and
  `look_backend_marks_accelerated_raw`; the lock part's `record`, `verdict`, `source` and `looks`; the macOS backend
  reading the spike's verdict; the web page's `unadjustedMovement` request with its fallback and `raw`.
- **`spikes/302/`**: `record.json` from a reference Mac, `rule.mjs`, and whatever made the record.
- **`benchmarks/budgets.json`**: the task `canvas-fine-sticks` (The budget task).
- Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the folder runs.

## Disclosures

- No tagged test has run on a program that has the change; no stand-in was written, so that the honest tests can pass
  rests on the contract above.
- The planted programs have not run: none exists at the base.
- `ac04`'s macOS lock part and Chrome tests need this machine's window server, Accessibility access and a headless
  WebGPU adapter; where they lack one the test is `BLOCKED`, never a pass.
