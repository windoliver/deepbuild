# 0057: An answered card's receipt keeps its page ten seconds, then the next ask opens

Status: accepted (#1843, the owner's ruling of 2026-12-02: "Keep receipt, then move").

## What it governs

`crates/deep-app/src/card.rs` (`tick`, `RECEIPT_KEEPS_PAGE_MS`, `receipt_shown_out`) and docs/technical-design.md, "After you answer".

## Decisions

- **After you answer a card while another ask is open, its receipt keeps the page for 10 s, then the window opens the next ask.** #1806's suite needs the receipt still in the tree 5 s after the answer, though another ask is open; #1843's needs the next ask's card to arm after an answer. The design said the page moves at once, which the first can't meet; the main of 2026-12-01 kept the receipt for good, which the second can't meet.
- **10 s, not 5 s:** the receipt must outlast #1806's 5 s reading with room for a slow tick on a loaded machine.
- **A hold still keeps the page while it counts down**, and the move waits for it.
- **The last ask's receipt is unchanged:** it keeps its page and the keyboard goes to the list (#1807). Whether another ask is open is read again when the 10 s end: if none is by then, the receipt is the last one and stays.
- **An ask answered elsewhere is unchanged:** its card stays until you move (#1806).
- **Undo inside the 10 s drops the timer**, and opens the ask again in the record (a held yes or a default); a later answer starts a new one. A plain answer's receipt has no Undo, since the hub can't undo it (#1844).
