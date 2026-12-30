# 0179: What you held ends as input leaves the piece

Status: accepted (#301), on the owner's decision of 2026-12-29 that held actions and the pointer lock may end without a gesture when input leaves a piece. It changes the line in [0048](0048-held-actions-and-lock-end.md) that such a lock end writes nothing. The design gives the rule (canvas primitives: Control: actions: held actions and fine sticks).

- **One call for every cause.** `crates/deep-show/src/input/look.rs`, `input_leaves`. A press in another panel, a panel script's focus, a document going behind another, a window losing activation, the card and an ask all end a panel's point drag, held actions and lock there. A second cause at the same moment finds nothing held and writes nothing, so the order of two notices doesn't matter.
- **The card's own moment.** `look.rs`, `card_takes_input`. The hub hears of the card at its next call, so it goes back to the flick the ask was made at, runs panel scripts up to it and ends what is held there before anything later is played.
- **Two causes in an entry.** `crates/deep-canvas-input/src/look.rs`, `LOCK_ENDS`. `focus` (1) is focus or the window, `card` (2) the card or an ask. The pointer lock's transcript keeps the finer cause.
- **Serials.** `crates/deep-canvas-input/src/actions.rs`, `Live::left`. A release carries its own press's serial. A lock end carries the latest serial among the lock's press and the presses released with it.
- **A drag's entry keeps its press's flick.** `crates/deep-canvas-input/src/session.rs`, `drag_ends`. The moment input left is its last sample's, as a release's is.
- **The kit.** `crates/deep-canvas-input/src/kit.rs`, `rule_away`. The actions fixture holds an action and the lock as input leaves; the `input` part refuses an entry that ends no press, and a held press that never ends.
