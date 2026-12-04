# #4681 acceptance tests: a pass operator's image input in `live` and in a `check_operator` frame

Written blind at base commit `abdcdd9ec`, from issue #4681, the design's "Operator input" section, `AGENTS.md` and
`GLOSSARY.md`. The job saw no implementation: no later commit, no other branch, worktree or pull request.

## What was read

- Issue #4681: its four criteria, and the paths it names.
- `docs/canvas-primitives.md`, Operator input: `texture: sha256` as an input's `from`. Textures by hash are exact class.
- At the base:
  - `crates/deep-gpu-layer/src/live.rs`: `parse` reads the call's `assets`, `latch` builds `DocOps::pooled` with no images, and `reply` holds the view rows (`operators[].drew`, `final`), session rows (`issues`, `revisions[].issues`) and `canonicals`. `render_canonical` builds `DocOps::new` with no images either.
  - `crates/deep-gpu-layer/src/opframe.rs`: the `check_operator` frame, which never reads `assets`.
  - `crates/deep-effects-render/src/docops/methods.rs`: `view_of` binds the frame's color when it holds no image, and `hold_images`.
  - `crates/deep-gpu-layer/src/effects.rs`: `input_image` reads RGBA8, each channel ÷ 255, as linear data, and refuses with `asset_missing`.
- `tests/acceptance/4654/`: `helpers.ts` is copied from it, and the fixture is the same. `tests/acceptance/483/helpers.ts` (`frameCall`, `data.color`), `tests/acceptance/429/` (`live` sessions, payloads, `canonical` events, `live-only.test.ts`) and `tests/acceptance/1162/helpers.ts` (the PNG reader).
- Tags: `scripts/proof-change.mjs` `criterionId`, the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, with white space collapsed. It was computed from the issue body that `gh issue view 4681` returned.

## The fixture

The fixture is 64 × 64 px: a black sky, an unlit grey wall at linear 0.5 that fills the view, and a `gpu.pass@1` called `show`. Its one texture input `picture` is `{"from": {"texture": "<sha256 of the PNG>"}}`, and it returns `load@1(picture, pixel)`. The PNG is 64 × 64 RGBA8 with alpha 255. Red is 4x, green is 4y, and blue is 230 where x < 32 matches y < 32, 20 elsewhere. No pixel of it is the frame's grey.

## Criteria to tests

| Criterion | Test |
| --- | --- |
| `#4681.48ee7e5e` live reads the image | `live.test.ts`, first test. One live frame with the PNG in `assets` and `capture: [1]`. The view row must say `show` drew `operator`. Every pixel of the presented frame (`final`, an sRGB PNG) must be the image ÷ 255, sRGB-encoded, within 1/255 + 1/1024 in linear terms plus one 8-bit code. The look is tone map none at exposure scale 1 with no finish. At the base, every pixel shows 188, the grey. |
| `#4681.3297309f` live, image not held | `live.test.ts`, second test. Two frames with `assets: {}`. The session's row (its `issues`, or a revision's) must hold `asset_missing` naming `picture`, and every drawn frame's row for `show` must say `drew: "fallback"`. |
| `#4681.5a57ba55` check_operator frame | `check-operator.test.ts`, two tests. `check_operator` gets `operators: [show]`, a grey `data.color`, `size`, `read: ["show.color"]` and `assets`. With the PNG, `show.color` (f32) must equal the PNG ÷ 255 within 1/255 + 1/1024. With `assets: {}`, the reply must have no `dispatches` and must carry `asset_missing` naming `picture`, either as its `code` or among its `issues`. |
| `#4681.d6ca6625` any path | `live.test.ts`, third test, on the render-back path (`render_canonical`), the live call's `canonical` event. Either the render-back is refused with `asset_missing` naming `picture`, or its `operators` record no `op.show` pass, which means show drew its fallback. The session must also report `asset_missing`. |

Where the issue leaves the shape open, the tests accept either reasonable form: the issue on the session row or on a revision row, a refusal `code` or an issue entry. They never accept the frame's color.

Not covered: stepped particles (`particles/stepped.rs`, a stepped operator's `texture_in`), the budget (`frame_budget`) builder, the envelope builder and the groups builder. I looked for about five minutes and found no small surface that reports a pass's output or the operator's fallback row on those paths. `frame_budget` reports only timings. These paths are open for criterion 4.

## How it runs

```sh
npm ci   # once, if node_modules is missing
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/4681 --no-file-parallelism
npx tsc -p tests/acceptance/4681/tsconfig.json
```

Each file builds `deep-gpu` once, with the default features, and draws on the Metal device. `lane.json` runs the suite alone. `BASE-FAILURE.txt` holds the run at the base: all five tests fail, each because the frame's grey stands in for the image, or because nothing reports `asset_missing`.
