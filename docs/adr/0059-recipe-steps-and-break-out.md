# 0059: recipe steps and break-out

Decisions in `crates/deep-canvas/src/document/packs.rs` and its `packs/` folder, from #2131.

- **A recipe kind is expanded only by the `recipe` op.** `crates/deep-canvas/src/document/packs/expand.rs`, the step loop. Under another op the step's item would keep the recipe's kind and draw nothing, so the step is refused.
- **A condition false at check leaves its step out before the step's curve, spacing and count are read.** `crates/deep-canvas/src/document/packs/expand.rs`, the step loop. The step derives nothing. Over a list, the condition is read once per element instead.
- **An `at` with no `pos` of its own stands at the instance's origin, as a step with no `at` does.** `crates/deep-canvas/src/document/packs/expand.rs`, where a step's `at` is evaluated. This doesn't hold for a step that hangs from a parent of its own, such as the math pack's parts under `id(instance, all)`, nor for one an anchor or a relation places: `pos` offsets from those, so they are already offset.
- **A spacing along a curve is fixed at check, as a count is.** `packs.rs`, `driven_counts`. A spacing counts the copies, so no channel or driver may move an input it reads. The inputs are found from the names each count and each spacing reads, then through the lets those read in turn.
- **A break-out expands against a copy of the document's items.** `crates/deep-canvas/src/document/packs/derived_of.rs`, `derived_of`. The copy is what the instance's curves, builders and `ID` inputs name, and what its `broken_out` must find.
- **A break-out copies only the instance's own derived items.** `crates/deep-canvas/src/document/packs/derived_of.rs`, `own`. An own item is exactly `<instance>.<step>[.<index>]` for a step of the instance's recipe, indexed exactly when the step repeats. A nested recipe's item is its nested instance's to break out. The items the instance broke out before are copied as the document holds them.
