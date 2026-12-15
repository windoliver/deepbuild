# #506 AC5, blind redraft b: the card's close button

Criterion `#506.f7b7c9cf`, its last clause: "its close button is reached by Tab and closes the card on Enter". The card is the criterion's: a card frame with a title, an image and a close button, anchored to a lamp, over a sofa that stands between the lamp and the camera.

## What this job read

- Issue #506, read live: Scope ("Cards over 3D"), Fields (Overlay: `overlay.frame@1 {frame: ID}`) and criterion 5.
- The design: `docs/canvas-primitives.md` Overlay (an overlay anchored to an item's point draws on top of the scene at its projection; "A frame's controls join the Tab order like any others"), Control (`kind: toggle`, `class`, `label`, `role`, `binds: [path]`, `default`, `targets`; Enter on a focused target picks it as a click does), Frame and group (`frame@1`: `box`, `role: card`, `visible`), Text `text@1`, Image `image@1`. `node scripts/design-section.mjs --issue 506` prints nothing for a closed issue, so the sections were read by anchor.
- `AGENTS.md`.
- At the base, only to find the surfaces: `crates/deep-show/src/main.rs` (the scenario's calls), `crates/deep-show/src/input.rs` (`input`, `scope`, `view`), `crates/deep-canvas/src/scope.rs` (the scope state's `focus`), `crates/deep-show/src/over3d.rs` and `crates/deep-canvas-scene3d/src/views.rs` (an overlay frame's shape: the frame item and its children by `parent`).
- For conventions only: `tests/acceptance/504/helpers.ts` (the build, `deep-show run`, PNG decoding) and `tests/acceptance/903/helpers.ts` (the scene form of a card, a control hit through a target item in the card).

## The surfaces driven

`deep-show run` (built `cargo build --locked --bin deep-show --no-default-features --features full`, copied out of `target/`), one scenario a run:

- `deep_show` from an agent's session presents each room in a panel of its own (640 × 360);
- `input` with `{type: key, key: Tab}` and `{type: key, key: Enter}` to the card's panel;
- `scope` on the card's panel: its state's `focus`, the Tab stop that holds focus;
- `view` on each panel: the panel's frame as a PNG in the evidence store.

## The fixture

A room in metres, +Y up, seen by a perspective camera from (0, 1.5, 5) toward (0, 0.9, 0), 50°: a floor, a back wall at z = −2.5, a lamp (0.3 × 1.6 × 0.3 m, centred at (0, 0.8, −1.4)) and a sofa (2.2 × 0.8 × 0.9 m at (0, 0.4, 0.3)) between the lamp and the camera.

The card: `overlay.frame@1` `card`, anchored to the lamp's top (`{item: lamp, point: [0, 0.8, 0]}`) at offset (−80, 40) px, holding the 160 × 120 px `frame@1` `card-frame` (role card) with a background rect, the title text "Reading lamp", an `image@1` of a PNG this test writes into the evidence store (listed in the document's `assets` under CC0), and the close button `card-close-button`, a 24 × 24 px rect at the frame's top right.

The close button's control: the document-class toggle `card-close` (label Close, role button, default true), `binds: [items/card/visible]`, hit through its target `card-close-button`. Closing the card is that toggle turning over to false.

The reference: the same room with no card and no control, presented in a second panel.

## What the test asserts

`AC5 #506.f7b7c9cf the card's close button is reached by Tab and closes the card on Enter`:

1. A first run presses Tab up to 4 times and reads the scope's `focus` after each; the close button is reached when the focus names it (`card-close`, its control, or `card-close-button`, its item). The count of Tabs that reaches it is kept.
2. A second run presents both rooms, presses that many Tabs, reads the scope (focus on the close button), takes the card panel's `view`, presses Enter, and takes both panels' `view`s.
3. Before Enter the card draws: at least half its 160 × 120 px differ by more than one code value from the room without the card.
4. After Enter the card is closed: every pixel of the card panel's view equals the room without the card within one code value.

## Wrong programs it fails

- A frame's controls left out of the Tab order (a control hit through an item inside an overlay frame skipped, as items that never draw in place are): no Tab reaches the close button.
- Enter on the focused close button that appends nothing, or writes a value that leaves the card shown: the view after Enter still holds the card.
- An overlay frame that keeps drawing its frame and children once the card's `visible` is off, or draws them in place: the view after Enter differs from the room without the card.
