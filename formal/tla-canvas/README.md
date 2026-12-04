# CanvasMergeAndUndo

A TLA+ model of the canvas document's three-way merge by ID (`merge` and `merge_as` in `crates/deep-canvas/src/document/merge.rs`), for #4419. The base holds three items: `x` in alpha's layer, `y` in bravo's and `t` in yours, with no parents, no lights, `requires.core` 0 and no `requires.modules`, under a budget of `Cap` lights. Two writers, each one of alpha, bravo and you, make one edit each to the base: set an item's parent, delete an item, create a child of an item or a light in their own layer, change `requires.core`, add a module to `requires.modules`, or change an item's content. An edit by you to another writer's item takes it into your layer, as a patch does. An agent's edit is not limited to its own layer: the model asks what the merge does with a side that wrote outside it.

The merge picks each item and each field of `requires` three ways (`core` as one value, `modules` by module name), so an entry both sides changed differently is a conflict. Before it returns a clean merge it refuses a side whose writer is an agent and that changed, created or deleted an item outside its own layer (`not_your_layer`), and runs the check on the merged document: a parent cycle, a parent that names no item, or more lights than the cap, that neither side already had, makes it invalid. A layer here is its writer, so the model does not cover a side rewriting a layer's `writer`; the unit tests do.

- `NoParentCycleInCleanMerge`, `NoDanglingRefInCleanMerge`, `NoBudgetOverflowInCleanMerge`: a clean merge has no cycle, unresolved parent or overflow that neither side had.
- `NoSilentRequiresConflictDrop`: a clean merge keeps every `requires` field a side changed.
- `NoCrossLayerOwnershipViolation`: in a clean merge no agent side changed an item outside its own layer.
- `MergeSymmetric`: `merge(base, a, b)` and `merge(base, b, a)` give the same outcome and document.
- `OwnValidDisjointEditsMerge`: two sides that write only their own layers, clash nowhere and add no error merge cleanly, so refusing everything does not pass.

`CanvasMergeAndUndo.cfg` is the fixed merge. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `no-check` | the merged document is returned unchecked (main's before #4419) | `NoParentCycleInCleanMerge` |
| `whole-requires` | `requires` is picked whole, and dropped when both sides changed it (main's `.ok()` before #4419) | `NoSilentRequiresConflictDrop` |
| `no-owner` | no side's writer is checked against the layers it wrote (main's before #4419) | `NoCrossLayerOwnershipViolation` |

Run each from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config CanvasMergeAndUndo.cfg CanvasMergeAndUndo.tla
```

`TLC-RUN.txt` holds one run of each config.
