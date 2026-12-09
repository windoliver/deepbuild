# 0088: moving platforms

Status: accepted (#924). The design states the carry, the leave and ride links under Body `body@1`: character, Asset job: navigate and Check input: `nav.reach`; the decisions below are the ones written nowhere else.

## The carry

- **The body's own move is made in the platform's frame at the start of the step, then mapped by the platform's motion over the step.** `crates/deep-physics-rapier/src/character.rs`, `Rapier::walk_one`. The move Δ = P(k+1) · P(k)⁻¹ is the composed pose, so a turning platform keeps the body's distance from its axis and turns its heading by Δ's twist about up; a carry by the velocity at the body's point drifts outward, which the planted `platform_carry_by_tangential_velocity` shows.
- **`stands_on` names only a kinematic body.** `Rapier::ground`. It is the body that can carry the character; a static floor carries nothing and a dynamic body never carries a character, so neither is named.
- **The platform state is its own canonical entry, `<id>#platform` with `PLATFORM_FIELDS`, present only while the body stands on a kinematic body or carries a velocity; a checkpoint writes `stands_on` and `carried` under the same rule.** `Rapier::character_canonical`, `Rapier::character_bytes`. The design has both join every checkpoint and hash; a world whose characters never ride keeps the step hashes and checkpoint bytes it had before #924.
- **A jump on a carried step leaves at once: that step takes no carry, and `on_leave` applies from it.** `Rapier::walk_one`. A body walking off the edge is carried on that step and leaves after it.

## Ride links

- **A ride link's `shape` is the ride's index in `links.ride`.** `packages/jobs/asset-tools/nav/links.mjs`, `rides`. As a wall link's is its box's index, so the graph names the platform without a string table.
- **A graph with a ride link is `nav.graph@4`; one without keeps the version it had.** `packages/jobs/asset-tools/nav/navigate.mjs`.
- **The walker boards an open ride link by walking toward its far node until it stands farther than the graph's radius and two cells from the near node, then stands still until it is within two cells of the far node.** `crates/deep-logic/src/walker.rs`, `Walker::act`. The graph's floor ends within its radius and a cell past its last node, so that point is a cell onto the platform, and a unit that stands still is carried without walking off it. A board of a metre or more also keeps a unit that waited at the closed link from reading stuck under a 1 m `stuck` rule.
