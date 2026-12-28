# Acceptance test for #5685, redraft a: the web export of a LUT that can't be admitted (criterion 3, its web half)

Written blind, from issue #5685, the design and base commit `b140150ddc` with the first draft on top, by the job that
wrote the first draft and never saw an implementation. `DISPUTE.md` says why the second test of the first draft's
`web.test.ts` can't pass. The first draft's other tests aren't disputed and stay as they are, criterion 3's app half
(`canvas.test.ts`) among them. The implementing agent doesn't edit these files (AGENTS.md, Proof).

Read at the base: `docs/canvas-primitives.md` (render-back; Export: web player);
`crates/deep-show/src/shared/minted.rs`, `export/run.rs`, `export/web.rs`, `hub.rs` and `main.rs`.

## Run it

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5685-redraft-a --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5685-redraft-a/tsconfig.json
```

It builds `deep-show` and imports the first draft's and #464's helpers. It opens no browser and no window.

## What it asserts

| Criterion | Test | What it asserts |
|---|---|---|
| AC3 `#5685.136db695`, the web export | `web-export.test.ts` | the export of a scene whose LUT isn't in the store answers `code: "asset_missing"`, that of one whose LUT has a NaN in it `code: "color.lut_invalid"`, and neither writes `index.html` |

The calls for each scene, in one `deep-show run`:

1. `{"call": "deep_show", "doc", "document", "t": "0s", "size", "include": ["issues", "pixels"]}`;
2. `{"call": "revisions", "doc"}`, whose newest row has to be `state: "current"`;
3. `{"call": "export", "doc", "out", "video": {"codec": "web"}, "track": []}`.

It reads `BLOCKED:`, never a pass, when a scene has no current revision, or when the same scene with a LUT the store
holds isn't exported with its page.

## A guard, not a failing start

The test passes at the base (`BASE-FAILURE.txt`): the export already renders its fallback page in the document's look,
and so already stops at the LUT. It holds the criterion while the export changes to carry the LUT, and it would fail on a
program that draws without reading the look.

The issue says the export "refuses" and names only the code and the missing page, so the reply's `outcome` isn't
asserted. At the base it is `stopped`, not `refused`, and the design doesn't tell the two apart.
