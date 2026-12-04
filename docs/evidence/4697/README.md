# #4697: Needs you's heading with the hub down

Taken Dec 3, 2026 on the reference Windows machine (Windows 11, ARM64), from `cargo build -p deep-app --bin deep-app`
run with `PATH` cut to `C:\Windows\System32` and a new temp home (`HOME`, `USERPROFILE`, `LOCALAPPDATA`, `APPDATA`,
`TEMP`, `TMP`) holding only `DeepBuild\setup-finished.json`, so the window opens past Set up on no hub. Nothing was
pressed; each picture is the window 14 s after it opened, its invisible frame cropped.

- `heading-before.png`: main at 2978698ce. The heading reads `Needs youThe hub isn't answering since 2…`, the title
  and the count on one line with no gap, the count cut at the list's edge.
- `heading-after.png`: this branch. The count sits 8 pt past Needs you and ends in an ellipsis inside the list; the
  line under the heading still says since when in full, and the count's accessible name keeps its whole words.
- `failing-before-fix.txt`: `cargo test -p deep-app --lib rows::tests` with the new test and main's heading, failing
  because the count starts where Needs you ends.
