# Blind redraft of #4382 criterion 2's idle RSS clause (redraft 4941)

Written blind, by a job that read only issue #4382 as it reads on 2026-12-06, the design sections `node scripts/design-section.mjs --issue 4382` prints, and the base `17595a62f`. At the base it read `AGENTS.md`, `docs/spikes/337/measure.mjs`, `scripts/benchmark.mjs` (`fingerprint`, `references`, `idleMark`, `idleSince`, `judgeLimit`), `scripts/lease`, `scripts/throttle.mjs`'s usage, `crates/deep-app/src/main.rs`'s arguments, and `tests/acceptance/4375/` and `4372/` for their form. It never saw an implementation, another branch or `tests/acceptance/4382/`. Per AGENTS.md the implementer doesn't edit these files; a dispute goes to another blind redraft.

The owner relaxed the clause on 2026-12-06. It now reads: idle RSS no higher than `deep-app`'s at the merge base on the same Mac. This suite covers that clause only. Cold start, idle CPU, stripped size and build time, criterion 2's other clauses, are not here.

## How to run

```sh
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4382-redraft-4941/
```

- Each build runs through `scripts/lease`, which waits up to 30 minutes for its build grant. The readings run under `scripts/throttle.mjs timed --wait 30`. A grant that doesn't come fails the test as `INCONCLUSIVE: … this is not a pass`, with nothing run.
- A build that fails, or an app that exits during its idle window, fails as `BLOCKED: …`.
- The merge base's export stays in `<tmp>/deep-4382-redraft-4941-base-<sha12>/`, with its target folder inside it, so a second run reuses its build.

## Surfaces it uses

- **The release `deep-app` of the head**: `cargo build --release --locked -p deep-app --message-format=json` in this checkout, with this checkout's `CARGO_TARGET_DIR` (or `target/`). It runs as `deep-app --panel crates/deep-app/panels/codex` from the checkout's root, as `docs/spikes/337/measure.mjs` runs it.
- **The release `deep-app` of the merge base**: the merge base is `git merge-base HEAD origin/main` at run time (`17595a62f` when run at the base). Its tree comes from `git archive` into a folder of its own and is built the same way with its own `CARGO_TARGET_DIR`. It runs the same way from that folder's root. Git runs with every `GIT_*` variable stripped.
- **The idle reading**, from `docs/spikes/337/measure.mjs`: spawn the app, wait 5 s, then read `ps -o rss=` at the end of a 20 s idle window, and stop the app before the next run starts. Each subject first has one untimed launch. Five runs a subject. The base and the head alternate, base first, in one timed grant. Each window's idle cores come from `idleMark` and `idleSince`.
- **The verdict**: `judgeLimit` from `scripts/benchmark.mjs`, with the five head readings as runs, the highest of the five merge-base readings as the limit, and each run's idle cores as the lower of its base and head windows.
- **The planted program**: a C program, compiled with `cc` in the test, that mallocs the bytes it is given, fills them with random bytes so macOS can't compress them, and waits.

## Criterion, tests and planted twin

ID is the first 8 hex digits of the SHA-256 of the criterion's text, computed with `tests/acceptance/48/README.md`'s command.

| ID | Clause | Tests | Planted twin it must reject |
|---|---|---|---|
| `#4382.c70930bc` | idle RSS no higher than `deep-app`'s at the merge base on the same Mac (Mac15,12 and Mac17,10) | `idle-rss.test.mjs`: `on Mac15,12 (M3, 16 GB) the head's release deep-app idles at no more RSS than the merge base's release deep-app read on the same Mac in the same run`, and the same `on Mac17,10 (M5 Max, 64 GB)` | `planted: a program holding 64 MB more than the merge base's release deep-app reads over the limit and never passes`. Every planted reading must be over the limit by more than `judgeLimit`'s margin, and `judgeLimit` must not pass it |

Each reference Mac's test passes only when `judgeLimit` says `PASS`. `FAIL` fails it. A loaded window (under one core idle), a battery, Low Power Mode or a thermal state that isn't nominal is `INCONCLUSIVE` and fails the test as not a pass. On any other Mac the test is `BLOCKED`: it names the Mac it ran on and leaves the reading to that reference Mac.

## Assumptions a redraft may revisit

- **The merge base's reading is the highest of its five runs.** "No higher than" the base reads as no higher than the base reads in that run. The median would make an unchanged app fail about half the time.
- **The app runs with `--panel crates/deep-app/panels/codex`**, as #337's spike measured it. A window for a panel is a tool beside the one app, so it runs beside any deep-app the person has open. It runs with the caller's own environment and HOME, as the spike did, so both sides read the same record.
- **The twin runs on whatever Mac the suite runs on.** It proves the reader and the judge, not a budget, so it needs no reference Mac. It reuses the merge base's readings when a reference Mac's test took them in the same run.
