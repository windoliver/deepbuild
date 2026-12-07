# Dispute: the first draft's AC1 and AC2 fixtures could not size their passes

This redraft exists because of this dispute. The first draft is `tests/acceptance/1657/ac1-live-passes.test.ts` and
`tests/acceptance/1657/ac2-deep-show-pass-time.test.ts`; its AC3 file stands. This file is the work's, not the blind
job's: the job wrote the other files of this folder and never saw this one.

## What fails

Both first-draft files fail on the work on an Apple M5 Max, before they read what their criterion judges.

- **AC1.** `calibrate` reads `fixture.fbm_elements@1` at under 1 ns an element, so `1 ms ÷ measured_ns` is past
  `check_operator`'s element limit and the fixture is refused before any live frame:

  ```
  {"outcome":"refused","issues":[{"code":"operator_limit","severity":"error","path":"elements","message":"elements is 1 to 1048576"}]}
  ```

- **AC2.** The first draft's `flip` rect has no `layer`, `at` or `paint`, so it never becomes a mark: every `settle`
  sample uploads 0 bytes, `marks` stays `{"marks2d.frame": <washes>}`, and the bench pass draws nothing. With 4, 100,
  2000 and 7817 washes the pass reads 0.005 to 0.015 ms, so the second `settle` is never sized to about 1 ms and the test
  reads INCONCLUSIVE:

  ```
  INCONCLUSIVE: 7817 washes didn't size the pass to about 1 ms: the calibration code reads 0.013375 ms
  ```

Separately, every deep-show `settle` panicked at the merge base (`Cannot get non-existent resource TextureViewId(1,1)`
in `deep_shell::ui::render::picture_group`): the bench window composited on a device other than the bench view's. The
work fixes that in `Painter::open`; it was main's, not a test's.

## The redraft

The blind job was given the issue, the design, the base `baccfe4bf` and the three facts above, and no implementation.
It sizes AC1's passes with `repeat@1` trips of the calibration fixture within the element limit, slides the box so
every live frame runs the passes, flips a rect inside the washes' layer so each patch redraws the whole board, and adds
AC1's twin on a live-meter plant (`deep-gpu --planted resolves_in_pass_encoder`).
