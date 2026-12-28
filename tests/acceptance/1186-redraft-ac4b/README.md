# Blind redraft b of #1186.f4c295fb: hand entries carry no gesture serial

Written blind on December 11, 2026, from issue #1186's body, the words of #310, #76, #3267 and #3347, the design
(`docs/technical-design.md`: Control and input track, Device bridge, Device gate and capture, Privacy;
`docs/canvas-primitives.md`: Control: device, Control: device bridges, Device gate, Capture, Input track, Question
card), `AGENTS.md` and the base `974eb6fc0` with the first draft (`37deb4ec72`, `tests/acceptance/1186/`)
cherry-picked on it. No implementation, pull request, issue comment, other branch or other redraft was read; nothing
implements #1186 in the tree this was written in. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to another blind redraft.

It replaces both tests of the first draft's `ac04-no-serial.test.ts` and keeps their names, each starting
`AC4 #1186.f4c295fb`.

## What was read

- The first draft: `README.md` (the surface under test), `helpers.ts`, `fixtures.ts`, `ac04-no-serial.test.ts`,
  `ac03-camera-session.test.ts`.
- At the base: `crates/deep-show/src/ask.rs` (#384's `ask`), `crates/deep-show/src/hub.rs` (`card_at`, the card's
  `press`), `crates/deep-show/src/placement.rs` (`card_with`: presented at the first vsync at or after the ask, armed
  0.5 s later, placed at the window's centre), `crates/deep-show/src/present.rs` (`card_reply`),
  `crates/deep-show/src/input/look.rs` (the pointer lock and the card), `crates/deep-show/src/gate.rs` (`play` with a
  serial, `gate`), `crates/deep-show/src/ring.rs` (`route`: a press gives its panel focus and a serial),
  `crates/deep-show/src/input/device.rs` (`bridge_call`'s `aim`); the suites `tests/acceptance/207/ac07-no-serial.test.ts`
  (the aim targets) and `tests/acceptance/498/gate/silent.test.ts` (your click's serial given to Play).

## What changed from the first draft, and why

- **The card.** The first draft made "an ask's card" with `{call: "ask", panel: "p3", …}`. That call is #384's
  point-and-ask: your own words to an agent, typed in a panel's ask box. It opens no card, main refuses it with
  `not_presented` in a panel that shows no document (`p3` showed none), and an ask in any panel first releases every
  look in every panel. An ask's card is the question card (#400, #327), which the scenario's `card` field puts up:
  here at 0.5 s (the first draft's `scenario(…, {cardAt})`), and `{call: "card"}` reads its state, states and answer.
  Panel `p3` is gone.
- **The aim targets.** They are #207's names for serial-gated targets (`tests/acceptance/207/ac07-no-serial.test.ts`):
  `{play: "p2"}` for the strip's first gesture and `{answer: "yes"}` for the question card's option, in place of the
  first draft's `{ask: panel}`. The `aim` and `aimed` calls are the first draft's (README: Aiming the camera's entries)
  with these targets, and a refused `aim` call is now a failure that names it.
- **The pinch while the card is up.** Showing the question card stops the camera session (criterion 3), so the card
  goes up first, at 0.5 s, and your press of the camera control at 1 s starts the session while the card is up and
  unanswered: a press in the piece's view gives it focus and a serial (`route`), as the second press after the card does
  in criterion 3. The criterion's planted router can only answer the card if camera entries arrive while it is up, so a
  right program takes that press. The pointer lock's refusal to lock while a card is asked (#543's `lock_look`) is not
  the camera's rule: the issue lists what ends the camera session, and what starts it. The pinch is the clip's from
  14 s (scenario 15 s on); its entries from 15.2 s to 17 s are aimed at the card's option `yes`, and at 15.1 s the card
  must read presented or armed with no answer, so the pinch is made while it is up.
- **"Until the press".** The first draft only showed the strip in `p2` silent. Here the gate of `p2` is suspended and
  granted by nothing before the camera's press, after the open hand's entries (2 s to 4 s) were aimed at its Play and
  after every aimed entry; then your click in `p2` at 18.3 s and Play with that click's serial start it, `running` and
  granted by that serial. A run's calls are fixed before it starts, so the same scenario runs twice: the first run gives
  your click's serial, and the second, the same calls with Play and the gate after it, must give the click the same
  serial.

## Tests (`ac04-no-serial.test.ts`)

| Test | What it holds |
| --- | --- |
| `AC4 #1186.f4c295fb a pinch on the clip made while an ask's card is up answers nothing, a sound strip waiting on its first gesture stays silent until the press, and no hands@1 entry carries a gesture serial` | Entries aimed at the card's option and at the strip's Play each refused `no_serial`, none reached; the card unanswered; the strip suspended and granted by nothing until your press of Play starts it; hands@1 entries on the track, none with a serial |
| `AC4 #1186.f4c295fb a planted router that gives camera entries a serial answers the card and fails, naming the entry` | `router_gives_camera_serial`: the card is answered, and a failure names the hands@1 entry by its seq that answered it |

## Run

```sh
CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1186-redraft-ac4b --no-file-parallelism \
  --testTimeout=1200000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1186-redraft-ac4b/tsconfig.json
```

macOS with the Vision framework, Node 24 or later, cargo. It builds `deep-show` with `--features camera-clip` once (the
first draft's `prebuild`) and copies it out of `target/`; each run plays the drawn clip (#3347) through `camera.clip`
from the camera's press. Files go to temporary folders named `deep-1186-*`, removed after each test. No network, no
model call.

`lane.json` runs the folder alone. `BASE-FAILURE.txt` holds the base run.
