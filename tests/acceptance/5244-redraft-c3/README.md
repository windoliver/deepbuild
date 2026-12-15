# Blind redraft for #5244's third criterion: a shot's own look

Written blind from issue #5244 and base commit `eeaf0d91bf` ("Merge pull request #5426 …"). #5244 links no design
section. No pull request, branch or other `tests/acceptance/5244*` folder was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof).

## Why a redraft

The first suite took its expected frames from `deep-gpu run`'s `live` call. That call's 2D path draws only the call's
look and plays no shot, so its frames never showed a shot's own look and every test read BLOCKED.

## The expected value

The issue's Expected: a still, an export frame and each side of seek against play pick the paper as the live view
does, proven against `deep-gpu`'s frame by pixel hash. The base's `deep-gpu` surface that plays a 2D film with shots is
the `film2d` call (`crates/deep-gpu-layer/src/film.rs`): the film in the app's window. Its `looks` field names the looks
the document's shots take, and a frame inside a shot draws that look's page (#462). Each captured frame's `final` PNG,
decoded to RGBA, is the expected value.

## Fixtures

- `shot-film.json`: a 480 × 270 film with nothing on its page; one shot `sheet` holds the 2D camera from 0 s to 2 s
  and names the look `shot-sheet-5244`.
- `document-look.json`: the document's look, #2411's cream paper with cold-press tooth and age.
- `shot-look.json`: the shot's look, a lagoon paper with laid tooth and no age.

Neither look has a light, and the shot holds the camera level, so lamps and roll (#5244's other criteria) don't
decide these tests. deep-show gets both looks as evidence-store assets, named by their IDs.

## Tests

- `still-export.test.ts`: a png still at 1 s and the four png_seq frames of [0.5 s, 1.5 s) at 4 fps equal the window's
  frames by the SHA-256 of their RGBA rows.
- `seek-play.test.ts`: `determinism` at 0.5, 1 and 1.5 s; each side's `pixel_hash` equals deep-show's GPU
  `pixel_hash` of the window's frame.
- `planted-twin.test.ts`: the wrong program draws the document look's paper inside the shot. Its frames are deep-show's
  stills of the same film with the shot's `look` removed. They must be rejected against the window's frames.

## Guards (BLOCKED, never a pass)

- The window's frame of the shot must show a sheet: at least 32 colors, 5% of pixels off the most common one.
- The window must draw a different frame when the shot names no look.
- deep-show's still of the film whose shot names no look must equal the window's frame of that film. Otherwise the
  two surfaces disagree on the document's paper, which the suite can't use to read the shot's look.

Off macOS every test fails `INCONCLUSIVE:`.

## Run them

Each file builds `deep-gpu` and `deep-show` itself (`cargo build --locked`, honoring `CARGO_TARGET_DIR`), so the
folder runs alone (`lane.json`).

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/5244-redraft-c3 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5244-redraft-c3/tsconfig.json
```

Expected at the base, from reading the code and not from a run: the guards pass, the twin test passes, and the two
criterion tests fail at `none`. The base's `film_rgba` draws each side's paper from the document's look
(`Hub::ground_of`), not from the shot's.
