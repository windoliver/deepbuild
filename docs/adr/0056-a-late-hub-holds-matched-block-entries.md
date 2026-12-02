# 0056: A late hub holds matched block entries

Status: accepted (#3920). The owner chose "B: deny only when late" over "A: fail closed always" on 2026-12-01, answered in a question dialog of the coordinating session and relayed by it.

## What it governs

`crates/deep-hook/src/holds.rs` (`late_denials`, `hub_was_reached`), `crates/deep-hook/src/main.rs` (`LATE_DENIAL`, `exchange`, `forward`, `unanswered`) and the design's Hook protocol and Before each command sections.

## Decisions

- **A hub that was reached but missed its acknowledgement, or the reply by the hold it acknowledged, is late, not down.** deep-hook then denies a call any `block` entry matched, `fail_closed` or not, naming the entry and saying to retry once the hub answers. Before #3920 a late hub was treated as down, so the push, PR, merge and send holds, which are `block` entries without `fail_closed`, let 2.25% of hooks under load through unheld.
- **A hub that hangs up after acknowledging a call is late too**, since it took the call; one that refuses it or sends what doesn't parse is still away.
- **The watchdog counts the hub as reached when its socket takes a connection**, so a hook that reaches the hub only after its 48 ms is held the same way.
- **A joined project's route that doesn't connect is late**, as the design already counted it, so a matched block entry denies there too.
- **A hub that isn't listening on this machine's socket is still down.** The non-`fail_closed` `block` entries allow and spool there, as #304 says: with no hub nobody can be asked, and the spooled call becomes the record.
- **Watch and warn entries never deny for lateness.** The `authority-*` entries only carry a call to the gate; they record it as late.
- **An entry deep-hook can't read whole doesn't deny for lateness.** It meets every call, so a late hub would deny every call in that turn; it holds by `fail_closed` alone, as #2219 says.
- **pi's package isn't changed.** It reads calls through `deep-hook match` and doesn't yet tell a late hub from an away one, so a matched hold there still runs with the hub late; that is left open.
- **Marking the holds `fail_closed` was the alternative (A)**, which would also deny them with no hub listening and change #304's criterion; the owner rejected it.
