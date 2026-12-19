# deep-module-catalog

## What it is for

The one catalog of shipped canvas modules (#1895; design: The canvas core). `SETS` names each set a host seals: deep-show's build sets `core`, `r1`, `r2` and `full`, deep-gpu-layer's `gpu-layer`, `gpu-layer.live` and `gpu-layer.pack`, the app's `app.scene-view`, and the web player's `player.figure`, `player.game2d` and `player.full`. A set builds on another and adds modules, and says in `why` how it differs. `modules(<set>)` builds a set's modules; `module(<name>)` builds one, for a host that wraps or plants it in its place.

## Where new code goes

- A module joins a set by its name in that set's `adds` in `src/lib.rs`, its constructor in `module`, and its feature in `Cargo.toml` under the sets that hold it. No host changes.
- A new set is a new `Set` and a feature named as the set with `-` for `.`, which its host turns on. `core` needs none.

## What it may import

The canvas core and the shipped module crates, each optional behind its feature, so a host links only the modules of the sets it seals. No host imports a module crate to build a shipped module: `scripts/module-lists-lint.mjs` fails a function outside this crate that builds two or more.

## Deviations

- The core's own tables of module names (`deep-canvas/src/registry`) are not here yet; moving them changes digests and follows in its own change.
