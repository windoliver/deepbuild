# 0151: A story's rules read its state after every step

Decisions in `crates/deep-logic/src/story.rs`, `crates/deep-show/src/verdict/story_voices.rs` and `packs/story-1.0.0` (issue #6004).

`story@1` runs a talk, its barks and its objectives from a graph an author wrote. Any library may be linked in its place, so nothing the library returns is proof.

- **The rules read bytes, not arrays.** The first 7,776 bytes of the state are public: which nodes and endings were entered, and which objectives are open. `story.reach` and `story.on` read them from the item's memory after each step. A program needs no output array for a check, and can't leave one out to hide a gap.
- **An unwritten state means no objective is open.** A program that never calls `story_init` fails `story.on` at step 0 with objective −1. It isn't skipped.
- **A run plays from its own seed.** Run i takes its seed from the check's seed and i, for the bot and the piece alike, as `behave.reach` does. Two rules given the same input share one set of runs, since twenty runs of a village cost far more than reading them twice.
- **A run that trapped proves nothing about later steps.** With no other fault, the rule is `BLOCKED` with the trap as its reason. A fault found before the trap still fails.
- **`story.on` names the objective whose closing left none.** That is the objective an author has to mend. When several closed in one step, one that was open just before is named ahead of one that opened and closed in that step.
- **The validator refuses what a running story can't recover from.** An objective with no source, a node nothing leads to and a choice past the graph's end are all found before a step runs. Whether a guard can ever hold isn't, because that needs a play: `story.reach` finds it.
- **A bark row may only name its own speaker's lines.** Otherwise a guard's bark would play in the smith's voice, and `story.voices` would pass it, since each line is right on its own.
- **A take's length is measured from its sound.** The speech record says what was asked for. A take cut short after it was made still carries that record.
- **The speech record must be of that very audio.** A record of another file, or none, leaves the voice unknown, so the node is `BLOCKED` and named.
- **A take is transcribed alone.** In a mix, a neighbouring line can lend it the words it lacks.
- **The state lives in the program's own memory.** A checkpoint of the program is a checkpoint of its story, and the kit saves nothing itself.
