# Spike #5997: the program behind the game3d measurement

The readings and what they show are in [`docs/spikes/5997/README.md`](../../docs/spikes/5997/README.md). This
folder holds the program that took them.

The `game3d` set never shipped, so main's player has no `game3d` feature to build. The program runs at the measured
commit that `record.json` names, where the player's features split into `play` (physics and logic), `scene3d` (the
3D renderer) and `game3d`, and the catalog holds `player.game3d`:

```sh
git worktree add --detach ../spike-5997 "$(node -p "require('./docs/spikes/5997/record.json').commit")"
cp spikes/5997/*.mjs ../spike-5997/spikes/5997/
cd ../spike-5997
scripts/lease node spikes/5997/measure.mjs build figure game2d game3d full
node spikes/5997/measure.mjs record
```

To play the two games in `game3d` and in `full`, that worktree's app has to know the set:

```sh
node spikes/5997/lay.mjs
scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
scripts/lease cargo build --locked -p deep-logic --bins
CARGO_TARGET_DIR=target/acceptance-939-wat scripts/lease cargo build --locked --manifest-path tests/acceptance/416/interfaces/wat/Cargo.toml
mkdir -p target/played/bin
cp target/debug/deep-show target/debug/deep-logic target/acceptance-939-wat/debug/acceptance-416-wat target/played/bin/
node spikes/5997/play.mjs target/played/bin target/played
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
- `lay.mjs [builds]`: in a scratch checkout only, puts the built `game3d` and `full` where the app embeds its players
  and adds `game3d` to the export's list of sets, so the picker can choose it. The set isn't shipped, so this never
  runs on a branch that lands.
- `play.mjs <binaries> <out> [oval | walker]`: takes each game in `games.mjs` through the app and through both
  players. The app gives the world's and the logic's hash at every step. The game is then exported twice, once in the
  set the picker chooses and once in `full` (the planted `web_picks_full_set`), and each export is stepped from start
  to end in headless Chrome, its hashes read at every step and its picture taken 30 times a second of play. It writes
  `report.json`: the set each export got, how many steps differ from the app, how many pictures differ between the
  two, and, as the control, how many steps differ from the app with the first input a step late.
- `games.mjs`: the two games. `oval` is #923's world, kart and line with visible road, gates and kart, driven by two
  sliders. `walker` is a character on a heightfield with two textures of its own, music, a hop sound and a text
  overlay that counts the flags passed.
