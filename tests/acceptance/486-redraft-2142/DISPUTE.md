# Dispute: #486's relief and coat-normal tests, after #2142

**What the first draft asserts.** `tests/acceptance/486/relief.test.ts` holds #486's AC4 (`#486.5d0001c4`) and `coat-normal.test.ts` its AC5 (`#486.c1e9a9b8`). Both read the base's tangent sign:

- AC4 names its −1-handed part as the mirrored plate, which the base's unit box makes −1, and expects the plant `bump_ignores_handedness` to fail naming `twin`.
- AC5 writes a fixed tangent-space `coat_normal` and expects the coat's peak to move the way the base's box frame turns it.

**What #2142 changes.** Its AC3: "`dot(cross(n,t)*w, dP/dv)` has one sign over the box, cylinder, sphere and generated tangents." The owner chose glTF's sign (2026-11-30): b = cross(n, t) × w points against dP/dv, as a file's TANGENT gives it. The unit box, the cylinder's bottom cap and generated tangents flip; the sphere, the cylinder's side and top cap, file tangents and the shader keep theirs. On that work an unmirrored box face is +1 and a box mirrored in one axis −1, so the first draft's twin and coat tilt read the other way round.

**The redraft.** This folder, written blind at `6f374693a` from #486, the design and the owner's decision as quoted in `README.md`, holds AC4 and AC5 under the glTF sign. `BASE-FAILURE.txt` records its run at the base: the handedness and coat tests fail on the box's sign alone.

**A defect on main that is not this dispute's.** On main since #1397, the value proof refuses every composed operator that calls `core.bump@1` (`operator.value`, `zero_normalize` at `bump_call__n`), so AC4's two shading tests, here and in the first draft, stop before they draw. `BASE-FAILURE.txt` quotes it.

The first draft stays as written and runs by hand only; #2142's change maps both files to this folder in `redrafted` in `scripts/lanes-lists.mjs`.
