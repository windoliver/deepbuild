# Blind redraft a of #169's criterion 1: the 24-state walkthrough page

Criterion `#169.b1f34a83` (the first 8 hex digits of SHA-256 of its text, checked against the live issue): "A
walkthrough with four stages, an explode toggle and a three-option color variant set exports a page of 24 states; a
scripted browser with networking off clicks every target and presses every key, reaches all 24 states and makes no
network request, and each state's still decodes to the raw frame hash the app's export of that state recorded".

Written from the issue, the design and base commit `fe2f7046` by a job that saw no implementation plan, diff, pull
request, other branch or earlier draft of this suite (`tests/acceptance/169*` was not opened). The implementing agent
doesn't edit these files (AGENTS.md, Proof). The issue names no planted fault for this criterion, so there is no
`twins.json`.

## What was read

- Issue #169 (`gh issue view 169 --repo windoliver/deepbuild`): Scope, Fields, the eight criteria, Proof.
- `docs/canvas-primitives.md`: Export: playable page (the folder, `manifest.json`'s `{start, states: [{id, controls,
  marker, still}], edges: [{from, to, control, value}]}` with each edge's keys, `<html data-deep-state>`,
  `data-deep-edge`, targets as buttons marked `data-deep-target`, the content policy of own files only); Export (the
  raw frame hash: BLAKE3 over BGRA8 rows top-down without padding; PNG's fidelity is exact; `range: still`); Control
  (`stages`, `toggle`, `choice` with `variant`, `keys`, `targets`, a target's button named by its option's label);
  Variant; Input track (`{t, seq, control, value, writer}`); Marker: present mode (advance keys); Logic: checkpoints
  and bake.
- `docs/technical-design.md`: Films and figures on the canvas.
- At the base, only to find the surfaces: `crates/deep-show/src/export.rs` (the `export` call's fields: `video.codec`,
  `size`, `frame_rate`, `range: {still: {t}}`, `track`), `crates/deep-show/src/export/page.rs` and
  `crates/deep-canvas-export/src/page/write.rs` (the page export is reached by `video.codec: page`; the index page
  carries the manifest inline so it also opens from a file), `crates/deep-canvas-export/web/page-player.js` (which
  attributes the player sets), `crates/deep-canvas/src/scope/picks.rs` (which controls' targets become buttons),
  `crates/deep-canvas-motion/src/doc.rs` (a toggle is read through a channel's `follow`, since a driver's var can't
  name it: the first fixture was refused with `ref_unresolved` at `drivers/base/vars/e`) and
  `crates/deep-canvas-marks/looks/clean.json` (role names only: `accent` and `ink` draw alike there, so the first
  fixture's Sand and Plum stills matched).
- Other suites for conventions: `tests/acceptance/507` and `504` (the `deep-show run` scenario, `deep show`, the
  document envelope, variant sets, stages, track entries), `tests/acceptance/501/helpers.ts` (its PNG reader, BGRA
  conversion and vector-checked BLAKE3, imported here), `tests/acceptance/424` (tsconfig).

## Surfaces driven

- `deep-show run` (#393), built here with `cargo build --locked --bin deep-show --no-default-features --features full`
  and copied out of `target/`: one scenario with `deep show` of the walkthrough, `export` with `video: {codec: page}`
  at 480 × 270 and 30 fps into a folder, and 24 `export` calls with `video: {codec: png_seq}`, `range: {still: {t: 2
  s}}` and a `track` of three entries at 1 s that set the stage, explode and color: the app's export of each state.
- Google Chrome (`/Applications/Google Chrome.app`), headless, started by the test with its own profile and stopped by
  its PID, driven over its DevTools protocol with no automation library: `Network.emulateNetworkConditions` offline,
  every request logged from `Network.requestWillBeSent`, the page opened as a `file:` URL, real mouse clicks at each
  target button's centre and real key events.

## The fixture

`walkthrough()` in `helpers.ts`: a 2D figure 480 × 270 with a product of three parts (lid, body, base) and a pointer.

- `stage`: a `stages` control (class document) with four stages, Intro, Lid, Body and Base, each setting `data/focus`
  so a driver moves the pointer; keys ArrowDown (+1) and ArrowUp (−1); targets: four tab rects.
- `explode`: a toggle (class document, default off) that two `follow` channels read to move the lid up 30 u and the
  base down 20 u, with a transition of 0 s; key `e` toggles it.
- `color`: a choice (class document, default `sand`) naming the variant set `color` (default `sand`), three options
  Sand, Sea and Plum, each a patch setting the body's fill to a role of the shipped look (`muted`, `session_readout`,
  `session_line`); keys 1, 2 and 3; targets: three swatch rects.

Every control has a default, so the page's states are exactly the 4 × 2 × 3 = 24 combinations. Nothing moves with
time, so the app's still of a state at 2 s after entries at 1 s is that state's settled frame. The colors are never
compared with a value written here: the test only needs the app's 24 stills to differ, which it checks first.

## What each test asserts

`walkthrough.test.ts`, two tests sharing one `deep-show run`:

1. The page export's receipt counts 24 states and its manifest lists 24, whose `controls` are the 24 combinations of
   stage, explode and color, each once. Each state's `still`, decoded from the page's folder to BGRA8 and hashed with
   BLAKE3, equals `frame_hashes[0]` of the app's png_seq still export of that combination. A fixture check first: the
   app's 24 hashes are all different, so a still of the wrong state can't pass.
2. Chrome with networking off opens the page and explores it breadth first from the start state: in each state it
   reads the target buttons (each of the seven labels must be one), and from a fresh load replaying the path there it
   clicks each target and, separately, presses each key (the keys the fixture binds and every key any manifest edge
   lists), reading `data-deep-state` once no `data-deep-edge` remains. It must reach exactly the manifest's 24 states,
   and every request the page made must be a `file:` URL inside the page's folder (or `data:` / `blob:`).

## Wrong programs it fails

- A listing that merges states (explode or color not keyed) or splits them (a no-choice color state, 32 states): the
  count and the combination check.
- A still drawn by a second renderer, re-encoded lossily, color-converted, or of another state: the hash check.
- A player whose target or key plays no edge, or the wrong one, so some state is unreachable: the reach check.
- A target that isn't a button on the page: the label check.
- A page that loads a script, font, image or manifest from the network, or fails to open offline: the request check
  and the load.
