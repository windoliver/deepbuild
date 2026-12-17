# Gear, rack and pulley joints run in dynamic mode as a coupling inside one articulation

Spike #4242 read three ways to run these joints in dynamic mode on Rapier 0.36.1. The coupling of two coordinates
of one articulation was exact with contacts and motors in the same step: 0.000% on a 2:1 gear pair and on Atwood
pulleys at 2:1, 5:1 and 20:1. Its seek equalled play, and it cost 4.4 µs a step for one pulley. This task lets
`caps()` run gear, rack and pulley joints that way in dynamic mode, and refuse every other form as it does today.

### Scope

- **Gear.** In dynamic mode, a `gear` whose `of` names two hinges, both `articulated` and in one articulation,
  holds the second hinge's coordinate at `ratio` times the first's. It is held as Rapier's coupling of two
  coordinates of one articulation.
- **Rack.** A `rack` whose `of` names an `articulated` hinge and an `articulated` slider of one articulation holds
  the slider's coordinate at `ratio` times the hinge's angle, in m per rad.
- **Pulley.** A `pulley` in dynamic mode names in `of` two `articulated` sliders of one articulation. It holds the
  first slider's coordinate plus `ratio` times the second's at its start. In dynamic mode a `pulley` with
  `length_min` or `length_max` is refused, naming the field: a coupling is two-sided and has no range. Its
  `pulley` ground points are kinematic mode's alone.
- **Damping.** A coordinate a gear, rack or pulley couples is undamped. The articulation's other turning
  coordinates keep the engine's 0.1 N·m·s/rad.
- **Refusals.** In dynamic mode the check still refuses, naming the joint:
  - a gear, rack or pulley whose `of` names a joint that isn't `articulated`, or that is in another articulation;
  - every path joint.
- **Caps.** `caps()` declares "It runs a gear, rack or pulley joint in dynamic mode only as a coupling of two
  coordinates of one articulation, held exactly and never slack, and runs path joints only in kinematic mode." It
  drops "It runs gear, rack, pulley and path joints only in kinematic mode." The declared damping sentence gains
  "nor is one a gear or rack couples".
- **Design.** The design's lines change as the spike's report proposes, once the owner agrees.
- **Kit fixtures.** `coupled/pulley_2_1`, `coupled/pulley_5_1`, `coupled/pulley_20_1`, `coupled/gear_pair_2_1`
  and `coupled/rack_pinion`, at 120 Hz and 4 substeps.

### Acceptance criteria

- [ ] `coupled/pulley_2_1`, `coupled/pulley_5_1` and `coupled/pulley_20_1` read the heavy weight's acceleration
  within 0.1% of (m1 − m2) g ÷ (m1 + m2): 3.270, 6.540 and 8.876 m/s². Each fixture's weights hang 1 m below a
  pulley 2 m up, and each runs until 0.05 s before its light weight would reach the pulley. Each string's length
  stays within 0.1 mm of its start.
- [ ] `coupled/gear_pair_2_1`, two hinges joined 2:1 with the first turned by a 1 N·m motor, reads the second
  hinge's angular acceleration within 0.1% of `ratio` × torque ÷ (I_a + `ratio`² × I_b). That is -4.167 rad/s² for
  the spike's discs.
- [ ] `coupled/rack_pinion`, a pinion turned by a 1 N·m motor driving a slider of mass m, reads the slider's
  acceleration within 0.1% of `ratio` × torque ÷ (I + `ratio`² × m).
- [ ] A seek to step 30 of each fixture equals play by step hash.
- [ ] In dynamic mode the check refuses, each naming the joint or the field: a gear whose hinges aren't both
  `articulated` in one articulation, a pulley with `length_min`, and a path joint.
- [ ] `caps()` declares "It runs a gear, rack or pulley joint in dynamic mode only as a coupling of two coordinates
  of one articulation, held exactly and never slack, and runs path joints only in kinematic mode." It no longer
  declares that gear, rack and pulley joints run only in kinematic mode.
