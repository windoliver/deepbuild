# Acceptance tests for #1270: views in links, Share and Go to in the web player

Written blind from issue #1270 (its Scope, Fields, six acceptance criteria and Proof line), the design sections it
links and the base commit `8e14a71eb6` ("Merge pull request #5769"), by a job that never saw an implementation of
#1270; none existed on the base, and no other branch, worktree, pull request or stash was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- Issue #1270, and `node scripts/design-section.mjs --issue 1270`: Export: web player; Camera `camera@1`: goto and edge
  pan; Selection (session state). AGENTS.md.
- The coordinator's surface brief: pan and zoom on the index page, `#view=`, `probe().camera` and `probe().view`, the
  Share button and its field, `viewer_tools.goto` and the Go to field and list, the two planted twins.
- For surfaces only, read-only, at the base: `tests/acceptance/172/` (`helpers.ts`, `links.test.ts`, `probe.test.ts`,
  `taste.test.ts`, `TASTE.json`, README), `tests/acceptance/2856/` (README, `helpers.ts`, `taste.test.ts`),
  `tests/acceptance/5633/` (README, `twins.json`, `lane.json`), `tests/acceptance/169/helpers.ts`,
  `tests/acceptance/1040/taste.test.ts`, `crates/deep-player/web/element.js` (`#link`, `#notice`, `probe()`),
  `crates/deep-player/src/page.rs` and `play.rs` (`probe`'s `track_hash`, `entries`, `values`),
  `crates/deep-canvas/src/scope.rs` (`Scope::new`, `zoom_at`, `frame`) and `camera.rs` (`Pose`, `user.zoom`,
  `user.pan`, `zoom_rate`), `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` and
  `scripts/twins-lint.mjs` (`twins.json`), `scripts/alone-lint.mjs` and `scripts/lanes-lists.mjs` (`lane.json`).

Code was read only to learn the surfaces, and `crates/deep-canvas-marks/looks/clean.json` for fill roles that show on
the map. Every expected value comes from the issue and the brief.

Before the base run, two throwaway scripts (not committed) tried the test's driving. On a hand-written page in headless
Chrome: a clipboard write after `Browser.grantPermissions` reads back, one after `clipboard-write` is denied rejects
with `NotAllowedError`, and typing, select all and Backspace reach a search field as input events. On the plain map
exported at the base and served: the canvas (its 1200 × 750 frame in a 1280 × 800 box) took one press, 12 moves with
the primary button, one release and one wheel of deltaY −100, `history.length` stayed 2, and the whole-page
screenshot came back.

## The surface under test

`deep-show run`'s web export (#172's `exportOnce`, `webReceiptOf`, `bundleFailures`), the bundle served and played in
headless Chrome on WebGPU (#172's `play`, `Tab`, `mustBeReady`, `probe()`), driven over the DevTools protocol through
#172's own connection: `Input.dispatchMouseEvent` (a press, twelve moves and a release with the primary button, then a
wheel step of deltaY −100), `Input.dispatchKeyEvent`, `Browser.grantPermissions` / `Browser.setPermission` for the
clipboard with `Emulation.setFocusEmulationEnabled`, `Page.captureScreenshot`.

The piece (`helpers.ts` `mapDoc`): a 2D figure 1200 × 750, an orthographic camera over its page (target 600, 375, view
width 1200), a sea, a strip of land, the rects of Harbour Square and Café Row, and a boat a driver moves with the slider
`tide` (0 to 10, default 5), its only control. With `places`, it declares `viewer_tools.goto` with 30 places given inline,
"Harbour Square" (bounds 80, 480, 400, 200) and "Café Row" (bounds 640, 400, 500, 250) among them; "Old Harbour Steps"
comes before "Harbour Square" in the table, so "harb" lists Harbour Square first only by prefix before words. Criteria
1 to 3 export it without places (the base refuses `viewer_tools.goto`); criteria 4 to 6 with them.

Read as the brief gives them: `location.hash` and `history.length`; `probe().camera` `{position, target, azimuth,
elevation, distance, fov, view_width, zoom}` and `probe().view` `{x, y, zoom}`; `button[data-deep-share]`,
`[data-deep-shared]`, `input[data-deep-share-link]`; `input[type=search][data-deep-goto]` and the
`[role=option]` elements under `[data-deep-goto-list]` that render; `[data-deep-notice="view_clamped"]` and
`[data-deep-notice="link"]`; `probe()`'s `step`, `step_hash`, `checkpoint_hashes`, `track_hash`, `entries` and
`values`; the page's network requests (`Network.requestWillBeSent`).

