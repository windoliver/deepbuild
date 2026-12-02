# 0056: A late hub holds matched block entries

Status: accepted (#3920). The owner chose "B: deny only when late" over "A: fail closed always" on 2026-12-01, answered in a question dialog of the coordinating session and relayed by it.

## What it governs

`crates/deep-hook/src/main.rs` (`late_denials`, `LATE_DENIAL`, `forward`, `unanswered`) and the design's Hook protocol and Before each command sections.

## Decisions

- **A hub that was reached but missed its acknowledgement, or the reply by the hold it acknowledged, is late, not down.** deep-hook then denies a call any `block` entry matched, `fail_closed` or not, naming the entry and saying to retry once the hub answers. Before #3920 a late hub was treated as down, so the push, PR, merge and send holds, which are `block` entries without `fail_closed`, let 2.25% of hooks under load through unheld.
- **A hub that isn't listening is still down.** The non-`fail_closed` `block` entries allow and spool there, as #304 says: with no hub nobody can be asked, and the spooled call becomes the record.
- **Watch and warn entries never deny for lateness.** The `authority-*` entries only carry a call to the gate; they record it as late.
- **An entry deep-hook can't read whole doesn't deny for lateness.** It meets every call, so a late hub would deny every call in that turn; it holds by `fail_closed` alone, as #2219 says.
- **Marking the holds `fail_closed` was the alternative (A)**, which would also deny them with no hub listening and change #304's criterion; the owner rejected it.
