# Acceptance tests for #291: held input for real-time games: action releases when a key or button is let go, and Esc's end of the pointer lock as an entry

Written first, blind, from issue #291 (its opening paragraph, its Scope with its "Not in this task" line, its Fields
with their "It can never" line, its seven acceptance criteria and its Proof line), the epic #219, the parent #187 and
its parts #539 to #543, #179 and #551 (the net module it predicts for), and #301, #302 and #296 (what it leaves out),
the five design sections the issue links and those they lean on, and base commit `34dbafc32` (main `e98333d0d` with
#543's three commits, since #291 depends on #543), by a job that never saw an implementation; none existed, and no
other worktree, branch, pull request or session was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per criterion,
each test's name starting `AC<n> #291.<id>`, each file quoting its criterion in full in the string its tests' names
are made from. The Oracle line says no upstream test checks these criteria, so there is no oracle folder.

**The base run.** All 19 tests of the seven files fail at the base, each at an assertion of this suite, in about
37 s with the binaries built (`BASE-FAILURE.txt`). Each file ran once under its own grant of `node scripts/throttle.mjs
test --wait 60`, on the base's own debug `deep-show` and `deep-input` built for this job into the checkout's
`target/debug/`. `ac02` and `ac04` ran again after the last change to `fixtures.ts` and `ac04`'s own message; the
change touched only the contexts fixture's program, so the other five files' runs stand.

**Disclosure.** Call shapes were probed before the tests were written, with a scratch script that ran the base's
`deep-show` and `deep-input` on this suite's fixtures one scenario at a time, outside the throttle: the logic item's
region map (the write region laid out in declaration order on 8-byte boundaries), the step that reads an entry
stamped at step k's flick (step k), and that every fixture is presented. No stand-in for the change was written, so
no tagged test has been seen to pass: that the honest tests can pass and the planted ones catch their plants rests on
the base's run, on which the base itself is the wrong program of criteria 1, 3 (no lock end), 4 (no release) and 7
(a hold of one entry), and each of those failures already reads as the planted test's message wants.

## Where the issue and the design part

- **The design and the issue agree** on every field, value and tag the tests read. The design adds "a release is your
  gesture, the key or the button let go, with its own serial"; the tests hold it (a release's serial is not its
  press's, and a key-up's release carries that key-up's serial).
- **`toggle`** (a held action whose slot holds 1) is in the design section, not in the issue: no test reads it.
- **Fine sticks, `shape`, `precision`, `raw`** are #302's (the Scope's last line): no fixture declares them.

## What was read

- The issue as saved (`issue-291.md`, its body byte for byte for the IDs), and #219, #187, #539, #540, #541, #542,
  #543, #179, #551, #301, #302 and #296 as saved, for scope lines only.
- `docs/canvas-primitives.md`: Control: actions: held actions and fine sticks; Control: actions, key repeat and
  gamepads; Input router, focus and gesture serial; Net: rollback; Control: kinds as a registry; Net `net@1`, Net:
  lockstep, Net: relay and Join. `docs/technical-design.md`: Control and input track; Every task carries its own
  budgets; The reference Macs. AGENTS.md, CONTRIBUTING.md, GLOSSARY.md.
- At the base, for call shapes and conventions only: `crates/deep-canvas-input` (`actions.rs`'s `Live`, `look.rs`,
  `session.rs`'s ops and planted names, `session/actions.rs`, `kit.rs` and `kit/game.rs`); `crates/deep-input`;
  `crates/deep-show` (`input.rs`'s routing, `input/actions.rs`, `input/look.rs`, `net.rs`'s `match`, `main.rs`'s
  scenario and `planted`, `picks.rs`'s `fill_ns`); `crates/deep-net/src/copy.rs`'s report; `scripts/benchmark.mjs`;
  `scripts/proof-runs.mjs` (twins); `benchmarks/budgets.json`; the suites `541/`, `543/`, `549/` and `551/`.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and arithmetic on
them.

## What the base already does, which these tests don't credit

- **The actions control** writes a press `{action, repeat: 0}` stamped at the gesture's flick, repeats stamped at
  logic steps, and nothing when a key or a button is let go: the key-up only stops the repeats. It reads no `release`
  and no `lock_end` field.
- **The pointer lock** (#543): a press in the piece's view locks; Esc, which then reaches no action, releases it with
  cause `esc` in `pointer_lock`'s transcript and writes no entry.
- **The router** gives a press's panel the keyboard focus and sends a key to the focused panel; a key to another
  panel never reaches the piece's actions control.
- **`match`** plays scripted entries `{step, control, value}` over the test relay with `relay.latency`, predicts a
  player's input as their last one and reports `rollbacks`, `hashes` and `record.track` (#551).
- **`control@1`'s actions entry** passes the kit's five parts; its read region is 16 B.
- **A scenario with a `planted` name the base doesn't know** is answered `{"ok": false, "code": "bad_input"}`, and
  `deep-input`'s line the same; `deep-show run --planted <unknown>` is refused at startup. So no planted test passes
  on the base.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/291 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=600000 [file]
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/291/tsconfig.json
```

Each file builds what it drives once, in `beforeAll` (`cargo build --locked --bin deep-show` and, for `ac01` and
`ac07`, `--bin deep-input`: debug, default features, `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless
set), and copies the binaries into a temporary folder. No other cargo feature and no release build. The fixture
logic is WebAssembly written as bytes in `fixtures.ts`, so no assembler is built.

**Safety.** Evidence stores and the binaries are temporary folders under the system's, named `deep-291-*`, removed
after each test or file. HOME is neither read nor written; every message prints the checkout as `<checkout>`, the
temporary folder as `<tmp>` and the home folder as `~`. What is started: `cargo`, `deep-show` and `deep-input`, each a
child of the test that ends with its answer or is killed at its time limit through its own handle; nothing is
stopped by name or port. No network; no model call. `ac07`'s third test runs `git merge-base HEAD origin/main` and
`git show` of that commit's `benchmarks/budgets.json`, as #543's does, only after the task is found.

**Lints.** No comment, no timer and no wait in any file.

**Times.** With the binaries built, each file takes 4 to 8 s at the base, at a one-minute load of about 45. `ac06`
plays twelve scenarios and is listed slow; nothing is timed. `ac07`'s third test takes two readings that decide
nothing, and no file judges a time.

## The surface under test

The issue names fields, entries, tags, steps, serials, hashes, rollback counts and planted programs, and no call.
Three existing surfaces carry them, as the nearest suites drive them. **Every name marked *(chosen)* is this job's,
the smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft.** Times
are flicks (705,600,000 a second; a 60 Hz step is 11,760,000).

| Surface | Stands for | Criteria |
|---|---|---|
| `deep-show run` (one JSON scenario in, `{"ok": true, "replies": [...]}` out) | the app: the router, the input seam's test backend (its `input` events), the pointer lock, the logic module, the match over the test relay, the control kit | 1 (the body), 2, 3, 4, 5, 6 |
| `deep-input input` (#308: a session of the input module per line, at a frame rate) | the input module alone | 1 (the frame rates), 7 |

### The fields and the entries

| Field or entry | As the tests write or read it | Whose |
|---|---|---|
| An action's `release` | `actions.<name>.release: true` | the issue's |
| A look's `lock_end` | `look: {buttons: ["primary"], lock_end: true}` | the issue's |
| A release | an entry on the actions control `{t, seq, control, value: {"release": <the index its press recorded>}, writer: "you", serial}` | the value's JSON form *(chosen)*, after the base's `{action, repeat}`, `{stick, x, y}` and `{dx, dy}` |
| A lock end | an entry on the look's actions control with `value: {"lock_end": "esc"}`, writer you, Esc's serial | the value's JSON form *(chosen)*; the cause `esc` is the issue's |
| A press | `{"action": <index>, "repeat": 0}` | existing (#541) |
| Their stamps | "stamped as a press is": a release's `t` is its key-up's flick, a lock end's Esc's flick, a release written at your next input in the piece that input's flick | the issue's |
| The read region | a logic item's slot of the actions control: `u32` count, 4 zero bytes, then each entry as `u32` player, 4 zero bytes and its 16 B; a release `[3, index, 0, 0]`, a lock end `[4, 0, 0, 0]` | the issue's Fields; the slot is #541's |

An entry stamped at step k's flick is read by step k or k + 1; a test that compares two readings of one run takes
both at the same lag.

### `deep-show run`

| Call or field | What the tests send | What they read | New or existing |
|---|---|---|---|
| `deep_show` | `{session, doc, document, include: ["issues"]}` | `outcome: "presented"`, no error | existing |
| `input`, a key | `{type: "key", code, key, phase: "down" \| "up"}` to `panel` | `appended` (the entries that input wrote, in order), `serial` | existing; the entries new |
| `input`, a press | `{type: "down" \| "up", pos, button: "primary"}`; the release one flick after the press | `appended`, `serial` | existing |
| a key let go in another panel | the key-up sent with `panel: "p2"` after a press there moved the keyboard focus | `appended`: nothing | existing routing |
| `pointer_lock` | `{call: "pointer_lock"}` | `held`, `transcript` | existing (#543) |
| `track` | `{doc}` | `track`, `hash` | existing |
| `logic` | `{doc, steps, track?, timings?}` | `steps[].arrays["rules.<name>"]`; with `timings`, `steps[].fill_ns` | existing (#539, #543) |
| `match` | `{doc, steps: 360, plays: {"2": [{step, control, value}]}, relay: {seed, latency: [60, 60]}}` | `copies[]`: `player`, `rollbacks`, `hashes[{step, hash}]`, `record.track` (entries with `player`) | existing (#549, #551) |
| `registries`, `deep_kinds` | `{call: "registries"}`; `{op: "list", registry: "control@1", cursor?}` | `control@1`'s `actions` entry: its `kit.rules[{rule, verdict}]`; its `value.value` (value fields) and `value.read_region.bytes` | existing |
| scenario `displays[0].refresh_hz` | 30, 60 or 120 (with `next_vsync` one period): the app's frames a second | | existing |
| scenario `planted` | one of the names in Wrong programs | | the form existing; the names **new** *(chosen)* |
| `deep-show run --planted input_lock_end_without_serial` | a startup | the seal's refusal `{ok: false, code: "seal_refused", registry, entries, rules, …}` | the form existing (#308); the name **new** *(chosen)* |

### `deep-input`

| Call | Meaning | New or existing |
|---|---|---|
| `{op: "key", code, key, phase: "down" \| "up", t}` | a physical key to the document's actions controls; the answer's `track` holds the press and the release | existing (#541); the release new |
| `{op: "advance", t}` | frames | existing |
| the line's `planted` | `actions_repeat_for_holds` | the form existing; the name **new** *(chosen)* |

### The value fields

**`control@1`'s actions entry names tag 4's cause** *(chosen)*: the digest the read region carries is of the kind's
value fields (`kit.rs`'s `layout_of`), whose field names at the base say what each word holds for tags 0 to 2
(`"action, stick or trigger"`, …). For tags 3 and 4 to be in that digest, the second `u32`'s name holds the word
`cause`, the issue's word for a lock end's value; the read region stays 16 B and the kit's `read_region` part passes.

## Fixtures

`fixtures.ts`. The logic item `rules` (60 Hz, `reads: ["moves"]`, `reads_at` 0, `writes_at` 16,384) is WebAssembly
written as bytes. Each step it reads the slot's count (at most 16) and every entry: tag 0 sets `held[index]` to 1,
tag 3 sets it to 0, tag 4 sets `paused` to 1; it keeps the last entry's four words in `read` and the count in
`count`; while `paused` is 0 it adds 1 to `ticks`; while `held[0]` is 1 it moves `body` 0.1 m along x. The contexts
fixture's `rules` also writes `mode`, 0 before step 150 and 1 from it. Its writes are `body` (vec2), `count`, `held`
(i32 × 4), `mode`, `paused`, `read` (i32 × 4) and `ticks`, laid out in that order, which is both declaration and
alphabetical order, each on an 8-byte boundary.

| Fixture | What it holds | Files |
|---|---|---|
| Walk | a figure; `moves` with `walk` (W, `release`) | 1, 6, 7 |
| Contexts | a figure; `moves` with `north` (W, `release`) and `up` (W, `release`), contexts `walk: [north]` and `menu: [up]`, `context: "rules.mode"` | 2, 6 |
| Lock | a 3D scene of class `work_product`; `moves` with `fire` (F, `release`), `close` (Esc, `release`), one context, `look: {buttons: ["primary"], lock_end: true}` | 3, 6 |
| Focus | a 3D scene of class `work_product`; `moves` with `fire` (F, `release`), and `aim`, a point control on the plane y = 0, whose click writes the click's own entries; shown in `p1`, beside an empty panel `p2` | 4, 6 |
| Match | a figure with the walk control and the net item `match` (2 players, 60 Hz, delay 2, window 8, a hash every step) | 5 |

## Readings where the issue leaves a choice

- **"Holding W from t = 2.0 s to 3.0 s"** is a key-down at 2.0 s and its key-up at 3.0 s; "a press at step 120 and a
  release at step 180" are entries whose `t` is exactly 120 and 180 steps, as #541's suite reads a press. **"The same
  at 30, 60 and 144 frames a second"** is `deep-input`'s `fps`, the same ops each time, and one track hash.
- **"Moves it 6.0 m"**: the body is at 6.0 m (within 1e-9) at step 239, 0 m before the press, and still at step 181 on;
  so the press and the release are read at the same lag. **"Leaves the body walking after 3.0 s"**: the planted run's
  body is past 7.0 m at step 239.
- **"Picked by a logic array mode … mode set to 1 at step 150"**: the fixture's logic writes `mode` 0 through step 149
  and 1 from 150, and the test holds that first.
- **"With the pointer locked and fire held"**: a press in the view at step 200 locks; F goes down at step 250. **"One
  lock end … and nothing else for Esc"**: Esc's own reply appends exactly that entry, Esc's key-up appends nothing, and
  the track of `moves` holds fire's press, the lock end and fire's release and nothing else, though `close` binds Esc
  with `release`. **"Carrying Esc's serial"**: the entry's `serial` is the Esc input's reply's `serial`.
- **"Paused from step 300"**: the fixture's `paused` is 0 at step 299 and 1 at step 300, and its `ticks` don't move
  from step 299 to the run's end (at the base an entry stamped at step k's flick is read by step k). **"Fails, naming
  the step"**: the failure names step 300.
- **"Releases at its own key-up at step 330"**: the key-up's reply appends fire's release carrying that key-up's serial.
- **"Fails the control kit's input part, naming the entry"**: `deep-show run --planted input_lock_end_without_serial`
  is refused at the seal, naming `control@1`, `actions` and the part `input`, and its JSON holds `lock_end`.
- **"Focus moves to another panel"** is a press in an empty panel `p2` (as #543's suite moves it); **"fire is let go
  there"** is the key-up sent to `p2`. **"Nothing is written while the piece lacks focus"**: that key-up appends
  nothing and the track gets nothing from step 300 to 399. **"The click that brings focus back … writes fire's release
  first and then its own entries, all at step 400 with the click's serial"**: the press of that click appends fire's
  release first and then at least one entry of `aim`, every one at step 400 and carrying that press's serial. The
  click's release, one flick later, is a gesture of its own with its own serial (at the base too), so its entries are
  not read. **"Until then the action reads as held"**: `held[fire]` is 1 at steps 251 and 399.
- **"A two-copy match through the test relay with delay 2 and 60 ms each way"**: `match` with the net item's delay 2
  and `relay.latency: [60, 60]` (#551's: one-way, one per player). **"Player 2 holds W for 2 s"**: player 2's script
  holds the two entries a hold writes, walk's press at match step 120 and its release at 240; a match plays scripted
  entries, not keys (#549, #551). **"Takes two entries for the hold"**: player 1's `record.track` holds exactly those two
  of player 2, 120 steps apart, and the fixture logic run over that track walks the body 12.0 m, so the copy took the
  hold as a level. **"Rolls back at most twice for it"**: player 1's `rollbacks` is at most 2; player 1 plays nothing,
  so every rollback is for the hold. **"At every hash step"**: `hash_every: 1`; the copies agree at every step both
  report, at least the 244 steps through the hold. **"At each of player 2's messages over the hold … naming the
  rollback count"**: the planted copy's failure names its count, which is over 30 for the 120 steps of the hold.
- **"Every fixture above replayed at 30, 60 and 120 frames a second"**: each of the walk, contexts, lock and focus
  fixtures played in the app with its display at 30, 60 and 120 Hz, the same gestures, each 0.37 of a step after the
  step the criterion gives (still inside it), so a stamp by frames moves an entry; one `track` hash per fixture, and
  each track holds the fixture's releases (and the lock fixture's lock end). **"Another hash at 30 than at 120 …
  naming the entry"**: the planted walk fixture's hashes differ, and the failure names the first entry that differs,
  walk's release.
- **"Tags 3 and 4 match the read region's layout digest"**: the lock fixture's logic reads the lock end as
  `[4, 0, 0, 0]` and fire's release as `[3, 0, 0, 0]` in the entry's 16 B; `control@1`'s actions entry passes the kit's
  `read_region` part, its read region is 16 B, and its value fields name tag 4's `cause` (The value fields).
- **"A recorded 180 s play of the walk fixture"**: 60 holds of W of 1 s, from 1 s, every 3 s, in `deep-input` at 60
  frames a second; **"exactly two action entries per hold"**: walk's press and its release inside each hold, and no
  action entry between holds. **"Naming the action"**: the failure names walk and the hold. **"Compared with the merge
  base … on the reference Mac in the local preflight"**: `benchmarks/budgets.json` holds the task (What the
  implementer adds), which the lane's validator accepts against the merge base's file. **"Recorded as readings that
  decide nothing"**: the same play in the app; the track's bytes as the `track` call gives its entries (JSON), and the
  median `fill_ns` (#543's) of the logic steps that read the first ten releases, printed with the load, judged by
  nothing.

## Criteria to tests

A criterion's ID is `#291.` and the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed,
from the issue's body as saved. Each file's `criterion(n, text)` hashes the text it quotes and throws when it isn't
the issue's. Test count: 3 + 2 + 3 + 3 + 2 + 3 + 3 = 19.

| ID | File (tests) | What it asserts | Its wrong programs |
|---|---|---|---|
| AC1 `#291.77aab61a` | `ac01-walk.test.ts` (3) | (1) `deep-input` at 30, 60 and 144: exactly walk's press at step 120 and its release at step 180, yours, the release with its own serial; one hash. (2) The app: the same two entries; the body 0 m at step 119, 6.0 m at 239, unmoved from 181; a step of 180 or 181 reads `[3, 0, 0, 0]`. (3) Planted `actions_writes_no_release`: the judge of (2) fails "the action walk is still held after 3.0 s", the body past 7 m | the base; the plant; a release stamped at the press |
| AC2 `#291.065a800f` | `ac02-contexts.test.ts` (2) | (1) mode 0 then 1 at 150; the track holds north's press at 100 and north's release at 200 only, yours; north held through the hold and not at 201; up never held; `[3, 0, 0, 0]` read at 200 or 201. (2) Planted `actions_releases_in_current_context`: up's release is on the track and the failure names `the entry {control: moves, step 200, value {"release":1}}` | the base; the plant |
| AC3 `#291.7cf6f769` | `ac03-lock-end.test.ts` (3) | (1) Esc's reply appends one `{"lock_end":"esc"}` at step 300 with Esc's serial; its key-up nothing; the track: fire's press, the lock end, fire's release at 330 with the key-up's serial; the lock released with cause esc; paused from 300, ticks stopped; fire held through Esc, released at 330. (2) Planted `router_writes_no_lock_end`: no lock end, and the failure names step 300. (3) Without a plant actions passes the kit's `input` part; `--planted input_lock_end_without_serial` is refused at the seal naming `control@1`, `actions`, `input` and `lock_end` | the base; the two plants; Esc also passed on to `close` |
| AC4 `#291.72891131` | `ac04-focus.test.ts` (3) | (1) The key-up in `p2` appends nothing and the track nothing from 300 to 399; the press back in `p1` at 400 appends fire's release first, then `aim`'s entries, all at step 400 with its serial; the track of `moves` holds fire's press at 250 and its release at 400; fire held at 251 and 399, not at 401 and 459. (2) Planted `router_releases_at_key_up`: the failure names `the entry {control: moves, step 320, value {"release":0}}`. (3) Planted `router_drops_unfocused_release`: no release, and "the action fire is still held after step 400" | the base; the two plants |
| AC5 `#291.aae40f91` | `ac05-match.test.ts` (2) | (1) Player 1's record holds player 2's two entries, press then release, 120 steps apart; `rollbacks` at most 2; the copies' hashes equal at every common step, at least 244; the fixture logic over player 1's record walks 12.0 m. (2) Planted `net_predicts_release`: the failure names `rolls back <n> times`, n over 30 | the base; the plant |
| AC6 `#291.56c66954` | `ac06-replay.test.ts` (3) | (1) Each of four fixtures at 30, 60 and 120 Hz: its releases (and lock end) on the track, one track hash. (2) The lock fixture's logic reads `[4, 0, 0, 0]` at step 300 or 301 and `[3, 0, 0, 0]` at 330 or 331; actions passes the kit's `read_region` part; its read region is 16 B and its value fields name `cause`. (3) Planted `actions_release_by_frames`: the walk fixture's hashes at 30 and 120 differ, and the failure names walk's release as the first entry that differs | the base; the plant |
| AC7 `#291.f8f02fbf` | `ac07-budgets.test.ts` (3) | (1) The 180 s play: two action entries, press then release, in each of 60 holds, none between. (2) Planted `actions_repeat_for_holds` (deep-input's `planted`): the failure names walk and the hold from 1 s to 2 s; at least 3,600 entries. (3) `budgets.json` holds `canvas-held-input` (targets, margin 0.5, this ID, a reason naming #291) and the validator accepts it against the merge base's; the same play in the app holds two entries a hold; the two readings are printed | the base; the plant; a missing task |

### Wrong programs

Every planted name is reached the way the base's suites reach a wrong program, and the planted test drives it: the
scenario's `planted` for `deep-show run`, `deep-show run --planted` for the seal, and the line's `planted` for
`deep-input`. Each is the work with one fault, reached by no other name, flag or variable the shipped program
takes. `twins.json` maps each criterion's ID to its names. Each planted test asserts what the issue says the plant
fails with; on the base, which knows none of the names, each planted test fails where the scenario is refused.

| Name | Criterion | The work with one fault | Reached | The test that fails, and what its message names |
|---|---|---|---|---|
| `actions_writes_no_release` | 1 | letting go of a key or a button writes no release entry, whatever `release` says | scenario `planted` | `ac01` (3): "the action walk is still held after 3.0 s: the body walks on after 3.0 s and it is at 12 m at step 239" |
| `actions_releases_in_current_context` | 2 | a release resolves its action again from the key in the context current at the key-up | scenario `planted` | `ac02` (2): "the entry {control: moves, step 200, value {"release":1}} is up's release" |
| `router_writes_no_lock_end` | 3 | the Esc that ends the lock releases it and writes no lock-end entry | scenario `planted` | `ac03` (2): "the fixture logic is not paused from step 300, where Esc ended the lock" |
| `input_lock_end_without_serial` | 3 | the lock-end entry is stamped with no serial (null) | `deep-show run --planted` | `ac03` (3): the seal's refusal naming `control@1`, `actions`, `input` and `lock_end` |
| `router_releases_at_key_up` | 4 | a key let go while another panel holds keyboard focus writes its release at that key-up, to the piece | scenario `planted` | `ac04` (2): "the track gets the entry {control: moves, step 320, value {"release":0}}" |
| `router_drops_unfocused_release` | 4 | a key let go while another panel holds keyboard focus is forgotten, so no release is ever written for it | scenario `planted` | `ac04` (3): "the action fire is still held after step 400" |
| `net_predicts_release` | 5 | a copy predicts a player whose message hasn't come as having let go of every held action | scenario `planted` | `ac05` (2): "player 1's copy rolls back <n> times for player 2's hold, want at most 2" |
| `actions_release_by_frames` | 6 | a release is stamped at the first frame of the app's display at or after its key-up | scenario `planted` | `ac06` (3): "the first entry that differs between 30 and 120 frames a second is entry 1: at 30, the entry {control: moves, step 182, value {"release":0}}" |
| `actions_repeat_for_holds` | 7 | with `release`, a held key writes a repeat of its action at every logic step it is held, and no release | `deep-input`'s `planted` | `ac07` (2): "the action walk writes <n> action entries for the hold from 1 s to 2 s" |

`twins.json` lists these names under their criteria, as #541's and #543's do. These suites' names were twins laid
by `scripts/proof-runs.mjs` from `twins/<name>/lines.json`; these are names the shipped binaries take, so no
`twins/` folder is needed while every tagged test fails on the merge base, and the implementer may also lay each as
a twin of the same name.

**Sentences with no plant, each with one wrong program of this job's** (none where the base already is the wrong
program):

| Sentence | The work with one fault | The test that fails, and what its message names |
|---|---|---|
| AC1 "a release at step 180" | the release is stamped one logic step after its key-up | `ac01` (1): "the second entry is the entry {control: moves, step 181, …}, want the release of the action walk" |
| AC1 "moves it 6.0 m" | the release is read one step later than the press | `ac01` (2): "the action walk is still held after 3.0 s … it is at 6.1 m at step 239" |
| AC3 "nothing else for Esc" | after the lock end the router also passes Esc to the actions control, which writes `close`'s press | `ac03` (1): "Esc at step 300 writes the entry {…lock_end…}; the entry {…"action":1…}, want one lock end" |
| AC3 "carrying Esc's serial" | the lock end carries the serial of the press that took the lock | `ac03` (1): "the entry {control: moves, step 300, value {"lock_end":"esc"}} carries serial 1 …, want Esc's serial 4" |
| AC4 "all at step 400 with the click's serial" | the release written at the next input carries the key-up's serial | `ac04` (1): "the entry {control: moves, step 400, value {"release":0}}, written by the click, carries serial …, want the click's serial" |
| AC4 "release first" | the click's own entries are written before the release | `ac04` (1): "the click that brings focus back at step 400 writes the entry {control: aim, …}, want fire's release first" |
| AC5 "both copies' full-state hashes match" | the copy that receives a release applies it at its arrival step | `ac05` (1): "the copies' full-state hashes part at step 242" |
| AC6 "tags 3 and 4 match the read region's layout digest" | a lock end laid out with its tag and its cause swapped, `[0, 4, 0, 0]` | `ac06` (2): "the lock end, tag 4 with cause 0 for Esc: steps 300 and 301 read [0, 4, 0, 0] …, want [4, 0, 0, 0]" |

## Not tested, because no criterion reaches it

A chord's last key of several; pad buttons let go (`release` on a pad button is the same rule, and no criterion
holds a pad); a held key's repeats stopping at its release (Scope; no criterion has `release` with `key_repeat`);
releases and lock ends when focus, the window, the card or an ask take input away (#301); `toggle`; fine sticks,
radial sticks and `raw` (#302); analog triggers, remaps inside a piece and touch (#296); the web player. They are
follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- **`crates/deep-canvas-input`**: `release` on an action and `lock_end` on a look; the release and lock-end entries
  and their read-region forms; the actions entry's value fields naming `cause`; the kit's parts over releases and
  lock ends; `deep-input`'s planted `actions_repeat_for_holds`; the seal plant `input_lock_end_without_serial`.
- **`crates/deep-show`**: the router's release at your next input in the piece; the lock end on Esc; the scenario
  plants `actions_writes_no_release`, `actions_releases_in_current_context`, `router_writes_no_lock_end`,
  `router_releases_at_key_up`, `router_drops_unfocused_release`, `actions_release_by_frames` and
  `net_predicts_release`; the release entry's value through `match`'s scripted entries and a copy's record.
- **`crates/deep-net`** where the prediction lives: the plant `net_predicts_release`.
- **`benchmarks/budgets.json`**: the task `canvas-held-input` with `command: ["node",
  "benchmarks/canvas-world.mjs", "tests/acceptance/291/ac07-budgets.test.ts"]` (as #543's task runs its file),
  `margin: 0.5`, `limits: {}`, `targets: {entries_per_hold: 2}`, `criteria: ["#291.f8f02fbf"]` and an
  `initialReason` naming #291.
- Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the folder runs.

## What was not run

- No tagged test has run on a program that has the change; no stand-in was written.
- The planted programs have not run: none exists at the base.
- `ac07`'s readings have not been taken (its third test fails at the missing task on the base).
- `node scripts/repo-rules.mjs`, the studied-names check and the wait, size and comment ratchets ran and name no file
  of this folder; `alone-lint.mjs` too.
