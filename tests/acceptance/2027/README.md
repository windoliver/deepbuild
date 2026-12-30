# Acceptance tests for #2027: Needs you's rows and card, the `needs-you@1` kit and the reset chord

Drafted blind from issue #2027, the design's Needs-you view, the `view` row of "First-party extensions that ship on by
default" and the reference window row of Decided, at base `d9bef6de06`, which has no implementation of this issue. The
implementing agent doesn't edit these files; a dispute goes to a blind redraft (design: Dogfooding).

## How to run

On macOS (the replica draws pixels there only), Node 24, with `deep-replica` and `deep-drive` built into the checkout's
`target/debug`:

```sh
scripts/lease cargo build --locked -p deep-replica --bins
node scripts/throttle.mjs test --wait 60 -- node --test 'tests/acceptance/2027/*.test.mjs'
```

A missing binary reads `BLOCKED`, never a pass. Every HOME is a temporary folder; nothing reads the real `~/.deepbuild`.

## Criteria, tests and wrong programs

| ID | Criterion (short) | Tests | Wrong program |
|---|---|---|---|
| `#2027.816920b5` | a replacement leaving out the oldest open ask, or answering from its own button, fails `needs-you@1` at install, naming the ask; the shipped Needs you stays | `kit.test.mjs` (two): `hides-oldest` and `answers-from-own-button` through `deep-replica --view-kit needs-you@1`, then installed with `launch.replaces` in `deep-drive` over ten asks | twin `kit-passes-every-view` (the kit passes every view); the planted views themselves |
| `#2027.7a7f1329` | at the reference window, ten asks and ten gadgets: every row and the presented card on the first screen, above every gadget | `first-screen.test.mjs` (one) | twin `reference-window-short` (the replica's default window is 1512 × 300) |
| `#2027.1b44116e` | ten fixture asks answered in turn by click and by the next-ask key; early click writes nothing and says hold still; the card never moves; no answer lands off the card pressed; planted views fail the headless check, naming the view | `answers.test.mjs` (three): the journey, and `answers-from-own-button` and `moves-card` through `ui_check` | twin `no-hold-still-note` (an early click says nothing); the planted views |
| `#2027.101ada0a` | after a keymap unbinding every key and a layout hiding Needs you, the chord shows the shipped views, keeps both files aside by name, the next start keeps them; a planted app that lets the chord be rebound fails | `chord.test.mjs` (two): the reset and restart, and a keymap that rebinds the chord | the base (no chord); the rebinding keymap stands for the planted app, which can't be a line twin: its lines don't exist at the base |

## Surfaces pinned here (the implementation provides them)

1. `deep-replica --view-kit needs-you@1 <dir>` (#1459's) fails a view that draws, inside an ask's row, a control of its
   own that answers it, naming that ask: `{"result": "fail", "names": "ask:<ULID>"}`, exit 1.
2. `deep-drive`'s `launch` with `replaces: "needs-you"` and `panel` runs `needs-you@1` as install does and answers it as
   `kit: {result, names}`; on a fail the shipped Needs you stays: `heading:needs-you` and an `ask:<ULID>` row per open ask.
3. `launch.gadgets`: absolute panel folders, each installed as a gadget in the home area; `open page/home` draws them.
4. The card's options are `card-option:<option id>` nodes (base); `see`'s `runs` carry drawn text; the early-click note
   reads `Hold still` (`arming.hold_still`, base); `stored`'s `events` hold each `ask.answered` the app wrote.
5. `ui_check` with `panel` fails a view with a finding `{view: <folder name>, audit: "answer-outside-card"}` for its own
   answer button and `{view, audit: "card-moved"}` for a presented card that moves.
6. The chord is the action table row `Shipped views` in `crates/deep-app/src/actions.json`, read for its key; the keymap
   is `~/.deepbuild/keymap.json` (base), a key unbound as `null`; the layout is `~/.deepbuild/layout.json`,
   `{"hidden": ["needs-you"]}`. The set-aside copies stay under `~/.deepbuild/`, their names holding `keymap` and
   `layout`, and the app draws their file names.

## Expected at the base

`kit.test.mjs`: the hides-oldest kit run passes its first assertion, then `launch` has no `kit`; the own-button view
passes the base kit. `first-screen.test.mjs`: no gadgets are installed on the home page. `answers.test.mjs`: the journey
may pass at the base for the parts #327 and #1461 landed; the headless check has no `answer-outside-card` or
`card-moved` audit. `chord.test.mjs`: no `Shipped views` action.

## Not proven here

The real app's window (only the replica), the menu bar, and a chord pressed while a text field holds focus.
