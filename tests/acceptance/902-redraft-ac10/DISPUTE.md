# Dispute: the first draft takes its pictures from `eval`'s `pixels`, which draws no 3D frame

This redraft exists because of this dispute. The first draft is `tests/acceptance/902/ac10-taste.test.ts`, one test
("AC10 #902.358e9a2c the run takes screenshots of the 20-tooth gear, the 18 and 36-tooth pair meshing and the cam with
its flat follower, and a recording of the gears and the cam turning, from the renderer's own output, and the recorded
call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS"). This file and `TASTE.json`
are the work's, not the blind job's: the job wrote the other files of this folder and never saw these two.

## What fails

#902's criterion 10: "Shown to you: screenshots of the 20-tooth gear, the 18 and 36-tooth pair meshing and the cam with
its flat follower, taken by the check run from the renderer's own output, with a recording of the gears and the cam
turning, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded;
without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it".

The first draft shows its three scenes and reads each picture from `{call: "eval", doc, t, pixels: true}`. That call
rasters the session's 2D drawing (`crates/deep-show/src/frames.rs`, `eval`, `canonical_png`), at the base and on the
work. The scenes hold a camera and 3D meshes and nothing 2D, so every frame is the look's ground and nothing else, the
same bytes at every time. The run, on the work at `cb8a74b86`:

```
 × AC10 #902.358e9a2c the run takes screenshots of the 20-tooth gear, the 18 and 36-tooth pair meshing and the cam with its flat follower, and a recording of the gears and the cam turning, from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS

AssertionError: the gears turn between the recording's frames: expected 'a543451accac5c0eaf13d48b4a3696972a11d…' not to be 'a543451accac5c0eaf13d48b4a3696972a11d…' // Object.is equality
```

A base run can't show it: the test asks for mech@1 first, so at the base it stops one line earlier, on
"deepbuild/mech@1.0.0 installs from packs/mech-1.0.0". The suite's own `BASE-FAILURE.txt` says it was not run there;
its nine other files were run at the base for this change, and every test stops on that line but the straight-teeth
plant's, which the base refuses one call sooner as a planted name it doesn't know.

The design gives a 3D picture to render-back: "A 3D snapshot draws in the look its document names … at the revision's
t" (canvas primitives, Render-back). The work could make `eval` draw the 3D frame, and does not: #298's suite reads
`eval`'s `snapshots` of its 3D scenes (`tests/acceptance/298/helpers.ts`, `eval`), and would read other frames.

## How the redraft was made

Criterion 10 went to a fresh run of the suite's blind job with the same inputs: issue #902, the design and the first
suite's base, `91f756592`, which holds no mech@1. Its checkout held the first suite's shared helpers (`helpers.ts`,
`scenes.ts`, `geometry.ts`, the other criteria's tests, `lane.json`, `twins.json`, `tsconfig.json`), since they fix
how the kinds are written and placed, and neither the suite's README nor its criterion-10 test. It never saw the work,
the first draft's test or this dispute. It was given the criterion's line and told to choose the call that takes a
picture of a 3D scene from the design and the base, and to show at the base that the call draws one before relying on
it. It was not told why a redraft was asked for.

It chose `render_back`. At the base, on a `mark.box@1` turned by a driver, `render_back` drew the box and drew it
turned a second later, and `eval` with `pixels: true` drew one color over the whole frame at both times; its README
records the run. At the base its test fails where the first draft does, at mech@1's install (`BASE-FAILURE.txt`).

The job ran once more, for one line: its base run's record held the checkout's folder path, which the public text
lane refuses, and it wrote the path as `<checkout>`. No test file changed.

On the work, merged with main at `8ee7c0ae6`, it passes: 243 render-backs, three stills that are not blank, two
recordings of 120 frames in which every frame differs from the one before, and the recorded call on exactly those
five files by hash.

## What is decided, and what is yours

The first draft's file is kept by hand in `scripts/lanes-lists.mjs`; the redraft runs in its place. This is the one
dispute that comes to you (design: Dogfooding): take the redraft's reading of criterion 10; or hold the first draft,
which needs `eval`'s `pixels` to draw a 3D frame, a change #298's suite would see.

The taste call itself is `looks_right`, made by the implementing agent on your delegation (AGENTS.md, Delivery) and
recorded in `TASTE.json`; you overrule it by reopening.
