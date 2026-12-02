# #4152: the shipped app's first screen on a new home

Taken Dec 1, 2026 on the reference Windows machine (Windows 11 Pro 10.0.28000, ARM64), from `target\DeepBuild` as
`node scripts/app-runtime.mjs` and `node scripts/app-folder.mjs` lay it out, with `PATH` cut to `C:\Windows\System32`
and a new temp home (`HOME`, `USERPROFILE`, `LOCALAPPDATA`, `APPDATA`, `TEMP`, `TMP`). Nothing was pressed.

- `first-screen-before.png`: main at eda3e695e. The window opens on the box, with "The hub isn't answering" and no Set
  up, because the window keeps its frame in `%LOCALAPPDATA%\DeepBuild\app\window.json` on its first frame (#1808), and
  setup read anything in that folder but the app's lock and socket as a finished setup.
- `first-screen-after.png`: with the fix, the same launch opens on Set up, as the Mac's does
  (`docs/evidence/1349/fixture/first-screen-no-agent.png`).
- `first_launch-base.txt`: `cargo test -p deep-app --test first_launch` at main, failing for that reason.

The clean account's recorded run (#4152, `tests/acceptance/1355/README.md`, AC1) is still owed: only a person makes it.
