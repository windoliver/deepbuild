# Blind redraft of #4429's AC2, its static-orbit half

A blind redraft of one half of `tests/acceptance/4429/`'s AC2 (`#4429.a86b9a87`), written at the base `d80cb4477`
(origin/main) plus the first draft, nothing else. The job saw no fix, no branch and no pull request; it saw the dispute
only as the coordinator restated it. `light_clip.rs`, the allocation and bit-identity half, stays with the first draft.
AGENTS.md (Proof): a dispute about a blind suite goes to a blind redraft of that job; this is it.

## The criterion

AC2 `#4429.a86b9a87`: "`shadow::light_clip()` over 10,000 solids performs **0 heap allocations** (verified by
counting allocator) and returns bit-identical matrices to the merge base; a camera orbit over a static 10,000-solid
scene executes **0 shadow-pass draws** after frame 0 while immediately invalidating on any sun or caster change"

This folder covers its second clause, from "a camera orbit".

## The dispute

The first draft's `static_orbit.rs` drew each frame with `draw_offscreen(.., None)`. At the base, and in any program,
the key light's single fitted map (`scene3d.shadow`, `Renderer::shadow_job`) is drawn only when the frame's post
module reads shadows: `Renderer::jobs` calls `shadow_job` only for `Some(p) if p.shadows()` (the trait `Post`) and
otherwise lets the map go. So with no post module frame 0 draws no shadow pass, and the first draft's assertion that
frame 0 draws the map holds for no right program. In production the effects module's post module is the reader.

## The test

`orbit.rs`, the first draft's test with one change: every frame is drawn through `draw_offscreen` with a post module
whose `shadows()` is true and whose `jobs` adds no pass (`ShadowReader`, the smallest `Post` the trait allows: its
other methods have defaults). On the noop device one renderer draws the first draft's scene (`../4429/fixture.rs`: a
100 × 100 grid of painted boxes of varied sizes, heights and turns under a shadowed sun, so no cascades): frame 0
draws the key light's map; 12 frames orbiting the camera around it draw 0 shadow-pass draws each; the frame the sun
turns 0.2 rad draws at once and the next orbit frame draws none; the frame one caster moves 0.37 m draws at once and
the next draws none. Twin: under `Planted::key_shadow_keeps_stale` the sun's turn and the caster's move each draw 0
and are named.

## How it runs

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<this tree's own> node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-scene3d-render --test acceptance_4429_redraft_ac2_orbit
```

Registered as `[[test]]` `acceptance_4429_redraft_ac2_orbit` in `crates/deep-scene3d-render/Cargo.toml`. The first
draft's `acceptance_4429_static_orbit` is the retired first draft for this half; the implementation runs this one in
its place.

## Surfaces these tests read that the base lacks

The same as the first draft's for this half; the implementation supplies exactly these names.

- `deep_scene3d_render::Counts::key_shadow_draws: u32` (the `Counts` that `Renderer::counts()` returns after
  `draw_offscreen`): the draws the key light's shadow pass (`SHADOW_PASS`, `scene3d.shadow`) records this frame, its
  casters' draws and its culled rows' draws; 0 when the frame keeps the map an earlier frame drew, or draws none.
- `deep_scene3d_render::Planted::key_shadow_keeps_stale: bool`: the wrong program that keeps the key light's map
  while the scene's solid count holds, as `cascade_cache_keeps_stale` does for cascades.
- Unchanged from the base and read as they are: the trait `Post` (`shadows`, `jobs`), `PostFrame`, `Renderer::new`,
  `Renderer::counts`, `draw_offscreen`, `Planted: Default`, `deep_gpu::encode::Job`.

## Base run

`BASE-FAILURE.txt`.
