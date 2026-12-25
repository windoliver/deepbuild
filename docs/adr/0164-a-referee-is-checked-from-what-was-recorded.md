# 0164: A referee is checked from what was recorded

Decisions in `packs/team-1.0.0`, `crates/deep-logic/src/team.rs`, `crates/deep-logic/src/playmaker.rs` and `scripts/team-match.mjs` (issue #6007).

`team@1` holds the parts of a team ball game that a piece gets wrong quietly: shape, marking, the open pass, possession and the referee's calls. Any library may be linked in its place, so nothing it returns is proof.

## The library

- **An open pass is walked, never sampled at a fixed spacing.** At each point the library knows how fast an opponent's margin over the ball can fall at most: by both speeds, and by the turn, which is fastest beside the opponent. It steps no further than that margin lasts, and never less than 1 mm. A fixed spacing would let a pass through a defender standing between two samples.
- **Marking is an exact assignment, found by augmenting paths.** Eleven a side is 11³ steps of work. Greedy marking leaves the last defender a man across the pitch.
- **Contests are counted, and the draw reads the count.** Two units that tie for a loose ball are drawn for by hash(the run's seed, the contest's number). A draw keyed by the step gives another winner when the same contest comes one step later.
- **Offside is flagged at the pass and called at the touch.** The flags are taken from the positions of the step the pass is played. A library that waits for the reception has lost them.
- **The state holds a copy of its table and no address.** A checkpoint of the program is a checkpoint of its match, on any host.

## The check

- **`team.calls` reads the item's arrays, not the library's state.** Positions, the two events of a step, the holder and the ball are what a viewer sees. From those and the table it works out each call itself, in f64, and compares it with the one the piece reported. It links no library.
- **It believes the holder the piece reports.** Possession has its own fixtures. Judging it here again would need the unit's turn and facing, which a piece needn't publish.
- **A run is reported by its first wrong call.** After one wrong call the ball lies elsewhere in the two accounts, so later differences say nothing new.

## The playmaker

- **It tests a pass by its own means.** It takes an opponent to run at 7 m/s after 0.35 s, whatever the table says. If it asked the library, a library that calls closed paths open would be judged by a bot with the same fault.
- **Its reaction is time since the ball changed hands.** A person needs that moment to see who has it. Between changes it acts every step, so a longer reaction makes it lose more balls.
- **An action whose args is `point` is a new kind.** A shot is aimed at a place in metres, not at a cell or a listed row. Its row carries no place, and the entry is a press and a release of a point control on the ground, as a click gives.
- **A pass's error turns the path it tests, a shot's error the shot.** A pass is a row that names a unit and carries no angle.

## The match

- **The gallery's match is written in Rust and shipped as one program object.** An item links only libraries an installed pack carries, so the match can't be a library of its own. `scripts/team-match.mjs` joins its object to a small text shim, which holds the memory and the exports a program needs, with the toolchain's own linker. Then it names the memory import as the sandbox's linker expects.
- **Its sides are even by tuning, not by rule.** The keeper's reach, the shot's error and the tackle's odds were set so that the playmaker wins some and loses some. The band in the issue holds that. A change to any of them is a change to the band's evidence.
- **It isn't on the example ladder.** A rung is a piece of under 200 lines that teaches one part. This one is a whole match, and is listed as `arena-match.json` is.
