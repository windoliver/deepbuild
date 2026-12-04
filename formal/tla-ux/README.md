# FourOperatorClosure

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

`TLC-RUN.txt` holds one run of each config.
