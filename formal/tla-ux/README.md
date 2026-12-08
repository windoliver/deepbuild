# UX models

Five TLA+ models of the app's UX, each with its own configs. `TLC-RUN.txt` holds one run of each config of each.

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

## AnswerAndUndoFlow

A TLA+ model of answering asks on their page (#4438): the card arming in the window it's drawn in, where the keyboard is, and what happens after an answer. Three asks are open; ask 1's yes is one the hub holds before its step, so the hub can take it back, and the others are plain answers.

- `CardAlwaysArmsOnCompactWindow`: a card shown for its arm interval is armed, in a window 600 pt tall as in one 960 pt tall. Its header and its options block keep their height and its body scrolls between them, so card and box fit the page (`crates/deep-app/src/card.rs`, `page_card`).
- `NoFocusTugOfWar`: the keyboard is where you last put it (card, box or list). A frame never takes it back for the card once you moved it. Opening an ask, by you or by the page moving on after a receipt, gives its card the keyboard (#1462).
- `UndoWiredAndFlowAdvances`: Undo on an answer the hub can take back (a held yes) opens the ask again at the hub (`ask.undo`), and an answered card's receipt keeps the page 10 s and any hold, then the next open ask opens ([0057](../../docs/adr/0057-an-answered-cards-receipt-keeps-its-page-ten-seconds.md)). Undo on a plain answer takes back only the card's receipt, as the hub refuses to reopen one.

`AnswerAndUndoFlow.cfg` is the app's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `fixed-card-height` | the card keeps a fixed 560 pt least height, so a 600 pt window's page never holds it and the box | `CardAlwaysArmsOnCompactWindow` |
| `card-reclaims-focus` | the open card takes the keyboard back on the next frame after you moved it to the box | `NoFocusTugOfWar` |
| `receipt-stalls` | the answered card's receipt keeps the page for good while another ask is open | `UndoWiredAndFlowAdvances` |
| `undo-card-only` | Undo takes back only the card's receipt and sends the hub nothing, even for a held yes | `UndoWiredAndFlowAdvances` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 1 -config AnswerAndUndoFlow.cfg AnswerAndUndoFlow.tla
```

`tests/acceptance/4438/model.test.ts` runs them.

## ViewClarityAndQuietness

A TLA+ model of what a person sees at rest and when something fails (#4439): the hub answering, still being read or down; a failed write to the hub; an untitled session; and the four operators reaching the page and its details.

- `ThreeEmptiesDistinct`: an empty place reads as one of three empties (`crates/deep-app/src/empties.rs`): nothing needs you, reading, or the hub isn't answering. They differ in words and in mark, only the first is calm, and with the hub down every page says so (`rows::hub_down_line`), never the calm one.
- `NoRawDebugOrIds`: a failed hub call reads in plain words, what happened and what happens next (`hub::why`), never the error's debug form; an untitled session's title reads as its agent's name or a plain word, never its raw ID.
- `MaxFourTopLevelOps`: at rest the window holds the list, the page and the box, and every step is View, Select, Answer or Type. A session's details (Terminal, Changes, Checks, About and the like) open one Select away.

`ViewClarityAndQuietness.cfg` is the app's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `calm-while-hub-down` | with the hub down the page draws the calm "Nothing needs you" | `ThreeEmptiesDistinct` |
| `debug-error-shown` | a failed hub write shows the error's debug form, such as `Io(Os { code: 32 … })` | `NoRawDebugOrIds` |
| `untitled-shows-id` | an untitled session's title draws its raw ID | `NoRawDebugOrIds` |
| `details-on-top` | a session's details are drawn at rest beside the list, the page and the box | `MaxFourTopLevelOps` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -config <cfg> -metadir <tmp> -workers 1 -cleanup ViewClarityAndQuietness.tla
```

`tests/acceptance/4439/model.test.ts` runs them.

## CrossSurfaceConsistency

A TLA+ model of what reaches you when an ask opens (#4440): the menu bar's count, a click on it, and the routes one ask alerts on. Up to two asks open and close; the hub goes down and comes back; macOS notifications are allowed or denied; the window is open or closed, key or not, and shows the list, the ask's own session's page or another's.

- `MenubarAlwaysShowsCount`: with the hub answering, the status item's title is the number of open asks, whatever macOS says of notifications; that it is off is a row of its own (#1455, `crates/deep-app/src/lib.rs`, `menu_bar_line`). With the hub down it says so, since a number may be old. A click on it leaves the window open and key, on the first open ask when one is open (#1809).
- `AtMostOneInterrupt`: each ask alerts on at most one route. One that comes due while the window is key alerts in the window alone, whatever page it shows: no OS banner and no sound (`crates/deep-app/src/notify.rs`, `Notifier::focused`; [0087](../../docs/adr/0087-a-key-window-posts-no-notification.md)). Unfocused it posts one banner, or none with notifications off. Nor does a phone get it: the app tells the hub it is focused (`app.focus`), and the hub then sends the ask to no device channel (`packages/hub/src/channels.ts`, `due`). Unfocused, the ask takes the routes you said in words; the model gives it the banner alone, and choosing the Mac or the phone by when you last used the Mac is #1574's.

`CrossSurfaceConsistency.cfg` is the app's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `count-gives-way-to-notice` | with notifications denied the status item shows the notice in the count's place (the app's `count-gives-way-to-notice` plant) | `MenubarAlwaysShowsCount` |
| `stays-windowless` | a click on the status item leaves the window closed (the app's `stays-windowless` plant) | `MenubarAlwaysShowsCount` |
| `banner-while-focused` | a key window showing the list or another session's page still posts the ask's banner, as the merge base did (the app's `banner-while-focused` plant) | `AtMostOneInterrupt` |
| `banner-and-phone` | an unfocused ask posts a banner and sends a phone push, as a route to both would (the hub's `phone-while-focused` plant is its focused half) | `AtMostOneInterrupt` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 1 -config CrossSurfaceConsistency.cfg CrossSurfaceConsistency.tla
```
