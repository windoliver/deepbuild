# 0086: A written overlap fails once, and its parting adds no energy failure

Status: accepted (#4236).

- **Read before the first step.** `physics.audit` reads the bodies the document writes into each other before it steps (`crates/deep-physics-rapier/src/runner/audit/written.rs`). It sweeps the x bounds of the colliders and takes parry's contact for each candidate pair. Rapier's `query()` overlap gives a hit with no depth and no normal, so it can't give the move that clears the pair. The move, the patch and the text live in `deep_canvas_physics::overlap`, which names no backend type.
- **A pair has parted once its depth settles.** The solver corrects all of a depth: it has no deadzone. A written pair is no longer read as written once it stops touching, or once its depth moves no more than 1e-6 m in a step. Until then the pair's contact fails nothing again, and its steps are left out of the energy rule, as the steps an input starts are. Ending the parting when the depth first reaches `penetration.max` was too soon: a 1 m cube written 0.2 m into a floor rises past its rest, falls back, and failed the energy rule at step 150 by 1.26%.
- **A still subject adds no energy.** A subject whose energy above its least potential never passes its weight times the solver's allowed linear error (0.005 m at a length unit of 1) is left out of the energy rule's total. A cube resting as the solver holds it has only the solver's jitter, which read as 62% of a near-zero total.
- **Bodies not in `bodies`** (a breakable's pieces) are not read.