Expected framing (scope.rs's `frame`, flat): the bounds' centre at the view's centre, the view's width 1.2 × max(w,
h × 1200 / 750), the zoom 1200 over it within [0.25, 4]: Harbour Square at 280, 580, zoom 2.5, width 480; Café Row at
890, 525, zoom 2, width 600. Views and cameras compare within 1e-5 of each value.

The planted twins are chosen at the export, as #172's `web_fragment_writes_entry` is: the scenario's `planted` key.

- `web_view_pushes_history`: the player writes the view into the address with `pushState` on every move, at once.
- `web_view_sets_control`: reading `#view=`, the player writes the view's last number as an input entry on the first
  control (here `tide`).

## Criteria to tests

IDs: `#1270.` and the first 8 hex digits of the SHA-256 of each checkbox's text (trimmed, white space collapsed,
`- [ ] ` dropped). Each test's title starts with its ID.

| ID | File (tests) | What it holds | Wrong program it fails |
|---|---|---|---|
| 1 `#1270.2145503d` | `ac1-view-link.test.ts` (2) | After a pan and zoom and 1.5 s still the view has moved (zoom and centre), `history.length` is what it was at `ready`, the fragment is `#view=` with three numbers of at most 6 significant digits each equal to `probe().view`, and the address opened in a new page gives `probe().camera` within 1e-5 of each value of the page it came from. The same check on the planted bundle fails naming `history.length` | The merge base (no `probe().view`, no `#view=`); `web_view_pushes_history` |
| 2 `#1270.17b5df2e` | `ac2-share.test.ts` (2) | With the clipboard allowed, after a pan and zoom Share leaves the address at `#view=` (as above) and the clipboard holds `location.href`, with `[data-deep-shared]` shown. With `clipboard-write` denied, `input[data-deep-share-link]` holds `location.href`, is focused and selected 0 to its length | The merge base (no Share button) |
| 3 `#1270.16331521` | `ac3-fragments.test.ts` (2) | `#view=600,375,9` opens at 600, 375, zoom 4 (`probe().view` and `probe().camera.zoom`) with one `view_clamped` notice naming `zoom`, `9` and `4`. `#view=abc` opens at time 0 with the plain page's view and camera, and a `link` notice holds `view=abc` | The merge base (no `probe().view`; its notice has no kind) |
| 4 `#1270.253190df` | `ac4-goto.test.ts` (1) | Among 30 places, typing "harb" lists "Harbour Square" first; Enter frames its bounds; typing "cafe" lists "Café Row"; Enter frames its bounds; "qzx" lists nothing | The merge base (refuses `viewer_tools.goto`, so the piece doesn't export) |
| 5 `#1270.f0fcbb83` | `ac5-viewer-class.test.ts` (2) | A session opened at `#view=700,400,1.5` that pans, zooms, clicks Share, types "harb" in Go to and presses Enter has `probe()`'s `step`, `step_hash`, `checkpoint_hashes`, `track_hash`, `entries` and every `values` entry equal to a plain session's (whose `track_hash` is 32 bytes of hex and `tide` reads 5), and no request leaves the page from the first keystroke until 1 s after the list shows. The same check with the planted bundle fails naming `track_hash` | The merge base (refuses `viewer_tools.goto`); `web_view_sets_control` |
| 6 `#1270.03e44197` | `ac6-taste.test.ts` (1) | Takes the pictures (The taste call), then reads the call on them | none: a taste call |

Test count: 2 + 2 + 2 + 1 + 2 + 1 = 10. `twins.json` maps criteria 1 and 5 to their planted twins; the others list
none, their wrong program being the merge base.

## The taste call

`ac6-taste.test.ts` exports the map with its places, pans and zooms, clicks Share, and writes whole-page screenshots of
the web player's own page into `docs/evidence/1270/` (ignored by git; `node scripts/evidence-media.mjs push 1270 <file>…` puts them on
`refs/evidence/1270`): `view-it-came-from.png` (the page Share was clicked on), `shared-link-opened.png` (the copied
link opened fresh in a new page), and `goto-mid-typing.png` (that page with "caf" typed in Go to). It then reads
`tests/acceptance/1270/TASTE.json`, `{issue: 1270, criterion: "#1270.03e44197", verdict: looks_right | looks_wrong, who,
when, screenshots: {<name>: <sha256>}, note?}`, as #172's. No call, or a call on other bytes than this run's, is
INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly these pictures passes. No other test reads a picture.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
scripts/lease npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
for f in ac1-view-link ac2-share ac3-fragments ac4-goto ac5-viewer-class ac6-taste; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/1270 $f.test.ts --testTimeout=600000 --hookTimeout=180000
done
node node_modules/typescript/bin/tsc -p tests/acceptance/1270/tsconfig.json
rm -rf tests/acceptance/1270/node_modules
```

Each file builds `deep-show` (`full`) in its `beforeAll` as #172's helpers do (a no-op after the build above) and runs
alone (`lane.json`). Hosts: this Mac with `/Applications/Google Chrome.app` (or `CHROME_BIN`) giving a WebGPU adapter
headless; without one, #172's `mustBeReady` reads BLOCKED. Temp folders are removed after each test; each server runs as
a child process and Chrome in a process group of its own, each stopped by its PID.

`BASE-FAILURE.txt` is one run of every file at the base.
