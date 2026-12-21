# Spike #5997: the program behind the game3d measurement

The readings and what they show are in [`docs/spikes/5997/README.md`](../../docs/spikes/5997/README.md). This
folder holds the program that took them.

The `game3d` set never shipped, so main's player has no `game3d` feature to build. The program runs at the measured
commit that `record.json` names, where the player's features split into `play` (physics and logic), `scene3d` (the
3D renderer) and `game3d`, and the catalog holds `player.game3d`:

```sh
git worktree add ../spike-5997 "$(node -p "require('./docs/spikes/5997/record.json').commit")"
cd ../spike-5997
scripts/lease node spikes/5997/measure.mjs build game3d full
node spikes/5997/measure.mjs record
```

- `build <set>...`: each set built twice the way `scripts/player-wasm.mjs` builds it (the player profile, its
  environment and its relative paths), once keeping function names and once stripped, each bound by wasm-bindgen
  into `target/spike-5997/<set>/{named,stripped}/`. No `refs/player/*` ref moves.
- `record`: the stripped build's compressed size as `sets.json` counts it (Brotli at quality 11 of the WebAssembly
  and of the glue with its generated header), its modules as the built player reports them, and its code bytes by
  module, read from the named build. Each function's body counts to the module of the first crate its demangled name
  names (`OWNERS`, the longest match when two start at one place), so a generic instantiated for a module's type
  counts to that module; a function naming no module's crate, or a crate no module in the set holds, counts to
  `core`. `still_linked` gives the part of `core` that belongs to modules the set leaves out. It writes
  `docs/spikes/5997/record.json`.
