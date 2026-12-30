# Second blind redraft (ac3b) of #2027's answered-in-turn test

Written blind at base `d9bef6de0` from issue #2027's body only (Scope, Fields, acceptance criteria, Proof), the design
sections `node scripts/design-section.mjs --issue 2027 --all` prints (First-party extensions that ship on by default:
the `view` row; Decided: "Clicks on the question card"; Needs-you view), the design's Trusted ring row and "One list
and one page" bullet, `AGENTS.md`, and at the base: `tests/acceptance/1462/helpers.ts` (whose `Drive`, builds and
judges this suite imports) and its fixture, `tests/acceptance/1461/helpers.ts`, `tests/acceptance/2354/`,
`tests/acceptance/1454-redraft-5595a/`, `tests/acceptance/1498/` (README, `helpers.ts`'s drag),
`crates/deep-replica/src/drive/mod.rs` (`act`, `launch`), `crates/deep-app/src/{card,arming,question,actions}.rs`,
`actions.json`, `copy/en.json` and `Cargo.toml`'s features. No implementation, branch, PR or earlier draft of this
criterion was seen. The implementing agent doesn't edit these files; a dispute goes to another blind redraft.

## Criterion, test and twin

| Criterion | Test | Twin (`twins.json`) | What the twin plants |
|---|---|---|---|
| `#2027.1b44116e`, its answered-in-turn half: "In the replica at the reference window, ten fixture asks are answered in turn, by click and by the key that walks to the next ask: a click before a card arms writes nothing and shows the hold-still note, a presented card never moves while its view is open, and no answer lands on a card the pointer wasn't on at mouse-down" | `in-turn.test.ts` | `card-answers-on-release-alone` | The card's option takes its press on the mouse-up alone (`on_mouse_up` in place of `on_click` in `crates/deep-app/src/card.rs`), so a press begun off the card and released on an armed option reaches `pressed` with no down on it, goes to the OS confirmation, which the `test-confirm` file says yes to, and sends `ask.answer` |

The planted-view half ("a planted view that draws its own answer button, or moves a presented card, fails the headless
check, naming the view") is not this suite's.

## How each clause was read

- **"In the replica at the reference window"**: the real `deep-drive` built with `deep-app/test-confirm`, launched on
  this folder's fixture with `size: [1512, 982]` (the issue's reference window, #1454's 1512 × 982) and Needs you in the
  center, driven over its stdin. Every input is `source: "hid"`, your hardware ("Hardware input answers the card: the
  pointer and keys", Decided: Clicks on the question card).
- **"Ten fixture asks"**: `fixtures/ten-asks.events.jsonl`, ten sessions in two projects, one open `choice` ask each,
  two options, each ask older than the next and with an earlier deadline, in the event form of #1462's fixture.
- **"Answered in turn, by click and by the key that walks to the next ask"**: the window opens on the first open ask
  ("The window opens on the first open ask", One list and one page); each card is answered by a click on its second
  option; then the Next ask action's key, read from `actions.json` (⌘J at the base; "A key walks to the next ask",
  the `view` row), must present the next ask in fixture order, oldest first, until all ten are answered. Each answer
  must send exactly one `ask.answer` of that ask with that option, read from `see`'s `hub` list.
- **"A click before a card arms writes nothing and shows the hold-still note"**: right after the key presents a card,
  before its 500 ms (`arm_after`) has run, a click on an option. The card must not already read `armed`; no write may
  reach the hub (every `see` `hub` call but a read, #1462's `writes`); and the card's words must hold the app's own
  `arming.hold_still` text ("Hold still" at the base). The card the window opens on is judged this way only when it
  isn't armed by the first look, since the launch's own frames may have run its interval.
- **"A presented card never moves while its view is open"**: the test reads the bounds of the node `question-card` in
  the replica's snapshot when the card is presented and again at every later look in its view (after the early click,
  every 100 ms while it arms, after the off-card press, and when it is armed again before the answer); each must equal
  the first, exactly. The view is open from its presentation to its answer. Design words: the Trusted ring row ("The
  card counts as shown only once it's on screen, arms after a short interval, re-arms when it moves, is covered or
  changes"), the `view` row ("the one you pick, or the next, presented on its question card beside them"), and One
  list and one page ("pages, the list, resizes and selection don't animate"). The looks span the previous answer's
  arrival, which takes that ask's row out of the list beside the card.
- **"No answer lands on a card the pointer wasn't on at mouse-down"**: once the card is armed, a drag pressed down on
  the ask's page left of the card (midway between the page's left edge and the card's), at the card's middle height,
  and released on the centre of the option. Nothing may be written and the card may not read `answered`; the card
  must then still arm and take the real click. Design and base words: arming's rule that "its down falls on an armed
  option" and "the card stays armed through release on that option" (`crates/deep-app/src/arming.rs`, Question card).

## Surfaces relied on

All are at the base: `launch` with `from: "fixture"`, `fixture`, `center` and `size`; `act` `click` on a locator and
`drag` from `point` to `to_point`, each with `source: "hid"`; `act` `press`; `wait_for` on the virtual clock; `see`'s
`snapshot`, `hub` and `address`; the card's node `question-card` with its arming state as value; options
`card-option:<id>`; the page's node whose id is its address (`ask/<ULID>`, as #1461's suite reads it); the action
table's Next ask key; the copy key `arming.hold_still`. A `see` without a `hub` list is `BLOCKED`, never a pass. No
surface is pinned that the base lacks.

## How to run

macOS, Node 24, cargo on `PATH`:

```sh
npm ci
scripts/lease cargo build --locked -q -p deep-replica --bin deep-drive --features deep-app/test-confirm
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2027-redraft-ac3b --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/2027-redraft-ac3b/tsconfig.json
```

The test builds `deep-drive` itself through #1462's helpers (the plain build, then the `test-confirm` one, copied to
`$TMPDIR/dd1462-bin-<uid>/`, then the plain one again), so a twin's source is the one it runs. Off macOS it is
`BLOCKED`. Its HOME is a temp folder under `/tmp`; the replica is stopped by its PID; no network, no model, no window.
Vitest writes `node_modules/` under `--root`; delete it before committing. Never run by this job: no build or test runs
on this machine except through the coordinator.
