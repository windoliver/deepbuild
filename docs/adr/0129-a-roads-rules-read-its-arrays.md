# 0129: A road's rules read its arrays, never its library

Decisions in `crates/deep-logic/src/roads/` and `packs/roads-1.0.0` (issue #1269).

`roads@1` has two halves that must not trust each other. A library drives the traffic, and any library may be linked in its place. The kind rules say whether what it drove was right.

- **The check lays the roads; a library only reads them.** Lanes, connectors, which connectors cross, lights, shares and rates are worked out once, at check, into one table. The library and the rules read the same table, so a library can't move a stop line to pass it.
- **The rules read the arrays a picture reads.** They find each vehicle's nose from `pos`, `heading` and its class's length, and place it on its lane themselves. They measure its speed from where it was a step before, and call it dwelling only at rest at its due stop, so a false `speed` or `state` hides nothing. They count who entered and left on their own and compare that with the library's `entered` and `left`.
- **A run is read a step at a time and never held.** An hour of 512 vehicles is 36,000 steps of 24 KB. The rules keep one step and a few numbers a vehicle, so an hour costs the memory of a second.
- **A rule with nothing to read is `BLOCKED`.** A run in which nobody crosses a stop line says nothing about red lights. It gets a `why`, not a pass.
- **Whether a vehicle could have stopped is settled when its light turns amber.** The rule notes it then, for each phase, from the vehicle's measured speed and its distance to the line. Later it can only ask whether the vehicle crossed. The speed at the crossing would excuse one that sped up.
- **A wait at a red light isn't counted, and doesn't start the count again.** The time a vehicle stands at green adds up until it moves, so one stuck through many cycles is found.
- **A vehicle enters a junction only when it can leave it.** The library holds it at the line until the lane beyond has room and no granted vehicle is on a connector that crosses its own. No queue can block a crossing street. Streets that are full all the way round one block can still lock, as real ones do; `roads.stuck` then names who waits.
- **A long body cuts its corners, and all three see it.** A vehicle's nose keeps to its path and it points there from the point one length back. The check lays stop lines by that body, the library keeps its gaps by it and `roads.clear` tests it. A body that followed the path like a rope would look right on a straight and drive through its neighbours at every turn.
- **A standing gap is short only when it is short both along the way ahead and straight.** Round a bend, the strip ahead of a vehicle can clip one that stands farther off than the gap, and the straight distance can pass over one in the next lane.
- **A queue through a tight bend is one queue.** Such a bend parts a street into two lanes, and whoever waits behind it waits for the light ahead of it.
- **Junctions closer than a vehicle are refused.** A streetcar that stands between them blocks one or the other. The refusal names the street, and drawing the two as one junction is the author's choice.
- **Classes are counted by name, not by place.** Two pieces that differ only in the order of their keys have one hash, so they must give one set of arrays.
- **A body's width isn't an input.** The issue's classes give a length. A vehicle up to 7 m long is taken as 1.8 m wide and a longer one as 2.5 m, which `roads.clear` needs to tell a pass from a touch.
