# 0177: The clock is read in whole seconds, from a script or the host

Decisions in `crates/deep-logic/src/clock.rs`, from #833.

- **Whole seconds, recorded when they change.** A reading at each step would put 60 entries a second on the input track, and a save, a replay and a bake key all carry the track. A piece that needs time inside a second counts its own steps.
- **The track comes first, then the script.** A replay is given the run's track and the brief's script together. The track's readings stand for the steps they cover, and the script goes on from the step after the last one, so a replay reads what its run read and a run from a save goes on past its track.
- **A script's steps count from the piece's step 0.** A save made at step 120 opens at step 120 of the same script, so a jump at that step is the time you were away. In a bake whose items run at two rates, the steps are those of the fastest item that reads the clock.
- **A script gives a UTC offset of 0.** The design's script holds no offset, and the machine's own would make a check read differently from one machine to the next.
- **A check with neither a script nor a reading at its first step is refused.** The piece would otherwise read an empty clock, and a check that passed on it would say nothing about time.
- **A clock reading is no input of a branch.** A rewind and a fork drop the inputs after their step. They keep the clock's later readings, or a piece would replay those steps on a stopped clock.
- **A live session records only past the furthest step it has run.** A seek back replays the steps it ran on the readings they had.
- **A session opened on a track that holds clock readings records none.** It is a replay, and the host's clock would change what it reads.
- **`clock` is no name for a piece's own source.** It would give one name two shapes, and a script would write to the wrong one.
