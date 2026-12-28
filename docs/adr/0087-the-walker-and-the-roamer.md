# 0087: the walker and the roamer

Status: accepted (#273). The design states both bots under Check input: playtest (`docs/canvas-primitives.md`, As built #273); the decisions below are the ones written nowhere else.

## The walker

- **It runs in the replica's play, beside the piece, as the jumper does.** `crates/deep-logic/src/walker.rs`, `Walker`; `crates/deep-logic/src/play.rs`. Its search is never the piece's logic, so the piece's fuel is the same as a policy bot's sending the same entries.
- **A move entry every step it acts, not only when the pair changes.** `Walker::send`. The design's "when that pair changes" would leave a step's listing untested: a walker that ignored the listing would send nothing while its pair held, and the twin that does would pass.
- **Straying is measured from the link it is on, not the whole route.** `Walker::off_route`. A route that doubles back, round a divider, passes near where a push can put the unit, which then never plans again and walks into the divider.
- **A node is in a region when its floor point is in the box.** `Region::holds_node`. A unit's position is its feet, so that is where its position will lie when it stands on the node.
- **An airborne metre costs 5 % more than a walked one.** `Walker::plan`. A bake links a gap from every floor node that can clear it, so at equal cost the route can take off from the farthest-back node and fall short; the premium makes it walk to the edge and take the shortest jump.
- **A jump arms again at its take-off node once the unit stands there with its presses spent.** `Walker::act`. A jump that falls short lands it back where it starts, and it tries again rather than waiting at the foot.

## The roamer

- **Its archive lives in the playtest extension; its moves in the replica.** `packages/checks/playtest/roamer.ts`, `Roam`; `crates/deep-logic/src/roamer.rs`. A round is one replica play of the recorded track that first reached the chosen cell, which restores the cell's state as replay does. The run field `roam: {from, round}` has the replica drop that track's entries stamped after the cell's step and the roamer write sticky moves from there. The hub plays only a bot and a track its run gave or recorded, so the bot stays the input's and every track, a finding's too, is a play's own; entries past a replay's span are never read. The position-writing twin lives in the replica.
- **A round's first heading aims at a neighbouring cell that holds a navigation node and no archived cell covers.** `Roam.run` sends it as `roam.toward`; `Roamer::heading` turns it into the stick in the unit's frame, with no action held so the unit walks into the cell's band. Cells beside such a cell weigh more and every cell's weight falls with the square of the times it was chosen. Random headings from random cells leave the corners of a 10 × 10 m floor unmet inside 6,000 steps; the nodes come from the piece's own graph, so a walled room still stays unreached.
- **`fell` is the first step below `kill_y`, else the first step outside the bounds.** `Roam.fellAt`. The round that leaves the level is played on without the bot for one more round's steps, so a unit that walks out of the bounds before it drops below `kill_y` is named where it drops, and its replay finds the same step.
- **A round leaves its cell when the unit reaches another column of `cell_m`.** `Roam.run`. A jump changes the height band, so counting bands would make a pit the jump can't leave look escapable.
- **A cell whose round stays in it is chosen again until a round leaves or `trap_rounds` have stayed.** `Roam.run`. Weighted choice alone would rarely return to one cell eight times inside a budget.
- **Sticky moves are a full-tilt stick in one of eight directions and, one time in four, one of the interface's argless actions.** `Roamer::act`. A new pair is drawn by hash(the run's seed, the round, the step) when its draw mod 100 is 95 or more. An action held more often keeps the unit off the floor's height band, whose cells are the ones that cover the nodes.
