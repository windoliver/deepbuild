# Blind redraft of #2659's fifth criterion: one item's key changed between two frames

Written blind by a job that saw only issue #2659's body, the design sections it links (`node
scripts/design-section.mjs --issue 2659`: Constraint, Operator and read set, The cost model) and the base commit
`2787cb642` (main). No implementation existed. It replaces the first draft's test of this criterion,
`tests/acceptance/2659/dirty.test.mjs`, which cannot pass on the base; `DISPUTE.md` says why and what this draft
judges instead. The implementing agent doesn't edit these files (AGENTS.md, Proof).

Read at the base for surfaces only: `crates/deep-show/src/main.rs` (the `run` scenario, the `eval`, `schedule` and
`deep_show` calls, start arguments), `crates/deep-show/src/start_args.rs` (`planted_named`),
`crates/deep-show/src/frames.rs` (the `eval` reply's `nodes`), `crates/deep-canvas/src/schedule/mod.rs` (`key_in`,
`settle`, `load`, `nodes`), `crates/deep-canvas/src/registry/mod.rs` (`Sealed::schedule`) and
`crates/deep-canvas-motion/src/module.rs` (the motion operators and their reads).

## The criterion

`#2659.c7555f79`: "With one item's key changed between two frames, only that item's node and the nodes that read it
run on the second, as today. A planted module whose shared evaluation marks every item changed fails, naming the
nodes it ran". The ID is `#2659.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed, white space
collapsed (`criterionId` in `scripts/proof-change.mjs`). The Scope adds: "An item's dirty class is what it is
today: an item whose values did not change is not marked changed because the shared evaluation ran".

## Reading

- **The board.** 100 rects, each moved by its own channel from x 0 to 300 over 2 s, and 100 still rects no channel
  targets. Both frames are at 1 s, when every moving rect is between its keys.
- **One item's key changed between two frames.** `deep_show` the board, `eval` at 1 s, `deep_show` it again with
  one moving rect's fill (`m050`, `ink` to `accent`) changed, `eval` at 1 s. An item's key is its canonical bytes,
  so this is the one change; the time and the view are the same on both frames.
- **That item's node and the nodes that read it.** Read from the schedule's declared reads, the `schedule` call's
  `phases` and `contributions`, closed over arrays: a node reads the edit when its item is the edited one; when its
  operator reads the document (`refs`, `children`, `siblings`, `asset`, a `set(…)`, or `self` per document); or when
  it reads an array, or the array a contribution folds into, that a node already reached writes, for the same item
  or per document. On the base that holds `motion.compile`, which reads `refs`, every `motion.channels` node, which
  reads the program it writes, and what reads their arrays: so every moving rect may run on the second frame, as
  today. It holds no node of a still rect.
- **Run.** `run: "ran"` in the second `eval` reply's `nodes`; `kept` and `hit` did not run their operator.
- **As today.** The test passes on the base. It also holds that the second frame runs a node of the edited item,
  so a frame that ran nothing does not pass.
- **The planted module.** Its shared evaluation marks every item of the document changed, its values moved or
  not. The same check, on the same scenario, must then fail, naming `<operator> <item>` for the nodes it ran
  beyond the edit's readers: one for every still rect.

## Run it

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/2659-redraft-ac5/ac5-one-item.test.mjs
```

The file builds `deep-show` itself with `cargo build --locked --bin deep-show` under a throttle build grant (`--wait
60`, `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, the checkout's `target/` or `CARGO_TARGET_DIR`). A grant that
doesn't come fails the test with `INCONCLUSIVE: no build grant`, never a pass. `lane.json` says how the lane runs it.

## Criteria to tests

| ID | Test | Wrong program it fails on |
|---|---|---|
| `#2659.c7555f79` | the first test: after the edit, the second frame at 1 s runs a node of `m050`, no node beyond the edit's readers, and no node of a still rect | a shared evaluation that marks unchanged items changed; a frame that runs every node (`runs_every_node`'s kind); a frame that runs nothing for the edited item |
| `#2659.c7555f79` | the second test: the same scenario under `deep-show run --planted shared_evaluation_marks_every_item_changed` fails the first test's check, naming a node it ran for every still rect | a plant that changes nothing, or marks only some items; a start argument `deep-show` refuses |

## Surfaces the implementation adds

| Surface | Shape | Meaning |
|---|---|---|
| `deep-show run --planted shared_evaluation_marks_every_item_changed` | a start argument, before the scenario's line, as `planted_named` takes the others | Seals the motion module in a planted form: its one shared evaluation of the program per frame marks every item of the document changed whenever it runs, values moved or not, so every node that reads an item's `self` (or its dirty classes) runs again. Everything else is the shipped module's |

The planted name is reachable only by passing the start argument; the shipped program never reads it. Every other
surface (`deep_show`, `eval` and its `nodes`, `schedule`) is the base's, unchanged.
