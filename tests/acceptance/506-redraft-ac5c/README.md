# #506 AC5, blind redraft c: the card's close button

Criterion `#506.f7b7c9cf`, its last clause: "its close button is reached by Tab and closes the card on Enter". The card is the criterion's: a card frame with a title, an image and a close button, anchored to a lamp in a 3D room.

## What was read

- Issue #506, read live: the scope's bullet on cards over 3D, the Overlay fields (`overlay.frame@1 {frame: ID}`) and criterion 5.
- `node scripts/design-section.mjs --issue 506` prints nothing for a closed issue, so its linked sections were read by anchor: `docs/canvas-primitives.md#overlay`, `#inset`, `#inset-projected`, and `docs/technical-design.md#scenes-physics-and-the-canvas-core`. Also `docs/canvas-primitives.md`'s Control, Frame and group, Image and Text sections, which the card's parts are.
- `AGENTS.md`.
- Base code, only for the surfaces driven and the document shape they take: `deep-show run`'s call parser (`deep_show`, `input`, `scope`, `view`); the `view` and `scope` replies (`snapshot`, `state.focus`); the key event's shape and how a key is routed to a panel; the scope's Tab stops; how an `overlay.frame@1` names its frame, anchor, offset and children; and a note in the 3D scene code that a view-class control's `binds` on an item's `visible` is how a card's close button hides it. After the base run, to explain its outcome, how a view-class entry is kept in session state. Conventions (the scenario's process table, PNG decoding, building `deep-show`) come from `tests/acceptance/504/helpers.ts`.

The design sentences the test rests on:

- Overlay: "A frame's controls join the Tab order like any others."
- Control: `kind: … toggle …`, `class: document | view | viewer`, `role` (an ARIA role), `binds: [path]`, `default`; "view and viewer controls change session state only".
- Overlay: an overlay anchored to an item's point "draws in screen pixels at that point's projection at t plus its offset … on top of the scene".

## Surfaces driven

One `deep-show run` scenario (the binary built `--no-default-features --features full`, copied out of `target/`), with the working agent's session and two panels side by side:

1. `deep_show` of the room with the card, in panel `main`.
2. `deep_show` of the same room without the card, in panel `ref`.
3. `view` of `main`, then of `ref`: each panel's view as a PNG in the evidence store.
4. `input` to `main`: one key event, `Tab`.
5. `scope` of `main`: its `state.focus`.
6. `input` to `main`: one key event, `Enter`.
7. `view` of `main`.

## Fixture

An 800 × 450 figure in metres: a floor, a back wall, a lamp (0.3 × 1.4 × 0.3 m, centred at (0.8, 0.7, −1)) and a sofa in front of it (2 × 0.8 × 0.8 m at (0.4, 0.4, 0.6)), seen through a perspective camera aimed at the lamp's top from 6 m on +Z, 12° up. The card is an `overlay.frame@1` anchored to the lamp's top (`point: [0, 0.7, 0]`), offset (16, −176) px, holding a 240 × 160 `frame@1` (role card, a filled background, title "Reading lamp") with three children: a title `text@1`, an `image@1` of a 48 × 32 PNG the test writes to the evidence store, and a close button `rect@1`. The close button's control is the document's only control: `close`, a view-class `toggle` labelled Close with role button, default true, binding `items/card/visible`. The room without the card is the same document with the overlay, its frame, its children and the control taken out.

## What it asserts

- Before Enter the card draws: at least half the card's 240 × 160 px differ by more than one code value between `main`'s view and the room without the card.
- One Tab puts the scope's focus on the close button: `state.focus` is `close`.
- After Enter, the card is closed: `main`'s view equals the room without the card within one code value at every pixel.

## Wrong programs it fails

- Tab skips the close button, or a frame's controls never join the Tab order: the focus after one Tab isn't `close`.
- Enter on the close button changes nothing, or hides only some of the card (the background but not the title, the image or the button): pixels of the card remain after Enter.
- Enter hides more than the card, such as the scene: pixels outside the card differ from the room without the card.
- The card never draws over the room: the before-Enter check finds too few differing pixels.

It does not catch a program whose Enter closes the card with no control focused, since the clause only asks what Enter does on the focused close button.
