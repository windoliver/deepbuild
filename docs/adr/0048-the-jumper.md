# 0048: the jumper's graph, its route and its presses

Status: accepted (#1069). The design states the jumper under Check input: playtest (`docs/canvas-primitives.md`, As built #1069); the decisions below are the ones written nowhere else.

## Where it runs

- **The jumper runs in the replica's play, beside the piece, as the grid bots do.** `crates/deep-logic/src/jumper.rs`, `Jumper`; `crates/deep-logic/src/play.rs`. The playtest extension takes or refuses it before any run (`packages/checks/playtest/bots.ts`), and the play steps it after each of the piece's steps, so its search is never the piece's logic, its entries are stamped at the next step with the writer `bot`, and a run's track replays it.
- **It reads the level from the item that publishes `units.pos`.** `Jumper::of`. That item's `assets` hold the level the side form names, which the side form's gate has already checked.
- **It acts only while the piece lists its action.** `Jumper::act`. A step whose listed rows hold no `move` row sends nothing, so a piece that lists its rows a step later plays the same run a step later.

## The graph

- **A span is the top of a solid or one-way row, in the level's row order.** `Level::parse`. Solid boxes are also what an arc must clear, with the level's hazards.
- **Every link is found by stepping the side controller.** `Sim`, `Sim::off`. The step order is #939's (ADR 0044), with g = 9.81 m/s² along −y and one substep at the piece's rate. A walk-off from a standing start at a span's far end, held toward one end, finds the drop link when it lands on a lower span; the same walk with a press at its last grounded step finds the jump link, which holds when the body next stands on the other span and never overlaps a solid box or a hazard on the way. So a jump link holds only for the speed the span lets the body reach, and `air` acts in the air.
- **A walk link joins two spans at one height that touch.** `Graph::of`.
- **A ladder link goes up only.** `Graph::of`. It joins a span whose top lies on the ladder's height to a span at the ladder's top. A body standing on the top doesn't overlap the ladder, so the controller can't take it down from there.
- **A span a hazard covers is never on a route.** `Graph::deadly`. A body standing there overlaps the hazard; the graph keeps its links, and the search doesn't enter it.

## The route

- **The route is the fewest links to a span inside the current region.** `Graph::route`. Breadth-first, links in the graph's order, so ties go to the lower link. A span is inside a region when a unit standing on it can have its centre in the region's box.
- **It plans again when, standing, its unit is more than 1 m from both spans of its current link.** `Jumper::strays`. It also plans when it stands, with no route, on a span outside its current region, and after each region it reaches.
- **Without a route it sends nothing.** `Jumper::act`.

## Its entries

- **A move is the stick at full tilt, 64, only when the pair changes.** `Jumper::send_by`. Toward the next link's direction, toward the ladder's middle until the unit's centre is over it, then up on the `climb` action, and toward the region's middle on its own span. Its last region stays its target until the unit stands inside it, and only then does it let go of the stick: a unit that enters the box from a ladder still climbs off the top, and one that passes through it in the air comes back to it.
- **A jump press is due on the last grounded step.** `Jumper::act`. The press is sent at the step after which the controller would carry the unit off its take-off span's end, so the piece reads it on the last step the unit stands.
- **Jitter delays a press by hash(the run's seed, the press's number in the run) mod (jitter + 1) steps.** `Jumper::delay`. The number counts the jumper's presses from 0, so a run played a step later draws the same delays.
- **A press on an actions control is the action entry `{action, repeat: 0}`.** `crates/deep-logic/src/play.rs`, `gesture`. It wrote the action's index as a bare number before, which only an index of 0 read as a press. Policies and the grid bots take the same gesture.

## Its stuck rule

- **A position's movement counts every number in it.** `packages/checks/playtest/judge.ts`, `moved`. A vec2 array's value is a list of rows, so a unit's position reads as `[[x, y]]`; it was read as one number and never moved.

## The planted programs

- **Each graph plant is the same arc with one rule changed.** `Plants`. `jumper_counts_rise` ends the arc at its peak and links it to a span the body is over there. `jumper_assumes_run_speed` starts the walk at the form's full `run`. The replica's `jumper-counts-rise` and `jumper-assumes-run-speed` give the jumper of a run the same graph.
- **`jumper-in-piece` charges the jumper's work to the piece.** `crates/deep-logic/src/play.rs`. Each step's work, one for the step and one for each link the search reads, joins the first item's logic fuel at that step.
- **`jumper-jitter-by-step` draws a delay by the step the press is due.** `Jumper::delay`.
