# #1257 camera.follow: blind redraft of AC3 and AC5

This is a blind redraft of #1257's AC3 and AC5. It was written from the issue, the design and base 513165b9d, without seeing any implementation.

The suite was written without running it: at the base, `camera.follow` is not in `VERBS` (`crates/deep-canvas/src/draw.rs`), so the base refuses the fixtures' follow controls. Since then, it has run once against a built deep-show. AC3 passed and AC5 stopped at the export's `film.blank` guard; "Change after the first run" below covers the fixture change that followed. The changed AC5 fixture has been typechecked and listed only, and not run against a deep-show.

## What was read

- The issue body of #1257: its scope, fields and the seven acceptance criteria.
- The design sections the issue links, from `docs/canvas-primitives.md`: Camera `camera@1` goto and edge pan, and framing; Selection (session state); Check input: loop kinds: camera paths; Export: web player. Also the spring alias, latch and lead, the transport export frame, and Control.
- The base tree at 513165b9d:
  - `AGENTS.md`.
  - The acceptance suites `tests/acceptance/543` (camera goto: script, scenario and reduced-motion patterns), `tests/acceptance/1217` (3D fixtures, and `ac4-session.test.ts`, the used-versus-unused hash pattern) and `tests/acceptance/541-redraft-ac8`.
  - deep-show's `input.rs`, `input/camera.rs`, `capture.rs`, `placement.rs`, `main.rs` call parsing, `played.rs` and `export/run.rs`.
  - deep-canvas's `scope.rs` (picks, targets, bounds), `camera.rs` (pose JSON) and `draw.rs` (verbs and the viewer-class guard).
  - deep-canvas-input's `session.rs` (control kinds).
  - deep-canvas-scene3d's `builders.rs` (`slab@1`).

The first draft's folder, `tests/acceptance/1257/`, does not exist at the base, so nothing is imported from its `helpers.ts` or `fixtures.ts`. This suite is self-contained. Its helpers are modelled on those of 543 and 1217, with only what these tests need.

## Tests

### `ac3-distance-switch.test.ts`: `AC3 #1257.fd3e2779`

Both tests use the same setup. A still 4 × 2 × 4 m block (`slab@1`) is picked by a click at its projected near face. The `follow_mid` press then starts the follow at 1 s. The `follow_close` press comes 1 ms before frame 180's latch. The test reads every presented frame through frame 280, and a scope at every latch. Each test first checks its own fixture: the click picks the block, and the frame before the switch shows the mid distance, 8 × 3 m = 24 m.

1. **Switching mid to close eases the distance from 24 m to 9 m over 0.55 s, no frame-to-frame step larger than the critically damped spring's largest 1/60 s step.** For every frame from 180 to 280, it checks:
   - The change from the frame before is at most the spring's largest 1/60 s step over the 15 m change, about 1.049 m.
   - The distance never grows.
   - The ease is still under way 0.1 to 0.45 s after the switch.
   - The distance is within 2% of the 15 m change by the first frame 0.55 s on.
   - The distance is 9 m from 1.5 s on.
2. **Under reduced motion the switch lands in one frame.** With the scenario's `reduced_motion: true`, every frame from 180 (the first latched after the switch) to 280 shows 9 m. The scope at frame 280's latch reads 9 m too.

### `ac5-session-hashes.test.ts`: `AC5 #1257.839013b1`

1. **The input track's hash, every evaluated data hash and the export's frame hashes are equal through the session with follow used and unused.** The block circles a 50 m ring at 12 m/s. A document-class slider `lift` raises a marker. Two 100 × 0.2 × 200 m ground slabs, grass to the west of x = 0 and stone to the east, fill the frame. The session runs twice with the same number of inputs:
   - Follow used: a click picks the block, `follow_mid` is pressed at 0.6 s, `lift` is set to 0.5 at 1 s, `follow_close` is pressed at 2 s, and `lift` is set to 1.5 at 3 s.
   - Follow unused: the same, except the two presses are replaced by pointer moves in a corner away from the block.

   Before comparing, the test proves each session is what it claims:
   - The two ground halves fill the document camera's frame, and neither holds 98% of it (film.blank's coverage). This is computed from the fixture with the same pinhole projection.
   - Both clicks pick the block.
   - With follow used, the view's target is within 3 m of the block's centre at 1.8 s and 2.9 s, and the switch to close brings the camera nearer.
   - With follow unused, the camera stays at the document's pose.
   - Each track holds the slider's two entries and nothing else, stamped at or within two 1/6 s steps after their inputs.
   - The data hashes at 0.5, 1.5, 2.5 and 3.5 s all differ.
   - Each export has 24 frames, and more than 12 of them are distinct.
   - The follow presses append no entry.

   It then requires the track hash, the six data hashes and the 24 frame hashes to be equal across the two runs. On a failure it names the first difference.

## Chosen values and why

