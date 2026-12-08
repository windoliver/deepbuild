# The dispute over #2659.c7555f79, and what this redraft judges

## What the first draft asserted

`tests/acceptance/2659/dirty.test.mjs` showed 200 animated rects through `deep-show run`, one still moving at
t = 5 s and 199 held past their last key, and made two live `eval` calls one frame apart, at 5 s and 5 s + 1/60 s.
It asserted that on the second call no node of a held item has `run: "ran"`, and expected that to pass on the
merge base ("as today").

## Why that cannot hold on the base (`2787cb642`)

Read in `crates/deep-canvas/src/schedule/mod.rs` and `crates/deep-canvas-motion/src/module.rs`:

- Every target item's `motion.channels` node reads `t` (`reads: ["motion.program", "t", "view(reduced_motion)",
  "self"]`). A `t` read enters the node's content key as the time itself (`key_in`, `Bound::T => h.int(self.t)`), and
  a node is marked changed exactly when its key changes (`settle`: `changed = !node.has_run || node.key != key`).
  So when `t` changes, every animated item's `channels` node runs and is marked changed, its values moved or not.
- Every document edit changes the document key (`doc_key`), which bumps `refs`. `motion.compile` reads `refs`, so it
  reruns with a new key, and every `channels` node, which reads `motion.program` by its writer's key, reruns too.

So on the base no frame runs one animated item's `channels` node without running every other animated item's. A
held item's nodes run at the second time of the first draft, and its test fails on the base, where the criterion
says "as today".

## What this draft judges instead

The criterion's change is "one item's key changed between two frames", and "as today" binds the test to what the
base does. An item's key changes only by an edit of that item (`item_key` over its canonical bytes), so the two
frames here are at the same time, 1 s, with one moving rect's fill changed between them by a second `deep_show` of
the board. Nothing else changes: not the time, not the view, not any other item.

"The nodes that read it" are read from the schedule's declared reads (the `schedule` call), closed over arrays: a
node reads the edit when its item is the edited one, when its operator reads the document (`refs`, `children`,
`siblings`, `asset`, a `set(…)`, or `self` per document), or when it reads an array (or a contribution folded into
one) that such a node writes, for its own item or per document. On the base this takes in `motion.compile`, every
`motion.channels` node (all read the program the document compiles to) and what reads their arrays: that is why
every moving rect may run, as today. It leaves out every still rect: nothing a still rect's nodes read changed.

The plant follows the Scope's line "an item whose values did not change is not marked changed because the shared
evaluation ran": a module whose shared evaluation marks every item of the document changed runs the nodes of items
the edit never reached, and the check fails naming them, `<operator> <item>`, one for every still rect.

## What the first draft's reading would need

A test that a held item's nodes don't run when `t` moves is a change of behaviour on the base, not "as today". If
the owner wants that, the criterion's text needs to drop "as today" and say the base fails; this draft does not
decide that.
