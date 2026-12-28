# Blind redraft of #1186's criterion 4: no gesture serial on hand entries, with an ask's card up

Written blind on December 11, 2026, for a dispute over the first draft's `tests/acceptance/1186/ac04-no-serial.test.ts`,
from issue #1186 (its body only: opening paragraph, Privacy line, Scope, Fields, the eight acceptance criteria and
Proof), its epic #310 and parent #76 for their words only, #3267 and #3347, the ten design sections the issue links,
`AGENTS.md` and the base commit `974eb6fc0` with the first draft (`37deb4ec72`, tests only) on it. No implementation
existed in this tree, and no other branch, commit, pull request, issue comment, worktree or session was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

Criterion 4, `#1186.f4c295fb`, word for word: "A pinch on the clip made while an ask's card is up answers nothing, a
sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial;
a planted router that gives camera entries a serial answers the card and fails, naming the entry".

## The dispute

The first draft raises "an ask's card" with `{call: 'ask', panel: 'p3', …}` in a panel `p3` that presents no document,
and expects no `code`. At the base that call is #384's point and ask (`crates/deep-show/src/ask.rs`, `Hub::ask`): your
own words to an agent from a panel's ask box. It opens no card, it is refused `not_presented` in a panel that presents
no document, and in any panel it first releases every look in every panel (`release_looks(None, "ask", …)`), so it
takes input from the piece too. No correct program passes that test.

## What was read

- The issue, #310, #76, #3267 and #3347 as `gh issue view` gave them.
- The design sections the issue links (`node scripts/design-section.mjs <doc>#<anchor>` for each, since `--issue 1186`
  answers that the issue is not open): Control and input track, Device gate and capture, Privacy, Seam and backend:
  device classes, Control: device, Control: device bridges, Device gate, Capture, Input track, Inset. Beside them, in
  the tree: `GLOSSARY.md`'s Ask, and the design's Question card and Input router sections and its lines on the ask's
  card in Needs you.
