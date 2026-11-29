# 0027: What the app, hook-test and package code moved for size said in comments

Status: accepted (#3719, and main's size findings at fc09a09cb on `crates/deep-hook/tests/cli.rs`, `packages/extension-host/src/host.ts` and `packages/asks/src/index.ts`, which no issue names). The size ratchet's fix moves one named concept to a file of its own, and a new file starts with no comments (0001). Each note below is what a comment on the moved code said, with the file and the symbol it now governs. Nothing here is a new decision.

## deep-app

- **The dock draws each group's displayed panel as a cached view (#1482).** `crates/deep-app/src/views/cached_panels.rs`, `CachedPanels`. A panel draws again only when it's notified or the window refreshes, so a pointer over the list draws nothing on the page beside it. The list draws each of its rows as a cached view, and GPUI draws a cached view's own cached views again whenever it draws that view, so the list itself is not cached: it draws when a row does, and reuses the rest.
- **When the hub is read, and when the window says it isn't answering.** `crates/deep-app/src/record/hub_watch.rs`, `HubWatch`. It holds when to read the hub, and whether it answered the last read: since when reads have failed and when to try next, and since when the window has said the hub isn't answering and since when it's been down. `tick` reads at `now` unless the hub is down and its next try isn't due; `read` says whether it answered. Until a down hub has been down `SHOW_AFTER`, it's tried again at every tick. #1461's planted watch says the hub is down at the first read that gets no answer. `down` says whether the window says the hub isn't answering, and `since` since when that hub has been down.
- **An ask's page holds its card in the reading lane, with the box at its foot as the card's words (#1461).** `crates/deep-app/src/card/ask_page.rs`, `AskPage`; `ASK_PAGE` is the page's name in the window.
  - #1461's planted app draws the card in a replica and not in the real app.
  - Where the page was laid out is the card's slot, which a card presented there re-arms in when it moved. The slot is the window as it is now, so a window made larger keeps the card armable.
  - A card this presented again draws as it now is in the frame after (#1482): a notify made while a frame draws is dropped, so it is made once the frame is done.
  - The card keeps to the lane and scrolls inside itself (#1808); a narrow window's page has a title row for the count, the way back to the list. #1815's planted find opens its field there too.
  - The pictures a taste call judges draw beside the card, in a column of their own (#3234). Last, once every picture of the frame is laid out, the page tells the card what it drew, for the card to count (#3234).
- **A card's row is a line of text or a control with its label.** `crates/deep-app/src/question/row.rs`, `Row`.
  - `Call` is a row of the batched taste card (#1345): its ask, its lines, and the lines as one label; it's armed once the card is and each picture its own evidence lists was shown (#3234).
  - `SignIn` is a sign-in task's one button, and `Page` its plan line, which opens the maker's price page (#1349).
  - `Fold` holds the options past the ninth, folded behind their count until it's pressed (#1808).
  - `label` is the row's words, what an assistive client reads; `marked` is the row with its words through `visible`.
- **A view's record is read from the hub's list when the record holds one.** `crates/deep-app/src/views/read.rs`, `read`: what the view `kind` draws of `view`, with the session `opened` open.
  - Each open ask's row shows at its right edge when its default applies (#1458).
  - A record that holds the list's rows (#1463) is drawn from them: the asks and the sessions the hub built, in the list's order, with its titles and words, so the window, `deep` and `deep status` hold one list. How an ask waits (folded, later, held) is the inbox's.
  - Without that list, each open ask the core has shown is drawn, and one waiting for its batch isn't (#22). The row draws the question as the card does, its controls and direction marks shown (#1510).
  - An ask put off with Later goes below the open ones until it comes back, an hour before its default applies (#1462); the list reads when by its clock, and the view draws again when it comes back.
  - A session's page and its line draw the first session, or the one named "" when the record has none. A session's page adds why its turn ended failed and the reasons the core gave its verdict, in words (#2029).
  - Each running job's row is the hub's (#1925): a job whose tool reports no counter says how long it has run, which reads differently as the clock moves on.

## deep-replica

- **Opening a ⌘K entry in a replica mounts a page or runs a command (#366).** `crates/deep-replica/src/drive/opener.rs`, `opener`. A page mounts its view's panel in the extension slot, given the page as `props.page`; each page's runtime lives as long as ⌘K does, as the panel's does. A command runs as the app runs it, on the replica's copy of the hub (#1462).

## deep-hook's tests

- **Staging clones copy-on-write or not at all (#70).** `crates/deep-hook/tests/clone/mod.rs`.
  - `clone_tree` runs `deep-hook clone <from> <to>` and returns its exit code and stderr; `tree` lays out a folder of what staging meets: a file, an executable, a subfolder and a link.
  - Staging on Linux makes a reflink clone where the file system can make one, and exits 3 where it can't, so the command becomes an ask there and is never run against a plain copy.

## The extension host's routes

`packages/extension-host/src/routes.ts`.

- **node:http loads only for a package turned on.** `turnOn`. It is about 2.7 MB of heap the hub's core otherwise never holds.
- **A request has the call deadline to arrive whole.** `turnOn`. One that fails is that request's alone.
- **A package revoked while its listener bound is refused.** `turnOn`. Unloading it closes this listener too.
- **Trust is checked again once a body has arrived.** `serve`. Its body took time to arrive, so trust is checked again before the package sees it.
- **`BODY` is the largest request body a route takes.**

## An ask's chat-app thread

`packages/asks/src/chat-threads.ts`, `readThreads`. Main moved it there in its own change; these notes are what its comment on `index.ts` said.

- **Only your post since the task was raised counts.** An old exchange in the thread never closes a new task.
