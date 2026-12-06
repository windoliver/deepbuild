# 0080: Breakables solve an elastic lattice, and a body's contact loads the piece it reaches first

Status: accepted (#132).

## Stress loading

- **The pieces are an elastic lattice.** Each piece is a node with three displacement components; each whole bond is a spring across its shared face, of stiffness × area ÷ length, along the face's normal and 2.5 times softer across it. Anchored pieces are fixed nodes. The loads are gravity plus each piece's contact impulse ÷ the step's time, turned into the frame of the piece's body; a group of pieces with no anchored piece has its own acceleration taken out, so a falling wall carries no stress. `crates/deep-canvas-physics/src/breakable.rs`.
- **Exactly `iterations` conjugate-gradient iterations a step, warm-started from the last step's shifts and preconditioned by each piece's own 3×3 block.** The count never changes and nothing tests for convergence. Each piece's block carries the stiffness of its own bonds, so the solve reaches the same balance in fewer iterations on lattices whose bonds differ in area and length.
- **A piece carries no rotation, so a push across a wall's plane loads its bonds in shear alone.** A 100 kg shot at 40 m/s stopped in one 120 Hz step pushes a brick of a 0.2 m wall with 480 kN, about 6 MPa across its bonds, so a stress-loaded brick is shot out only when its shear strength is below that; the suite's lintel was 10 MPa in shear and is 3 MPa by the owner's call, with 110 kPa in tension, which contact loading, comparing the weakest mode, breaks either way. Giving pieces rotations would let a pushed brick peel its bonds in tension, and was tried: six components a piece, each bond's spring at its face's centre carrying bending and torsion, a mode's stress its force plus six times its moment over the face's side. The 2 m cantilever of the suite's 225 kPa beam then broke at its root, near 1 MPa of bending under its own weight, in the same step as its notch, and the stress-loaded shot wall lost 829 bonds and came apart, so the lattice stays translational.
- **Why not Gauss-Seidel on bond impulses.** Twelve sweeps move an impulse about one bond a sweep and halve it at each: a hammer on a 10-piece beam reached its weak bond at a fraction of its force, and nothing broke. And the least impulses that balance a wall carry no bending, so the lintel over a gap was never in tension. Conjugate gradients solve a 10-piece chain within the 12 iterations, and the lattice's springs carry bending.
- **The checkpoint holds each piece's shift, 12 B a piece, not each bond's force.** A bond's force follows from its two pieces' shifts exactly, so a seek restores every bond force; the wall's 300 pieces hold under 5 B a bond.
- **A world with breakables checkpoints its state as a delta against its state as built, with its broad phase seeded.** Most of a wall's state is its 300 hulls and its unused body slots, which never change until a piece is released, so a checkpoint costs about what has changed since the build. The reference seeds a copy's broad phase with every collider's box, as the first step does, so the checkpoints do not carry the whole tree. The shot wall's checkpoints fall from 772 KB to 26 to 28 KB; most of the rest is the broad phase's tree, which Rapier reorders when a piece is released, so the delta is deflated, and they hold 7.1 to 7.8 KB with two pieces released.

## Contact loads

- **A body's contacts with a breakable that it reaches later in the step than its first give their impulse to the piece it reaches first.** Later means a separation at the step's start more than the solver's allowed linear error past its nearest contact's. A body with `ccd` meets every contact its next step reaches (#191), so a fast shot stopped by one piece shares its stop with the corners of the pieces beside it, which it never reaches.
- **Each piece's collider is its hull built around its own centre and inset by 0.05%.** A hull a metre from its own origin gave a block resting on the beam a landing impulse three times its weight. Pieces released beside their neighbours met them face to face, and the coincident faces gave contacts that threw them apart.

## Drawing

- **Released pieces are `hull@1` items, flat-shaded.** Smooth normals across a hull's few faces pillowed every piece. `deep-gpu run` takes the store root as `evidence` and reads a breakable's source mesh from it when `assets` does not name it.

## The audit's energy rule

- **A motor's work counts as energy it adds.** Each joint motor's work, its load times its coordinate's change, summed over a second past `energy.max_gain` of the world's energy fails the rule, naming the body and the joint. A hinge swinging at 4 substeps loses about 4% of its energy a second to the solver, which hides a motor adding 2%.
