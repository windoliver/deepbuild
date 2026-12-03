# UniversalTypeBox

A TLA+ model of the box at the foot of every page (#4436): what your words do by the page shown, what its send control reads before the press, and what happens to your words when the card refuses the press or the hub errs.

- Pages: an ask's page, a session's page, a project page, no page. Words are a rule or preference change, or task words.
- `NoLostDraftOnRefusalOrError`: words you typed are in the box, on their way to the hub, or accepted by it (`crates/deep-app/src/words.rs` clears them on the card's `Sent`, `card.rs`).
- `NoSilentDeadKey`: Return on an ask's page answers nothing and says so.
- `ExplicitActionPreview`: with words in the box, its send control names what Send will do: Answer, Steer, Draft change or New project.
- `UniversalRouting`: on an ask's page words answer that ask only; on a session's page they steer that session (`session.note`); elsewhere a change drafts a proposal (`box.say`) and other words take the new-project route.
- `DraftedProposalOpensCard`: once the hub drafts a proposal, the box is empty and the window shows its card.

`UniversalTypeBox.cfg` is the app's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `clears-on-refusal` | the box clears its words on every press | `NoLostDraftOnRefusalOrError` |
| `silent-return` | Return on an ask's page does nothing and shows nothing | `NoSilentDeadKey` |
| `send-reads-send` | the send control reads Send whatever Send will do | `ExplicitActionPreview` |
| `ask-starts-work` | words on an ask's page start work | `UniversalRouting` |
| `session-not-steered` | words on a session's page go anywhere but that session | `UniversalRouting` |
| `rule-as-new-project` | a rule change on a project page takes the new-project route | `UniversalRouting` |
| `draft-waits-for-click` | a drafted proposal leaves the box full and its card shut until a click | `DraftedProposalOpensCard` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config UniversalTypeBox.cfg UniversalTypeBox.tla
```

`TLC-RUN.txt` holds one run of each config. `tests/acceptance/4436/model.test.ts` runs them all.
