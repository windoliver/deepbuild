# 0179: A party names the unit its player controls

Decisions in `crates/deep-logic/src/party.rs` and `packages/checks/playtest/`, from #5983.

- **`units.self` takes one i32 and nothing else.** An f64, or an i32 for each unit, is refused before any run. A gate that read the first element of any array would judge a run by a number the piece never meant as a unit.
- **A number keeps its old meaning.** A brief with `self: 1`, or none, takes the same path through the bots as before, so its tracks don't change.
- **A lost unit fails the run.** A `self` past the units, or on a unit that isn't alive, is `play.self` at the first step it happens. Clamping it would play on with a unit the piece didn't name.
- **The goal says whose leg it is.** The bots take each leg's unit from the `every` goals. A second list of units on the bot could disagree with the goal it is meant to reach. The legs go to the replica in a field of the run, since the extension host plays only a bot the check's input gives, unchanged.
- **The bot switches by the action the piece lists.** It never writes `self`. A written `self` is in no entry, so the replay would differ.
- **A switch has a limit.** The bot presses at most once for each unit, in a row, and then waits. A switch that changes nothing ends stuck at a step the failure names, not at the end of the span.
- **The stuck rule follows the controlled unit.** Read over every unit, one that drifts would hide a player who can't move.
- **Vehicle, craft, team and grid forms are unchanged.** The issue asks for the side and space forms alone. The team form already publishes its `controlled` unit.
