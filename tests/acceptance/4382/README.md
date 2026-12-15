# Acceptance tests for #4382: the thin native app shell

Written blind from issue #4382, the design rows it links (The app's toolkit, The canvas's GPU layer, Trusted ring;
Keymap, placement, window) and the base commit `17595a62f`. The implementing agent doesn't edit these files; a dispute
goes to a blind redraft of this job.

Run: `node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4382/` (its own `CARGO_TARGET_DIR`).

## Surfaces the tests name

- `Cargo.lock`, `vendor/`, `.cargo/config.toml` (AC1, AC5).
- The release `deep-app` with `DEEP_APP_EXIT_AFTER_FIRST_FRAME` and its `first-frame-ms` line, measured as
  `docs/spikes/337/measure.mjs` does; limits judged by `scripts/benchmark.mjs`'s `judgeLimit` per reference Mac
  (Mac15,12 and Mac17,10); off that Mac a test reads `BLOCKED`, a loaded or throttled reading `INCONCLUSIVE` (AC2).
- `deep-replica --view sidebar --rows 1000 --hover 0..40 --out <dir>` writes `hover.json`:
  `{ rows: [{ index, id, bounds: [x, y, w, h] }], steps: [{ from, to, viewsRepainted, repainted: [id], damage: [[x, y, w, h]] }] }` (AC3).
- `deep-replica --view needs-you --cover <panel|canvas> --out <dir>` writes `layers.json`:
  `{ layers: [{ id, kind: card|panel|canvas|chrome, band, bounds }], hits: [{ at, layer }] }`, the hits the top layer at
  the card's centre and four corners (AC4).
- `deep-replica --view sidebar --rows 1000` writes `snapshots/sidebar.json` whose `row` nodes carry `id` and `ax_index` (AC4).
- `deep-replica --first-screen --scene3d --out <dir>` writes `render.json`: `{ backend: metal|vulkan|dx12, layers: [kind] }` (AC5).
- Planted shells: `deep-replica` built with `--features env-plants`, `DEEP_SHELL_PLANT=hover-invalidates-root` (AC3)
  and `DEEP_SHELL_PLANT=panel-over-card-band` (AC4).
- AC6 runs the named suites the base holds (no `tests/acceptance/1453` exists at the base), and checks them unchanged.
