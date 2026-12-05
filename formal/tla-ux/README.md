# UX models

Two TLA+ models of the app's UX, each with its own configs. `TLC-RUN.txt` holds one run of each config of both.

## UniversalTypeBox

A TLA+ model of the box at the foot of every page (#4436): what your words do by the page shown, what its send control reads before the press, and what happens to your words when the card refuses the press or the hub errs.

- Pages: an ask's page, a session's page, a project page, no page. Words are a rule or preference change, task words, a repo link (to a repo the hub knows or not), or a question.
- `NoLostDraftOnRefusalOrError`: words you typed are in the box, on their way to the hub, or accepted by it (`crates/deep-app/src/words.rs` clears them on the card's `Sent`, `card.rs`).
- `NoSilentDeadKey`: Return on an ask's page answers nothing and says so.
- `ExplicitActionPreview`: with words in the box, its send control names what Send will do: Answer, Steer, Draft change, New project, Open project, Add repo or Ask DeepBuild.
- `UniversalRouting`: on an ask's page words answer that ask only; on a session's page they steer that session (`session.note`); elsewhere a change drafts a proposal (`box.say`), a link to a repo the hub knows opens its project page, any other repo link is answered that starting from one is #1341's, a question is answered from the hub's reads and writes nothing, and other words take the new-project route.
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
| `link-as-new-project` | a repo link on a project page or no page takes the new-project route | `UniversalRouting` |
| `question-starts-work` | a read-only question starts work or writes | `UniversalRouting` |
| `draft-waits-for-click` | a drafted proposal leaves the box full and its card shut until a click | `DraftedProposalOpensCard` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config UniversalTypeBox.cfg UniversalTypeBox.tla
```

`tests/acceptance/4436/model.test.ts` and `tests/acceptance/4436-redraft-routes/model.test.ts` run them.

## FourOperatorClosure

A TLA+ model of what each of a person's four operators does in the app (#4437): View, Select, Answer and Type. Each step is one of them, or a key press:

- View: the window draws what it holds. Nothing is written.
- Select: a click, a notification, a link or a ⌘K choice opens an address (an ask, a session, a project, a page, the keyboard shortcuts), drafts `run <command>` in the box for a plug-in command (`words::open_command`), or drafts the preference's words for a ⌘, entry (`words::preference`). `SelectIsStrictlyReadOnly`: a Select writes nothing, and a command runs only after its approval card is approved.
- Answer: approving or dismissing a card. Approving the card a sent `run <command>` raised runs the command (`packages/hub/src/box.ts`).
- Type: typing in the box and sending it. Sending `run <command>` raises that command's approval card.
- Key: a table action, Pause (⌘.) or Later (⌘L), pressed by its key or run from ⌘K. Running a table action from ⌘K counts as pressing its key, not as Select, so it may write.

`NoDeadEndPreferences`: every preference ⌘, lists leaves a draft in the box when selected. Appearance and Keys, which left nothing, are gone; only Sounds is kept.

`FourOperatorClosure.cfg` is the fixed app. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `commandk-runs-command` | choosing a plug-in command in ⌘K runs it at once (the base's `installed::run_command`, kept behind `plant-commandk-runs-command`) | `SelectIsStrictlyReadOnly` |
| `dead-end-preferences` | ⌘, lists Appearance and Keys, which draft nothing (the base's `words::preference_entries`, kept behind `plant-dead-end-preferences`) | `NoDeadEndPreferences` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 1 -config FourOperatorClosure.cfg FourOperatorClosure.tla
```

`tests/acceptance/4437/model.test.ts` runs them.
