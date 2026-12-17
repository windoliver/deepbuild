# 0106: A game build judges the pinned engine by what it prints

Decisions in `packages/checks/game-project/`, from #5965 and #5518. They hold for the pinned engine, Godot 4.5-stable for macOS, and were measured on it.

- **The extension ships the pin, never the engine.** 0097 pinned the engine for one oracle and said nothing ships it. That still holds: `game.build` reads the same file from the fetch lock's cache, holds it to the same SHA-256 and reads BLOCKED without it. The extension repeats the path and hash because a package holds only its own files. A check never downloads.
- **An error line fails the build, whatever the exit code.** The engine exits 0 after an asset that doesn't import, a script that doesn't parse and a missing texture, and it still writes a package. It prints each of them as a line starting `ERROR:` or `SCRIPT ERROR:`. The one line listed as the engine's own comes from the sandbox: it looks for the system's certificates, which the build never needs. A warning passes; #559's approved list decides about those.
- **A signal or the deadline is the engine's, so it reads INCONCLUSIVE.** Import runs once and export runs once. The check keeps back a tenth of its deadline, at most 10 s, to stop the engine and name the step before the host gives up on the check. The engine's crash handler is off, since it spent over 30 s on a backtrace and turned a crash into a timeout.
- **The engine runs self-contained.** On macOS it ignores `TMPDIR` and writes every export's settings to one file in your temp folder, so two builds at once could read each other's. An empty `_sc_` file beside the app moves its settings, cache and temp files into the run's folder, and each step starts with none of the last one's.
- **Each step starts with an empty docs cache.** With no cache the editor builds its class reference at start, and a thread of an export platform it makes for that can outlive it. That race aborted 5 of 26 launches here. With a cache of the right version that lists no classes, 0 of 24 aborted, and nothing in a build reads the class reference. The 358-byte file was saved by the pinned engine itself.
- **Duplicate UIDs are found by our own reader, before the engine starts.** The editor only warns of two files with one UID, keeps the one it scans last and exits 0, so a scene silently loads the wrong file. Outside the editor the engine answers a UID only from its cache. `uids.ts` reads the declaration of each form: a text resource's first tag, a binary resource's header, an imported file's `.import` and a script's `.uid`. It skips what the editor skips and compares IDs as the engine decodes them, since two spellings can be one ID. On one project with every form it listed the 19 pairs the engine warned of, and no other.

## What it doesn't see

- A script that nothing loads is never parsed by the engine, so a mistake in it prints nothing.
- A UID that no committed file declares is #559's.
