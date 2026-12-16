# #169 AC1, blind redraft b: the 24-state walkthrough page

Written blind from issue #169 (read live on December 13, 2026), the design sections it links and the base commit
`fe2f704607` ("Merge pull request #5645"). This job saw no implementation plan, diff, pull request or note on this work,
and read no earlier draft of this suite (no `tests/acceptance/169*` folder).

Criterion `#169.b1f34a83`, in full:

> A walkthrough with four stages, an explode toggle and a three-option color variant set exports a page of 24 states;
> a scripted browser with networking off clicks every target and presses every key, reaches all 24 states and makes no
> network request, and each state's still decodes to the raw frame hash the app's export of that state recorded

## What was read

- The issue, live (`gh issue view 169 --repo windoliver/deepbuild`). #169 is closed, so
  `node scripts/design-section.mjs --issue 169` answers BLOCKED (it reads open issues only); each linked section was
  printed by its anchor instead.
- `docs/canvas-primitives.md`: Export: playable page and Export: web player in full; Export only for how frame hashes
  are taken (BGRA8 rows top-down, PNG takes the BGRA8 frame, BLAKE3). `docs/technical-design.md`: Films and figures on
  the canvas (Interactive figures, Export). Logic: checkpoints and bake was not read: this criterion's piece has no
  logic or world.
- `AGENTS.md`.
- At the base, for surfaces only: `crates/deep-show/src/export.rs` (`parse`, the `export` call's fields) and
  `export/run.rs` (the reply), `export/page.rs` and `crates/deep-canvas-export/src/page/{list,write}.rs` and
  `web/page-player.js` (the page's folder, its manifest's `states[].controls`, the `data-deep-state`,
  `data-deep-edge` and `data-deep-target` marks), `crates/deep-canvas/src/document/variants.rs` and
  `scope/picks.rs` (variant sets, control `targets`), `crates/deep-canvas-motion/src/doc.rs` and
  `doc/channel_of.rs` (a stages control's `set`, a follow channel's `source: {control, values}`),
  `crates/deep-canvas-input/src/session.rs` (a control's `keys`); the suites `162-redraft-ac6` (the scenario and the
  build), `501` (PNG decoding, the BLAKE3 port), `1040` (headless Chrome over its DevTools protocol) and `424`.

Expected values come from the issue and the design: 24 states, every target and key, no request, and each still
equal to the app's own export of that state. Nothing is copied from the base as an expected value.

## The surfaces driven

- `cargo build --locked --bin deep-show --no-default-features --features full`, once in `beforeAll`, the binary copied
  out of `target/`.
- One `deep-show run` scenario: `deep show` of the walkthrough, then
  - the page export: `{call: "export", doc, out, video: {codec: "page"}, size: [320, 180], frame_rate: [30, 1]}`;
  - for each of the 24 control combinations, the app's own still of that state: a `png_seq` export with
    `range: {still: {t: 1 s}}` on an input track that sets `stage`, `explode` and `color` at 0 s (every change has
    settled by 0.5 s, and nothing else in the piece moves).
- The page's folder: `manifest.json` (`start`, `states[].id`, `states[].controls`, as the design's manifest names
  them) and `index.html`.
- Google Chrome (`CHROME_BIN`, else `/Applications/Google Chrome.app`), headless, driven over its DevTools protocol by
  `helpers.ts`: networking off by `Network.emulateNetworkConditions {offline: true}` before the page loads, the page
  opened from disk (`file://…/index.html`), every request logged by `Network.requestWillBeSent`, real mouse clicks at a
  target's centre and real key events. A first script records each change of `<html>`'s `data-deep-state` and
  `data-deep-edge`, so an edge that starts and lands between two reads still counts. Chrome runs in its own process
  group and is stopped by its PID.

## The fixture

`walkthroughDoc()` in `helpers.ts`, a 2D `film` piece of 320 × 180 at 30 fps, 60 s long, drawn with the base's look
roles:

- `stage`: a stages control (class document, a tablist) with stages `s1`…`s4`; a follow channel moves a progress bar's
  width to 70, 140, 210 or 280 over 0.3 s; targets `tab_s1`…`tab_s4`; keys `1`…`4`. (A first draft set the width with
  each stage's own `set`; at the base the app's `png_seq` export drew `s1` and `s4` alike that way, so the fixture's
  24 frames weren't 24 different pictures. The follow channel is the same mechanism the explode toggle uses.)
- `explode`: a toggle (a switch), default off; two follow channels move the two body parts apart (x 110 → 80 and
  160 → 190) over 0.5 s; targets `open_btn` (on) and `close_btn` (off); key `x` toggles.
- `color`: a choice (class document, a radiogroup) over the variant set `color`, options `amber`, `teal` and `plum`,
  each patching both parts' fill role; targets `swatch_amber`, `swatch_teal`, `swatch_plum`; keys `a`, `t`, `p`.

4 × 2 × 3 = 24 states, every control reversible, so one page session walks them all.

## The test

`walkthrough.test.ts`, one test: `AC1 #169.b1f34a83 the walkthrough's page reaches all 24 states offline in Chrome by
every target and key, each still the app's raw frame`. It asserts:

1. The page export answers `exported` with `states: 24`, and its manifest lists 24 states.
2. The app's 24 stills are 24 different frames (so a page that shows one state's still in another's place fails).
3. In Chrome, offline, from the start state, a walk of 70 changes: 23 single-control moves that visit all 24
   combinations, each made by clicking the target for the new value, undone by the key for the old value, and made
   again by the key for the new value, then a click on `stage/s1`. Every target (9) is clicked and every key (8)
   pressed. After each, an edge starts and lands, and the state landed in carries the controls the change makes.
4. Every state the manifest lists is reached.
5. No request leaves the page's folder: every logged request is a `file:` URL inside it.
6. The page throws no script error.
7. In each state, the still the page shows (its largest visible image) decodes, as PNG to BGRA8 rows, to the BLAKE3
   hash the app's export of that state recorded (`frame_hashes[0]`). The BLAKE3 port is checked against the published
   vectors first.

Wrong programs it fails: a page short of 24 states (a control left out, or states merged); a target or key that plays
no edge or lands in another state; a page that loads a script, font or image from the network, or anything outside
its folder; a still taken from another state, mid-change, re-encoded lossily (a JPEG, a converted color space) or
not a frame the app rendered.

The issue names no planted fault for this criterion, so there is no `twins.json`.

The suite's code holds no comments. The BLAKE3 in `helpers.ts` is ported from BLAKE3's reference implementation
(BLAKE3-team/BLAKE3, Jack O'Connor and Samuel Neves; CC0-1.0 OR Apache-2.0), by way of `tests/acceptance/501`; its
notice stays in that file as the string `BLAKE3_NOTICE`.

## Readings where the issue and design leave a choice

- **"Four stages"**: a stages control (Control: `stages`), so each state's still is a plain export on an input track.
  Stage markers in present mode would hold the timeline only in present mode, which the `export` call doesn't set.
- **"The app's export of that state"**: the app's own `png_seq` still of the piece on a track that sets that state's
  controls, at a time after every change has settled; the page's still for that state must decode to its hash.
- **"Networking off"**: Chrome's offline network emulation, with the page opened from disk.
- **"Every key"**: every key the piece's controls name in their `keys`.
- **The still a state shows**: the largest visible `<img>` once the state has landed.

## Run it

```sh
scripts/lease npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/169-redraft-ac1b
```

`BASE-RUN.txt` holds one run at the base.
