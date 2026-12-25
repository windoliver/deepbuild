# 0162: a wing reads the air once a step and clamps its deflection

Decisions in `wing.rs` and `doc/wing.rs` of `crates/deep-canvas-physics/src`, and in `forces.rs` and `character.rs` of `crates/deep-physics-rapier/src`, from #5989.

- **A wing's push is worked out in f64 beside the wind's.** The law is a pure function of the wing, the air at its point and the body's state, built from the pinned functions, so every backend and machine gets the same newtons. The backend only reads the state at t(k), adds the push and holds it over the substeps.
- **The document refuses a deflection past `deflect_max`, and an entry is held at it.** A number in the document, or a `set` input's own `value`, is something its author can correct at check. An entry comes from a control or a logic item while the world plays, where a refusal would stop the play, so the wing turns as far as it can, the way a real control surface meets its stop. `lift` past `lift_max` is held the same way.
- **`air` lends a wing its velocity and nothing more.** The wind's `applies_to`, `strength`, coupling and `air_density` say what that wind pushes. A wing has its own density, and outside the wind's `region` its air is still.
- **`strength` scales lift and drag and leaves `alpha` alone.** Outside the wing's own `region`, or on a body that is switched off, it reads 0 N at the angle it has.
- **Only moving air wakes a body.** A craft parked in still air can fall asleep; a wind that its wing reads keeps it awake.
- **A character's lift takes the place of its fall.** While `lift` is above 0 the vertical speed changes by (lift − g × `gravity_scale`) × dt, and the move goes through the same controller, so floors, walls and slopes stop a flyer as they stop a walker. On the ground a lift under gravity leaves the body standing. At 0 the body takes the path it took before `fly` existed.
- **Checkpoints and step hashes hold a deflection and a lift only where there is one.** A world with no wing and no `fly` writes the bytes it always did.
