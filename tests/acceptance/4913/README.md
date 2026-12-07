# Acceptance tests for #4913: mark.bar@1 and the instancer's icon band in the kind registry

Written blind, from issue #4913 (its Scope and two acceptance criteria), the design (`docs/technical-design.md`:
Dogfooding, The canvas parity suite; `docs/canvas-primitives.md`: Registry and seal: registries, Paths: rays, finals
and the web player, Marks in 3D) and the base commit `7eea0e46c`, by a job that saw no implementation of this issue's
remaining work, no other branch, worktree or pull request. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

At the base, `mark.bar@1` is already registered (commit `7f78c2596`, with #960's merge): its schema, its description
and its Paths line. What the base lacks is a spec fixture that draws a bar: `bars::spec()` gives `fixture: {}`.

## Criteria and tests

| Criterion | Test | Surface |
|---|---|---|
| 1 `#4913.e5f978b6` | `ac1-bar.test.ts`, first test | `deep-show run` with `{call: "deep_kinds", op: "field", path: "mark.bar@1"}` and `{call: "deep_kinds", op: "search", query: "mark.bar@1"}`: the fields `anchor`, `offset` (unit `px`, default 12), `fill` (a form naming `array`, a column), `hide_at` (default 0.99) and `role` (default `health`), and the entry's search hit with a description longer than its name |
| 1 `#4913.e5f978b6` | `ac1-bar.test.ts`, second test | `deep-show run` with `{call: "kinds"}`: the `mark.bar@1` row (module `scene3d`) and its `fixture: {document, item}`; the item is a `mark.bar@1` whose `anchor` is an `instance@1` of the same document; `deep-gpu run`'s `view3d` draws that document as served (no assets, 480 × 360, one frame) and its `evaluate` path `items/<item>/bars` reports at least one slot `shown`, with `fill_px` above 0 and its rect inside the frame |
| 2 `#4913.9b3dade4` | `ac2-paths.test.ts` | `packages/contracts/canvas-paths.json` lists `mark.bar@1` once, from `scene3d`, and `node scripts/canvas-closures.mjs paths` prints no `FAIL paths:` line, its `PASS paths:` line, and exits 0 |

The fixture test reads the spec fixture where the `kinds` call serves it: the document must draw on its own in
`view3d`, so whatever feeds the instancer's slots has to be inside the document. The `view3d` reply and its
`items/<id>/bars` reading are #960's (`../960/helpers.ts`, `barsOf`).

## Planted twins

`twins.json` names, per criterion, wrong programs kept as `lines.json` edits (scripts/proof-runs.mjs, twinOverlay):

- `bar-hide-at-default-wrong` (criterion 1): scene3d's `mark.bar@1` schema gives `hide_at` the default 0.9; the
  describe test fails at `hide_at defaults to 0.99`.
- `bar-never-shown` (criterion 1): a bar shows only when its unit is selected, so the spec fixture draws none; the
  fixture test fails at `a bar is shown, filled, over a slot`.
- `paths-row-without-bar` (criterion 2): the Marks in 3D Paths row loses its `mark.bar@1` line; the paths lane fails.

## Run them

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4913 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4913/tsconfig.json
```

`ac1-bar.test.ts` builds `deep-show` and `deep-gpu` (`cargo build --locked`) through `../537/helpers.ts` and draws on
Metal; off macOS, or where `view3d` answers `unsupported_platform` or `gpu_unavailable`, the fixture test fails
`INCONCLUSIVE:`. `lane.json` runs the folder alone. `RUNS.txt` holds the base run and each twin's run.
