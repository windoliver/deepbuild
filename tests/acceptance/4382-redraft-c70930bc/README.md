# Blind redraft for #4382: idle RSS no higher than the merge base's `deep-app`

Written blind, by a job that never saw an implementation. It read issue #4382's body, the design sections `node scripts/design-section.mjs --issue 4382` prints (the Decided row "The app's toolkit", the Trusted ring, Keymap, placement, window), and the base `552df8a88`: `AGENTS.md`, `docs/spikes/337/measure.mjs` (#337's idle method), `scripts/benchmark.mjs` (`fingerprint`, `references`, `idleMark`, `idleSince`, `judgeLimit`), `scripts/lease`, `scripts/throttle.mjs`, `crates/deep-app/src/main.rs`, `crates/deep-app/src/panel_module.rs`, `crates/deep-app/Cargo.toml`, `crates/deep-local-socket/src/lib.rs`, and `tests/acceptance/4375/` and `tests/acceptance/4372/` for form. Per AGENTS.md the implementer doesn't edit these files; a dispute goes to a blind redraft.

It covers one clause of criterion 2: "idle RSS no higher than `deep-app`'s at the merge base on the same Mac" (relaxed from 40 MB by the owner on 2026-12-06), on the reference Macs Mac15,12 (M3, 16 GB) and Mac17,10 (M5 Max, 64 GB).

## Surfaces it uses

- `cargo build --release --locked -p deep-app`, through `scripts/lease`: the shipped release app, no features. The head builds in the checkout with `CARGO_TARGET_DIR=<checkout>/target`. The merge base is exported with `git archive` (every `GIT_*` variable stripped from git's environment, no `.git` copied) into `<tmp>/deep-4382-c70930bc-base-<sha>/`, and builds there with `CARGO_TARGET_DIR` set to that folder's own `target`. A later run reuses that export and its target.
- The app started with no arguments, `deep-app`, the way a person opens it, with `HOME` set to a fresh empty folder per launch. That is the app's first launch: its one window, no hub, nothing kept. The app prints `first-frame-ms N` on stderr when its window has drawn its first frame; the reader waits for that line.
- #337's idle method (`docs/spikes/337/measure.mjs`): once the first frame is drawn, 5 s to settle, then a 20 s idle window, and the resident set size (`ps -o rss=`) at its end. A run whose app ended before its first frame or during the window stops the reading.
- `scripts/throttle.mjs timed --wait 30`: one timed grant per test holds the whole reading, `read-idle-rss.mjs`. Inside it each program is launched once untimed (macOS checks a fresh binary on its first launch), then five runs, the base's and the other's launches taking turns.
- `scripts/benchmark.mjs`'s `judgeLimit`, with the machine's `fingerprint`, each run's `idleSince` over its idle window, and its load average.

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4382-redraft-c70930bc/
```

`DEEP_4382_BASE` names the merge base; it defaults to `552df8a88489690646492a5d049673aaeee4c410`, the base the change was made on, which `git merge-base HEAD origin/main` no longer finds once the change is on main. The head is the checkout the suite runs in. When HEAD is the base, the test says so in its diagnostics and still reads.

Each launch opens a real window and activates the app, so the screen changes during the reading.

## Criterion, tests and planted twin

| ID | Clause | Tests | Planted twin it must reject |
|---|---|---|---|
| `#4382.c70930bc` | Idle RSS no higher than `deep-app`'s at the merge base on the same Mac, on Mac15,12 and Mac17,10 | `on Mac15,12 (M3, 16 GB) the release deep-app's idle RSS is no higher than the merge base's deep-app's`; `on Mac17,10 (M5 Max, 64 GB) …` | `planted: a program holding 512 MiB of random bytes reads over the merge base's deep-app in every run and never passes`: a C program compiled in the test that fills 512 MiB with random bytes, prints the app's first-frame line and waits. It goes through the same reader and judge against the base app's reading, and needs no reference Mac. |

Results: `PASS` only from `judgeLimit` on the named Mac. Off that Mac the test fails `BLOCKED`, naming the Mac. A grant that doesn't come in 30 minutes, a loaded run (under one core idle), battery, Low Power Mode or a thermal state that isn't nominal fails `INCONCLUSIVE … this is not a pass`.

## Assumptions a redraft may revisit

- **How the app is started.** #337 started `deep-app --panel crates/deep-app/panels/codex`. At the base, a plain release build exits at once with that: the codex panel's `main.js` imports `quotes`, which only a `spike`, `panel-check` or `fixtures` build serves (`panel_module.rs`, `data()`). The issue means the shipped release app, so this suite starts it as shipped, with no arguments, and a fresh `HOME` so it reads no person's record, hub or kept window and claims no one's single-app slot.
- **The limit is the merge base's worst of five.** "No higher than `deep-app`'s at the merge base" is read as: every one of the head's five idle readings at or under the largest of the base's five, taken in the same timed grant, launches alternating. `judgeLimit` then passes all five within, fails all five over by more than its margin, and calls anything between `INCONCLUSIVE`. The spike reported worst of five. With HEAD at the base the head and the limit are the same program, so a base run reads `PASS` or `INCONCLUSIVE`, never `FAIL`.
- **Only the app's own process is read**, as #337's method reads it; a child it starts is not counted.
- **The planted program's 512 MiB** is fixed. The twin test checks that the base app reads clearly under it (under 80%), else it proves nothing.
