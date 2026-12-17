# Acceptance tests for #5680: the web player export ships a `nine_patch@1`'s picture

Written blind from issue #5680, the owner's surface contract for it and base commit `3ee0cf3cac`, which already draws
`nine_patch@1` and exports a web bundle with an empty `images` for it. No implementation of #5680 was read, and no other
worktree, branch or pull request. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft (design: Dogfooding).

## What was read

- Issue #5680 (Scope, its three criteria, Proof) and issue #3989 (the kind's Fields).
- `docs/canvas-primitives.md`: Control (`nine_patch@1`), Image `image@1`, Export: web player.
- AGENTS.md (Proof) and `docs/adr/0001-code-carries-no-comments.md`.
- At the base, only for how surfaces are driven: `5633/` (an export scenario's `planted`), `549/helpers.ts` (`useBuilds`,
  `Script`, `scenario`, `runShow`, `serve`, `Chrome`, `Tab`), `3989/helpers.ts` (the fixture, the corner comparison),
  `467/helpers.ts` (the PNG reader), `1042/helpers.ts` (`manifestOf`, the bundle's index), `172/` (a picture's `assets`
  row), `4744/` (a canvas screenshot over CDP); `crates/deep-show/src/export/web.rs`, `export.rs`, `frames.rs` (`eval`'s
  `snapshots`), `crates/deep-player/web/element.js` (the canvas's size), and `scripts/proof-change.mjs`,
  `scripts/proof-runs.mjs`, `scripts/alone-lint.mjs`.

## Criteria to tests

| ID | Criterion | Test | Surface |
|---|---|---|---|
| `#5680.b507ac25` | AC1: the export lists the one `nine_patch@1`'s picture in `images` | `ac1-images-row.test.ts` (1) | `deep-show run`, `export` with `video.codec: "web"`; the bundle's index |
| `#5680.7e0435ed` | AC2: the web player draws the four corners 1:1 from the source, as deep-show's live view does | `ac2-player-corners.test.ts` (1) | the bundle served from 127.0.0.1 in headless Chrome with WebGPU; `deep-show run`'s `eval` with `pixels: true` |
| `#5680.d2378af1` | AC3, planted: a gate that reads `image@1` alone fails AC1 on the missing `images` row | `ac3-planted-gate.test.ts` (1) | AC1's export with the scenario's `planted: "web_ships_image_marks_alone"` |

`twins.json` maps AC1 and AC3 to `web_ships_image_marks_alone`, the wrong program AC1's check must fail. AC3 runs the same
export and the same check as AC1 on it, and passes only when that check fails on the missing row, naming the picture.

## The surfaces under test

One `deep-show run` scenario a test, in `549/`'s world: the document shown with `deep_show` by the agent's session, its
picture by `eval` at t 0 with `pixels: true` (the PNG `snapshots[0].sha256` names in the evidence folder), and its
export with `video.codec: "web"`. The index is the JSON of `index.html`'s `<script id="deep-bundle">`.

AC2's player runs in a Chrome of the test's own, from a server of the test's own, both stopped after it. The picture is
`Page.captureScreenshot` over CDP, clipped to the canvas.

## Readings where the issue or contract left a choice

- **The document.** `size: [320, 180]`, an orthographic `camera@1` whose view is those 320 × 180 u, and one item `plate`:
  `nine_patch@1`, `box: [0, 0, 320, 180]`, `margins: {left: 10, top: 20, right: 30, bottom: 40}`, no `region`, every other
  field at its default. One source px is one canvas px. Its picture is also a row of `assets` with a CC0 license, as
  #172's pictures are. No `image@1`.
- **The fixture.** #3989's, made in the test: 64 × 64 opaque RGBA, pixel (x, y) `[4x + 2, 4y + 2, (37x + 11y) mod 256, 255]`,
  so every pixel's red and green are its own and a corner from the wrong place, scaled or shifted can't match. It is
  stored in the evidence folder by its SHA-256.
- **"Lists that picture"** (AC1). `images` has one row, its `source` is the fixture's SHA-256, and its `level` is a file
  the index lists (by its SHA-256, inflated when it is stored compressed) that is in the bundle with the bytes the index
  names. The level's own layout and the `row`'s text aren't read: AC2 reads the pixels where a person sees them.
- **"1:1"** (AC2). The viewport is 320 px wide at device scale 1, so the canvas stands at one screen px to a canvas px,
  which the test asserts. The four corner rects `[0, 0, 10, 20]`, `[290, 0, 30, 20]`, `[0, 140, 10, 40]` and
  `[290, 140, 30, 40]` equal the source rects `[0, 0, 10, 20]`, `[34, 0, 30, 20]`, `[0, 24, 10, 40]` and
  `[34, 24, 30, 40]` in every channel of every pixel, with no tolerance.
- **"As deep-show's live view does"** (AC2). deep-show's picture of the same document, from the same run as the export,
  passes the same comparison, so the two agree at every corner pixel. The edges and the centre aren't compared: no
  criterion names them. The document is still, so t 0 is any time.
- **The twin's failure** (AC3). The planted export must still deliver a bundle (`outcome: "exported"`), and AC1's check on
  it must fail with "images has no row for the plate's picture" and the fixture's SHA-256.

## Gates

No Chrome, or a Chrome with no WebGPU adapter, fails `BLOCKED:`; so does a machine without cargo. None is a pass.

## Run them

```sh
scripts/lease npm ci   # once, if node_modules is missing
node scripts/player-sets.mjs   # lays the player's bytes the deep-show build embeds
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5680 \
  --testTimeout=600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5680/tsconfig.json
```

Each file builds `deep-show` in `beforeAll` (a no-op after the leased build) and copies it to a temporary folder.
`lane.json` runs the folder alone (`binary`); no file is timed.
