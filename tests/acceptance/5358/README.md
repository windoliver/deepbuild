# Acceptance test for #5358: #969's taste call renewed on the frames main draws after #5352

Criterion `#5358.8a9af0dc`, verbatim:

> `969-redraft-ac7a/taste.test.ts` is run on main after #5352. Its two pictures are judged, and the call is recorded on
> their hashes, so the test passes unchanged. This follows #5092's form.

Written blind at main 33a6f72754.

## What was read

- `AGENTS.md` (Proof); issue #5358. `node scripts/design-section.mjs --issue 5358`: it links no section.
- The surface the issue names, `tests/acceptance/969-redraft-ac7a/`: `README.md` (what the test does, how it runs),
  `lane.json`, `tsconfig.json`, `taste.test.ts` (its one test, and `inconclusive` in `tests/acceptance/969/helpers.ts`,
  which fails with `INCONCLUSIVE: ...`), `TASTE.json`, and that file's history for the hashes of the call before.
- The twin form: `tests/acceptance/1015-redraft-4609/twins/matches-nothing/lines.json`, `twinOverlay` in
  `scripts/proof-runs.mjs`, `tests/acceptance/969/twins.json`.

## What the test does

`renewed-taste-call.test.ts`, one test: it runs `tests/acceptance/969-redraft-ac7a` unchanged with vitest from the
repo root, as that folder's README shows, inheriting the environment, and requires the run to exit 0 with
`Tests 1 passed (1)` and no `INCONCLUSIVE` in its output. That test passes only on a `looks_right` call in
`TASTE.json` recorded on exactly the hashes of the two frames this run draws.

## Planted twin

`twins/call-on-other-frames/lines.json`: `TASTE.json` records the call on other frames, the hashes of the call made
before #5352 (`before.png` `6de9a696…`, `after.png` `2803f701…`). The redraft's test then reads INCONCLUSIVE ("a call
on other frames than this run's"), so this test fails.

## How it runs

```sh
npm ci --ignore-scripts
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5358 --testTimeout=3700000
```

It runs alone (`lane.json`): the run it starts builds deep-show with cargo when not yet built, draws on the GPU and
writes `docs/evidence/969/969-redraft-ac7a/`.
