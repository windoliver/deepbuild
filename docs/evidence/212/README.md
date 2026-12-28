# #212 evidence: step blocks on film

`flock.mp4` is the product's own export (`deep-show run`'s `export`, H.264, 1280 × 720, 60 fps, 3 s), remuxed from its
`.mov` for viewing. `sheet.png` lays out five of its frames (taken from the film with ffmpeg) above what the same run's
numbers show (`checks.json`), main's reply to the same document, and criterion 9's one reading (`reading.json`).

**The film.** One logic item, `flock`, holds 8,000 agents and declares `parallel {blocks: 8, out: [{at: out_at,
stride: 24000}], fuel: 500000}`. Each step, `step` finds the crowd's centre, each of the 8 blocks moves its own 1,000
agents (a turn about the centre, a pull toward its ring, a push off the agent with the same number in the next
block, read as the step left it), and `join` writes the crowd's mean distance from the centre. Each block's slice is
one of the item's arrays, `p0` to `p7`, drawn by its own instancer in its own colour, so a colour is what one block
wrote.

## What the run's numbers show

| Check | Reading |
|---|---|
| Before, on main (`880c7f0cd`): the same document | refused, `logic_refused` at `items/flock/params` |
| After: presented, exported, frames | presented, exported, 180 |
| Steps, traps | 180 steps, no trap |
| Every position the film drew, against the program run block by block in Node's own engine | 4,320,000 numbers compared, none differ |
| The spread `join` wrote after the merge, against the same model | 180 compared, none differ |
| The same item baked by `deep-logic` in one instance (blocks ascending, descending, shuffled) and copy-on-write (1 thread; 4 threads ascending, descending, shuffled) | 7 runs, 180 step hashes and 7 full-state hashes each, all the same bits, no trap |
| Fuel: the busiest step, its busiest block, its critical path on 4 logic threads | 1,489,323; 121,371; 762,527 |

## What the film found

The first run of this film on the change was refused: `unknown_field` at `items/flock/params/parallel`, "logic@1.0
does not define `parallel`". The logic module took the field, but its kind's field list in the canvas didn't, so no
document could declare step blocks. `deep-logic`, which the acceptance suite drives, never reads that list. The field
is now in the list (`crates/deep-logic/src/module.rs`), and
`a_document_whose_logic_item_declares_parallel_presents_and_its_blocks_run` in `crates/deep-show/tests/logic_canvas.rs`
holds it.

## Graph layouts are the pictures they were

`graph.layout` is now declared `fixed_blocks` with 16 blocks. `graph-layouts.json` is each of the graph module's
fixtures (`layered`, `tie`, `fixed-blocks`, `over_budget`) presented and evaluated by main's `deep-show` and by the
change's on 1 and on 8 worker threads: every node's result is the same.

## Criterion 9: one reading, under load

`reading.json` is one reading on a release `deep-logic`, taken on a Mac17,10 at a one-minute load of 31.7 on 18
cores with a thermal state of fair, so it is a reading and never a budget result.

| | Reading | Limit |
|---|---|---|
| Merging 1 MB of slices (p50), one instance and copy-on-write | 0.016 ms and 0.024 ms | under 0.1 ms |
| The 8,000-agent fixture's step, copy-on-write on 4 threads over one instance (p50) | 1.08 × | at most 0.5 ×, under the copy-on-write verdict |
| Its mapping and page faults, summed over the 8 blocks (p50) | 0.615 ms | under 0.3 ms, under the copy-on-write verdict |

The stored verdict is `one_instance` (#245), so the app runs no copy-on-write step and the last two rows bind
nothing; they read as the spike did.

## Run them

```sh
node docs/evidence/212/export.mjs <deep-show> <out dir> <deep-logic> <main's deep-show>   # the film, flock.json and checks.json
ffmpeg -i <out dir>/flock.mov <out dir>/flock-frames/f%04d.png
node docs/evidence/212/reading.mjs <release deep-logic> <out dir>/reading.json
node docs/evidence/212/sheet.mjs <out dir> <out dir>/sheet.png
node docs/evidence/212/graph-layouts.mjs <main's deep-show> <deep-show> <out dir>/graph-layouts.json
```

`export.mjs` assembles the program with #544's assembler (`tests/acceptance/544/wat`), built from a copy outside the
checkout into `target/bench-212-wat/`.
