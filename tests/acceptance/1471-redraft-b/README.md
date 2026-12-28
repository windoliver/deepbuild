# Blind redraft for #1471, criterion `#1471.69c289bd`

"A session replayed at 30, 60 and 120 fps gives one input-track hash."

## What was read

The issue, the two design sections it links (Pack: programs; Control: point), the fixed names for the pack, its widget,
its steps and its arrays, and the base commit `85e6785c48`, where the pack does not exist. At the base, for surfaces
only: AGENTS.md, `tests/acceptance/413/` and `543/` (how suites drive `deep-show run`, its `input` and `track` calls),
`tests/acceptance/1832/README.md` (the line form of a twin), and `crates/deep-show/src/main.rs`, `input.rs` and
`track_call.rs` (the scenario's `clock.refresh_hz`, the pointer and key events, the `track` reply). No implementation
of the issue, no other checkout, branch or pull request was read. The helpers are written here.

## The surface

`deep-show run`, one scenario a frame rate. Each scenario installs `packs: [{id: "deepbuild/ui", dir:
"packs/ui-1.0.0"}]`, sets the virtual display's `clock.refresh_hz` to 30, 60 or 120, and presents one 480 × 240
document naming `deepbuild/ui@1.0.0` with one item `wheel` of kind `ui.radial@1` at the view's centre and the eight
options `W, E, S, N, NE, SE, SW, NW`. The session is the same list of calls at the same flicks in all three:

| At (60 Hz steps) | Event |
|---|---|
| 12.37, 12.87 | a click 60 px from the centre at bearing 90° |
| 20.61, 21.11 | the key `4` (`code: "Digit4"`, `key: "4"`), down and up |
| 30.83, 31.33 | a click 6 px from the centre, in the dead zone |
| 40.19 to 43.58 | a hold and flick: a press 60 px out at 180°, moves at 135° and 45°, a release 70 px out at 0° |
| 60.41 | the `track` call: `{track, hash}` |

No event lies on a frame of any of the three rates, so a time rounded to a frame differs between them.

## What the test proves

At each rate the document is presented with no error, the track holds at least two entries of `wheel.point` and one
of `wheel.choice`, and the three `hash` values are equal; when they differ the failure names the first entry that
does. At the base it fails at an assertion: `deep-show run` does not take the scenario or present the document, since
`packs/ui-1.0.0` and `ui.radial@1` are absent.

## What it does not prove

Which option any event picks, what closes the wheel, or what `wheel.brain.picked` reads: those are the other
criteria's. It does not load a recorded track into a second session, read a frame, or run the widget's logic steps;
the frame rate is the scenario's display clock, not a real display.

## The planted twin

`wheel_entries_stamped_at_vsync`: an entry written on a pack widget's derived control (`wheel.point`, `wheel.choice`)
takes the time of the first vsync at or after its event instead of the event's own flick. The click at step 12.37 is
then stamped at step 14 at 30 fps, 13 at 60 and 12.5 at 120, so the three hashes differ and the test fails at its last
assertion, naming entry 0. The implementer supplies it as wrong lines (`twins/wheel_entries_stamped_at_vsync/lines.json`).

## Run it

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1471-redraft-b --testTimeout=1800000 --no-file-parallelism
npx tsc -p tests/acceptance/1471-redraft-b/tsconfig.json
```

Not run when written: this job ran no cargo, vitest or tsc (no `node_modules` in its checkout), only
`scripts/wait-ratchet.mjs`.