- At the base: `crates/deep-show/src/ask.rs` (`Hub::ask`), `hub.rs` (`Card`, `Slot`, `card_slot`, `card_at`, the card's
  `press`), `placement.rs` (`card_with`, `CardState`), `present.rs` (`card_reply`), `input/look.rs` (`card_asked`,
  `card_releases_looks`, `lock_look`), `input.rs`, `capture.rs` (`arrive`), `gate.rs` (`play`, `gate`),
  `input/device.rs` (the `bridge` call's `aim`), `main.rs`'s `card` scenario field; the suites `207/` (its AC7 and
  README), `400/`, `507/` (`ac4-asks.test.ts`, `helpers.ts`), `543/` (`ac04-release.test.ts`) and `393/`; the first
  draft's `README.md`, `helpers.ts`, `fixtures.ts`, `ac03-camera-session.test.ts` and `ac04-no-serial.test.ts`;
  `tests/fixtures/hands@1/open-fist-pinch.mjs` and its statement.

## The surface chosen for "an ask's card"

**An ask's card is the question card that shows an ask, raised by #400's scenario `card` before the camera's press.**

- The glossary's Ask is something raised for you to decide; the design's Question card is `{card, ask, …}`, and the
  design opens "the ask's card" in Needs you. The base gives it as #400's scenario field `card: {ask, question,
  options, size, at}`, placed by the shell, with `states` (presented, armed, answered) and an `answer`, read by
  `{call: "card"}`. The first draft's helpers raise it with `scenario(…, {cardAt})`, as its criterion 3 does.
  #207's AC7 suite at the base aims device entries at this card as `aim: {answer: <option>}`.
- **Why the card is up while the camera runs.** Criterion 3 says showing the question card after the press stops the
  session, "and a second press starts it again", with the card still up: nothing in criterion 3 answers it, and the
  first draft's criterion 3 test presses again at 4 s with the card it showed at 3 s still open and wants the session
  running. So a press in the piece's view while an ask's card is up takes input back from the card and starts the
  session. That is the only way a pinch can be made while the card is up, and the only way a planted router could
  reach the card at all. Here the card comes first, at 0.4 s, presented then and armed by 0.9 s, and the camera's one
  press is at 1 s. One start means the clip plays from 1 s, so its pinch (14 s on the clip) falls at 15 s on, and
  nothing rests on whether a restarted session plays the clip from its start.
- **Not taken.** #384's `ask` (the dispute above). #393's reserved slot (`card: {rect}`): at the base it has no states
  and no answer, so nothing could answer it. Present mode on one display with the card on the other (#507): it needs a
  piece with stage markers and a full-screen pop-out carrying an earlier run's serial, and at the base an open card
  releases the pointer lock on every display (`card_asked`), so a camera stopped "as the pointer lock does" would stop
  there too.

## Run

```sh
CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1186-redraft-ac4 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1186-redraft-ac4/tsconfig.json
```

It imports the first draft's `../1186/helpers.ts` and `../1186/fixtures.ts` and changes nothing there. It needs what
they need: macOS with the Vision framework, cargo, Node 24. It builds `cargo build --locked -p deep-show --bin
deep-show --features camera-clip` once in `beforeAll`, copies the binary into a temporary folder, and builds #544's
assembler for the fixture's logic into `target/acceptance-1186-wat/`. It runs alone (`lane.json`): it builds with
cargo and runs the hand-pose detector over the clip, twice, once on the planted router. Evidence stores and binaries
are temporary folders named `deep-1186-*`, removed after each test or file; messages print the checkout as
`<checkout>`, the temporary folder as `<tmp>` and the home folder as `~`. Nothing is stopped by name or port; no
network, no model call. Every track comes from the drawn clip (#3347: `drawn`); nobody is recorded.

## The surface under test

The first draft's README defines every name used here: the test camera `camera.clip` (`clipCamera`), the press on the
camera control (`Script.press`, an `input` down with `aim: {camera: "hands"}`), `camera_state`, `track`, the plant
`router_gives_camera_serial` reached by `deep-show run --planted router_gives_camera_serial`, and #207's `open`
strip and `gate`. One change to its `aim` call:

- `{call: "aim", panel, control, aim: {play: panel} | {answer: option} | null}`: from `at`, the router hands each
  `hands@1` entry the camera writes for that control to the target, as it would an input, until the next `aim` for it.
  `{play: panel}` is the strip's first gesture in that panel (#207's, unchanged); **`{answer: option}`** is the
  question card's option, as #207's `bridge` `aim` names it, in place of the first draft's `{ask: panel}`.
- `{call: "aimed", panel, control}` → `{aimed: [{entry: {seq, serial}, target, code?: "no_serial", reached?: bool}]}`,
  unchanged: every entry handed to a target, with the target's answer.

The scenario: #207's one display of 1512 × 982 points at 2×, 120 Hz; the fixture (`handsPiece`) in `p1` (0, 0, 480,
240) presented by `sess-1186`; #207's strip in `p2` (480, 0, 480, 240); the card of `ask:01JB1186A000000000000001`
with the options `yes` and `no`, measured 420 × 220, asked at 0.4 s. With no input before it, the shell places it
centred on the main window, clear of `p1`, where the press lands at (24, 24).

## Readings

- **"A pinch on the clip made while an ask's card is up answers nothing."** The clip's pinch is from 14 s on the clip,
  15 s on in the scenario; the camera's entries from 15.2 s to 17 s are aimed at the card's option `yes`. The card must
  be armed when the pinch starts (its last state at or before 15.2 s is `armed`), so a refusal can't come from a card
  that isn't answerable; the camera session must be running for the fixture at 16 s; at least one entry aimed at the
  card must be a seen hand's (not `lost`); every one must be refused `no_serial` and not reached; and at 20.1 s the
  card has no `answer` and no `answered` state.
- **"A sound strip waiting on its first gesture stays silent until the press."** As the first draft reads it: #207's
  strip in `p2`, opened at 0.1 s; the camera's entries from 17.5 s to 19.5 s are aimed at its first gesture, each
  refused `no_serial`; its gate is `suspended` and granted by nothing before the camera's press (0.3 s) and after all
  the hand's entries (20 s). The press is in `p1`, so it grants `p1`'s gate, not `p2`'s. The strip's entries come after
  the pinch, not before it as in the first draft, so a planted router whose serial entries take focus to `p2`, and so
  stop the camera (criterion 3), still reaches the card first.
- **"No hands@1 entry carries a gesture serial"**: every entry of the `hands` control on the track at 20.3 s has a null
  serial.
- **"A planted router that gives camera entries a serial answers the card and fails, naming the entry"**: on
  `router_gives_camera_serial` the card must end answered, and the failures must include one that starts with the
  entry's name (`the hands@1 entry seq <n> …`, the first draft's `named`) and says it answered the card.

## Criteria to tests

| ID | File (tests) | What it holds |
|---|---|---|
| AC4 `#1186.f4c295fb` | `ac04-no-serial.test.ts` (2) | (1) With the card up and armed and the camera running, the pinch's entries aimed at the card's option and the later ones aimed at the strip's first gesture are each refused `no_serial`; the card stays unanswered; the strip's gate is suspended, granted by nothing, before the press and after; no entry on the track carries a serial. (2) `router_gives_camera_serial`: the card is answered and a failure names the entry by its seq |

Wrong programs: the planted router; a router that lets a serial-less entry through to the card or the strip; a camera
that stops, or never starts, on a press while the card is up (the right-program test then finds the session stopped
and nothing aimed at the card); an entry stamped with a serial anywhere on the track.

## Not tested, because criterion 4 doesn't reach it

A port's Connect and a panel's raw input (Scope names them; #207's criterion 7 tests them for a bridge); a press in
`p2` starting the strip; the card's answer by your own press.

## The base run

`BASE-FAILURE.txt`: the one run at the base, through the throttle, got no test grant in its 60-minute wait (load 135
to 332), so it is INCONCLUSIVE and no test ran. It records the command, the date, the machine, the load and the
failure the base is expected to give, unconfirmed: deep-show declares no feature `camera-clip`.
