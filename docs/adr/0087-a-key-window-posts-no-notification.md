# 0087: While the app's window is key, an ask posts no notification

Status: accepted (#4440).

## What it governs

`crates/deep-app/src/notify.rs` (`Notifier::focused`, `due`), `crates/deep-app/src/main.rs` (`post`), `crates/deep-app/src/record.rs` (`report_focus`), the hub's `app.focus` and `packages/hub/src/channels.ts`, the replica's `drive/said.rs`, and docs/technical-design.md, where a notification "skips the session you're looking at".

## Decisions

- **While DeepBuild's window is the key one, an ask that comes due posts no OS notification and plays no sound, whatever page the window shows.** #326 and #1845 skipped only the session whose page was open; with the list or another session's page open, a banner and its sound arrived on top of the window that already shows the ask. The window says the ask instead (#3232), and its row and the menu bar's count show it, so the ask reaches you once.
- **Unfocused, nothing changes:** one banner per session, after the ask has been open a second, and none with notifications off.
- **While the window is key, the phone gets nothing either.** The app tells the hub with `app.focus` each time the window becomes key or stops being key, and again on each connect. While the last word was focused, the hub sends no open ask to a device channel that hasn't had it yet (`packages/hub/src/channels.ts`, `due`). Once the app's connection closes, the hub reads it as unfocused, so a crashed app never holds your phone for good. Choosing between the Mac and the phone by when you last used the Mac is #1574's.
- **The record's notification rule stays in `Notifier`:** the app tells it whether the window is key, as it already tells it the session on the open page, so the multi-device replica and #1141's folded check, which never set it, keep #326's rule.
- **The headless replica stands for an unfocused window unless launched with `focused: true`** (the owner's ruling of 2026-12-07, "Replica stays unfocused"). Its window counts as key for everything else (#1461), and the suites that read its banners (#3232's AC2, #1100, #1345, #1463, #1531, #1998, #2403) launch it as before. #4440's focused cases launch it focused (`tests/acceptance/4440/redraft-ac4-focused/`), which retires the first draft's `focused.test.ts`. #3232's AC2, a banner for another session's ask while the window is key, therefore holds in the replica only; the app follows this record.