- **Criterion IDs:** `#1257.` plus the first 8 hex characters of sha256 of the criterion text, trimmed and with whitespace collapsed. `criterion()` recomputes the ID and throws if a quoted text drifts.
- **`radii: [3, 8, 20]`, `ease: 0.55`, `clear: 0.25`, `distance` mid and close:** the issue's field defaults, written out in full on both follow controls.
- **The spring.** The issue says "critically damped spring … in closed form" and "eases … over 0.55 s". The design's spring alias `{duration, bounce}` gives ω0 = 2π ÷ duration and ζ = 1 − bounce. Reading the follow's `ease` as that duration with bounce 0 gives ω0 = 2π/0.55 ≈ 11.424 rad/s and ζ = 1. From rest, the distance is x(t) = x1 + (x0 − x1)(1 + ω0·t)e^(−ω0·t). **This is an interpretation.** The issue does not name the alias.
- **"The spring's step":** read as the largest change that closed form makes over one 1/60 s frame. That step peaks at t* = h·e^(−ω0·h)/(1 − e^(−ω0·h)), where h = 1/60. It gives 15 m × (s(t* + h) − s(t*)) ≈ 1.049 m. The switch lands between frames, so a frame-aligned step can never exceed this maximum. The tolerance is 1e-6 relative.
- **"Over 0.55 s":** read as within 2% of the change 0.55 s after the switch. The closed form gives 1.4% there, and it is still clearly between 9 and 24 m from 0.1 to 0.45 s.
- **The bounding radius:** read as half the diagonal of the item's bounds box, √(2² + 1² + 2²) = 3 m for 4 × 2 × 4. The box is the one `scope.rs` uses for 3D pick targets. So mid is 24 m and close is 9 m. **This is an interpretation.** A sphere-fit radius would change these numbers.
- **Frame timing:** a 60 Hz display with `lead` 2 ms and `check` 0.5 ms, as in 543 and 1217. A frame at vsync v shows the state latched at v − lead. The switch at `latch(180) − 1 ms` is therefore first shown on frame 180 and on no earlier frame. "Lands in one frame" is checked on that frame. Frames are read from `presented`, one per vsync, and the on-screen frame at vsync k is the last presented frame at or before k.
- **The still block in AC3:** a still block keeps the distance change separate from the target's motion. The follow runs for 2 s before the switch, so the spring is at rest at mid (the closed form leaves under 1e-6 m of the 163 m to 24 m change after 2 s).
- **12 m/s on a 50 m circle in AC5:** the circling fixture AC1 names. The motion makes the frames and data hashes differ, so the equality is not trivial. A 3 m allowance on the followed target covers the spring's lag at 12 m/s.
- **6 fps over 4 s (24 frames) in AC5:** keeps the export small while covering both follow presses and both slider entries.
- **The document camera:** at (0, 110, 120) looking at the origin, fov 40°. The whole ring is in frame and the clicked face is unoccluded.
- **Click points:** projected with the same pinhole as `camera@1`, snapped to 1/64 px.
- **The unused side's pointer moves:** they keep the call count and timing equal, so only the follow presses differ between the runs.

## Change after the first run

AC3's two tests passed in the first run against a built deep-show. AC5 failed at the export step, before the hash comparison: `outcome: "failed"`, `code: "export.frames"`, with a `film.blank` issue of kind `flat` over frames 0 to 23. According to the report, about 98% of each 640 × 480 frame was the sky colour. The 4 × 2 × 4 m block, 163 m from the camera, covered about 529 px. The failure does not involve follow: the same fixture fails the same way with follow unused.

The design's export checks list `film.blank {luma: ≤ 0.06, coverage: ≥ 0.98, min: s = 0.1, except: [declared span]}`, which runs on every film export. At the base, `crates/deep-show/src/export/guards.rs` also counts a frame as blank (`flat`) when 98% of its pixels fall in one 3-code-value luma window. The fixture was at fault. It was effectively a blank film, and the guard refused it correctly.

The fix makes the frame hold real content rather than declaring the 4 s as an intended blank. A `film.blank` `except` over the whole span would tell the export that an empty film is intended. That is false for this session, and it would switch off a guard that every film export runs. The session piece now has two ground slabs (`slab@1`, 100 × 0.2 × 200 m, top face at y = 0, grass to the west of x = 0 and stone to the east). Viewed from (0, 110, 120), they cover the whole frame, half each, so no luma window holds 98% of it. A new fixture check in the AC5 test asserts this from the projection before deep-show runs.

Nothing else changed:
- The block, its ring, its speed and the camera are the same.
- The click point is the same: it still hits the block's near face, which is nearer the camera than the ground behind it.
- Every expected value is unchanged: the track entries, the six data-hash times, 24 frames, more than 12 distinct frames, and the equalities.
- The ground is static and on the document side, so it is the same in both runs, and the comparison still turns only on follow.
- AC3's still piece is not touched: it has no export.

This new fixture has not run against a deep-show.

## What could not be settled from the issue and design

- **How follow is turned on and switched.** The issue gives a `follow.distance` field but no switch event. Here each distance is a separate viewer `press` control with `verb: camera.follow`, pressed by a `control` input. An implementation that switches the distance on one control by a value would need a different fixture.
- **How the entity is picked.** Here a primary click on the block picks it, read back as `state.selection`. The design says the 3D pick is "the object-ID target".
- **Where the distance is read.** It is read from `presented` frames' `camera` (position − target), and from `state.camera` in scope replies.
- **The spring constant and the bounding radius,** as above.
- **Whether the base guards accept these fixtures.** They are checked against the base guards except for the `camera.follow` verb and its `follow` block, which the base does not know.
