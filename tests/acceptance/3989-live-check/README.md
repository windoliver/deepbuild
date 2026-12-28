# Acceptance tests for #3989, criterion 3, entered through `deep_show`

`tests/acceptance/3989/` holds #3989's criteria at its first surfaces, criterion 3 at `deep-canvas-render check`. This
folder enters the same criterion through `deep_show`, where an agent meets it. Written blind from issue #3989, the
owner's surface contract and base commit `3ee0cf3cac`, which draws `nine_patch@1` and presents every document below with
no issue. No implementation was read, and no other worktree, branch or pull request. The implementer doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #3989 (Fields, "It can never", criterion 3) and the contract's section for this surface.
- `docs/canvas-primitives.md`: Control (`nine_patch@1`: the region with none named, the check's refusal), Image `image@1`.
- AGENTS.md (Proof) and `docs/adr/0001-code-carries-no-comments.md`.
- At the base, only for how surfaces are driven: `549/helpers.ts` (`useBuilds`, `Script`, `scenario`, `runShow`,
  `presented`), `3989/helpers.ts` (the fixture), `3990/` and `2085/` (`deep_show` and its `issues`), and
  `crates/deep-canvas-marks/src/nine_patch.rs`.

## Criterion to tests

| ID | Criterion | Tests | Surface |
|---|---|---|---|
| `#3989.72f7887e` | AC3: `left + right > region.w` or `top + bottom > region.h` is refused at check with `ui.nine_patch_margins` | `ac3-deep-show-refuses.test.ts` (2) | `deep_show` in a `deep-show run` scenario |

1. Margins against the region, four documents in one run: three refused, one presented.
2. Regions against the stored picture, three documents in one run: two refused, one presented.

The criterion names no planted program, so there is no `twins.json`. At the base every refusal below is missing, and a
check that refuses too much fails on the two presented documents.

## The surface under test

One `deep-show run` scenario a test, in `549/`'s world: an agent's session sends each document with `deep_show`
(`include: ["issues"]`), each under an ID and on a panel of its own. The answer's `outcome` and `issues` are read. The
picture is #3989's 64 × 64 fixture, made in the test and stored in the scenario's evidence folder by its SHA-256.

Each document is one `nine_patch@1` item `plate` at `box: [0, 0, 320, 180]` under an orthographic `camera@1`.

## Readings where the issue or contract left a choice

| Document | `margins` left, top, right, bottom | `region` | Answer |
|---|---|---|---|
| wide | 40, 10, 30, 10 | none | refused, `ui.nine_patch_margins` |
| tall | 10, 40, 10, 30 | none | refused, `ui.nine_patch_margins` |
| narrow | 20, 8, 20, 8 | `[0, 0, 32, 32]` | refused, `ui.nine_patch_margins` |
| snug | 34, 24, 30, 40 | none | presented |
| part | 10, 20, 30, 40 | `[40, 40, 64, 64]` | refused, `out_of_range` |
| whole | 4, 4, 4, 4 | `[64, 0, 32, 32]` | refused, `out_of_range` |
| inside | 4, 4, 4, 4 | `[32, 32, 32, 32]` | presented |

- **wide and tall** break one axis each, by 6 px, and fit the other, so each axis is read. With no `region` the limit is
  the stored picture's 64 px, which only the store knows.
- **narrow** fits the 64 px picture and not its region, so the region is what is compared, as the criterion says.
- **snug** fits both axes exactly: 64 over 64.
- **part and whole.** A region that leaves the stored picture in part or wholly is refused; neither is clipped. Both
  documents' margins fit their region's own size, so `ui.nine_patch_margins` isn't the answer. **inside** ends at the
  picture's right and bottom edges, so a check off by one px fails.
- **"Exactly one issue."** `outcome` is `refused` and the issues with the named code are one, with `severity: "error"` and
  the path `items/plate/params/margins` or `items/plate/params/region`. Issues of other codes aren't judged.
- **"Presented."** `outcome` is `presented`, with no error and no issue of either code.

## Gates

A machine without cargo fails `BLOCKED:`. It is not a pass.

## Run them

```sh
scripts/lease npm ci   # once, if node_modules is missing
node scripts/player-sets.mjs   # lays the player's bytes the deep-show build embeds
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/3989-live-check --testTimeout=600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3989-live-check/tsconfig.json
```

The file builds `deep-show` in `beforeAll` (a no-op after the leased build) and copies it to a temporary folder.
`lane.json` runs the folder alone (`binary`); no file is timed.
