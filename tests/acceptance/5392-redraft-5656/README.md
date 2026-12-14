# Blind redraft for #5392: a heightmap plate plays in the web player, read back past the page's `img-src` policy

Redrafts only criterion `#5392.a5601906` of `../5392/` after a dispute on PR #5656. Written blind, from issue #5392, the
docs and code at the base commit `5f4657f3b4`, and the original blind suite (`ea4713b474`, `tests/acceptance/5392/`). No
other branch, pull request, worktree or stash was read, and no `crates/deep-player` change past the base. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #5392 (`gh issue view 5392`), its criteria only: `#5392.a5601906` Set the terrain reader from the bundle's
  store, so a heightmap plate plays in the web player as it draws in the app.
- The original suite `tests/acceptance/5392/` at `ea4713b474`: `README.md`, `helpers.ts`, `plays.test.ts`,
  `own-test.test.ts`, `lane.json`, `tsconfig.json`.
- At the base: `tests/acceptance/172/helpers.ts`, `tests/acceptance/5328/helpers.ts`, `tests/acceptance/1042/`
  (`web.ts`'s `canvas`, which reads the canvas with `toDataURL` and decodes the base64 in node), and
  `crates/deep-show/src/export/web.rs`'s page policy.

## The dispute

The original `shownFrame` read the canvas with `toDataURL('image/png')` and then, inside the exported page, loaded that
`data:` URL into an `Image`, `decode()`d it and drew it to a 2D canvas to count pixels with alpha set. The exported page's
Content-Security-Policy says `img-src 'self'` (`web.rs`, the `policy` string), so the page refuses a `data:` image,
`decode()` rejects, the count stays 0 and both tests answer BLOCKED on every machine. On the Mac, the same page's
`toDataURL` after the same two seeks gave an opaque 320 × 240 PNG showing the strips. The fixture, export, strip
reading, flat twin and expected heights are not disputed and are reused unchanged.

## The second dispute

On the Mac (run mac5392c) both tests passed at the head, and at the base the heightmap test failed and the twin passed,
as expected. The file then failed in teardown: #172's `useBrowsers` closes each page with `done`, whose `chrome.close()`
SIGKILLs Chrome's group and at once removes its profile with no retry. A Chrome process still writing there made that
`rmSync` throw ENOTEMPTY, so `done` never reached `server.stop()` and the vitest fork hung to its bound. #172's helpers
are another suite's and stay as they are. This folder keeps its played pages with its own
`usePlayedPagesClosedAfterFile`, whose `closePlayedPastProfileRace` calls #172's `done` and, on ENOTEMPTY only, waits a
second, removes the path the error names with retries, and still stops the server. Any other error still throws. The
criterion's checks are unchanged.

## The surface

Unchanged from `../5392/`: #5328's terrain plate (`../5328/helpers.ts`), put in the evidence store and exported with
`video.codec: web` through `deep-show run` (`../5392/helpers.ts`: `heightmapInStore`, `plateDoc`, `exportPlate`), played
in headless Chrome with WebGPU (`../172/helpers.ts`: `play`). In one task of the page the player is sought to 1.5 s and
then 1 s, must draw a frame on each (`probe().frames` up by two), and its canvas is read with `toDataURL`.

Only the readback changes (`helpers.ts`): the page returns the data URL, and node decodes its base64 to PNG bytes,
inflates and unfilters them (`setPixelsOf`) and counts pixels with any byte set. None set answers BLOCKED; otherwise the
same bytes are read as #5328 reads a frame (`readFrame`) and the strips are judged. Nothing is decoded inside the page,
so its image policy plays no part.

## Criteria to tests

| ID | File | Test |
|---|---|---|
| `#5392.a5601906` | `plays.test.ts` | The heightmap plate played in the web player: each strip stands at 5, 1, 7 and 3 m within 0.4 m. |
| `#5392.a5601906` | `plays.test.ts` | Planted twin: a flat 3 m plate played the same way reads 3 m on every strip and fails the heightmap's heights on strips 0, 1 and 2. |

`#5392.6c3aa6cd` is not disputed; `../5392/own-test.test.ts` still covers it.

## Run it

Needs `../5392/` beside this folder, Node 24, the pinned toolchain, `npm ci` once, and Google Chrome whose headless
WebGPU canvas reads back (the Mac). The folder runs alone (`lane.json`).

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --no-file-parallelism --root tests/acceptance/5392-redraft-5656 plays.test.ts --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5392-redraft-5656/tsconfig.json
```
