# #6318 evidence: a playtest moves what its logic drives

One document on both builds: a car a bot drives, and two gates its logic slides open as the car comes near. A driver takes each gate's place from a logic output, and a solid gate in the world follows it. The film's pictures are `deep-show`'s own export of the document with the playtest's own inputs. The strips and captions under and above them are drawn from `rows.json`, the three logic numbers `deep-drive` and `deep-show` give at each step.

- `playtest-before-after.mp4`: before the fix, then after it, 8 s each.
- `before-after.png`: both at 4.6 s (top) and 7.0 s (bottom).

| Build | Steps at which the playtest and the canvas differ | Where the played car ends | Where the canvas's car ends |
|---|---|---|---|
| this branch with the fix's source files taken back out | 455 of 480, first at step 25 | 10.44 m, stopped at gate 1 | 25.23 m |
| this change at `71804118b9` | 0 of 480 | 25.23 m | 25.23 m |

With gates that never open, the played car ends at 10.44 m on both builds. So before the fix, a playtest of a car showed the gates open in the logic's numbers while the solid gates stood still. It gave no notice.

## A document without a vehicle

Before the fix such a playtest is refused, as the issue says. The blind suite `tests/acceptance/6318-redraft-a` gets this answer at step 0, and passes 2 of 2 on this change:

```
physics_refused: the scene's motion refuses it: ref_unresolved at drivers/paces/vars/a
```
