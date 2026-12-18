# Blind redraft of #246's lint-lane conditions (draft a)

Drafted blind from issue #246's text, AGENTS.md and the base `cf99b7386d` only. The scope is what the lint lane
(`checks` lane `lint` in `scripts/lanes.mjs`, run through `runLanes`) prints for three criteria. The implementing agent
doesn't edit these files (AGENTS.md, Proof).

## Criteria, tests and twins

| Criterion | Lane condition | Test in `lint-lane.test.mjs` | Twin (`twins.json`) |
|---|---|---|---|
| `#246.2e9cb165` | the lint lane prints `PASS lint (… s)` on the clean checkout | `#246.2e9cb165 the lint lane on a mirror of the clean checkout runs repo-rules and prints PASS lint with its seconds` | `size-note-fails-the-run`: `scripts/repo-rules.mjs` counts a `NOTE` line toward exit 1, so the size note fails the run and the lane reads no `PASS lint` |
| `#246.094f105c` | the summary reads `FAIL lint: workflows: .github/workflows/ci.yml` | `#246.094f105c a file at .github/workflows/ci.yml makes the lint lane summary read FAIL lint: workflows: .github/workflows/ci.yml` | `workflows-finds-nothing`: the workflows check lists no entry, so the lane passes |
| `#246.833bf30b` | the unreadable file alone reads `BLOCKED lint: secrets: notes/locked.md cannot be read (EACCES)`; with a FAIL beside it, `FAIL lint: …` | `#246.833bf30b a tracked file of mode 000 as the only problem makes the lint summary read BLOCKED lint: secrets: notes/locked.md cannot be read (EACCES)` and `#246.833bf30b the unreadable tracked file beside a FAIL makes the lint summary read FAIL lint` | `lane-drops-the-stated-state`: `runLanes` takes no state from the diagnostic, so the summary reads `FAIL lint: BLOCKED …` (fails the first test); `blocked-outranks-fail`: `runLanes` reads a BLOCKED line before the first error, so FAIL beside BLOCKED reads `BLOCKED lint: …` (fails the second) |

## How the tests run

`before` mirrors this checkout into a temporary folder: a `git clone --shared` of it, every ref fetched from it
(`origin/main`, `refs/player/*`), its index, its tracked and new unignored files as the working tree holds them (a
planted twin included), its `node_modules`, and its origin URL. It then runs `npm run build` there through
`scripts/lease`, as the preflight builds before its lanes, with `CARGO_TARGET_DIR` in the temporary folder. Each test
imports the mirror's own `scripts/lanes.mjs` and runs `runLanes` on its `lint` lane, after planting
`.github/workflows/ci.yml` (untracked) or `notes/locked.md` (added to the index, then mode 000), and undoes the plant
after. HOME is the caller's, so cargo, gh and the throttle work as in the preflight; the lane writes its records under
`~/.deepbuild/lanes`.

```sh
npm ci
git fetch origin '+refs/player/*:refs/player/*'
node --test tests/acceptance/246-redraft-lint-a/lint-lane.test.mjs
```

The mirror's lint lane reads only what this checkout holds: without `refs/player/*` at the commits
`crates/deep-player/web/dist/sets.json` names, repo-rules prints `BLOCKED player-sets` and the lane can't pass.

## What I ran, and what I didn't

On the Mac at the base I ran no lane, no cargo build and no throttle, as the brief says. I ran:

- the mirror steps without `npm run build`, then `node scripts/repo-rules.mjs` in the mirror for each plant. Beside
  `BLOCKED physics-build` (no `target/debug/deep-physics`, which the build makes) and `BLOCKED player-sets` /
  `player-shaders` (this worktree's `refs/player/*` lack the commits `sets.json` names), it printed
  `FAIL workflows: .github/workflows/ci.yml` for the workflow, and `BLOCKED secrets: notes/locked.md cannot be read
  (EACCES)` for the locked file. After each undo, `git status --porcelain` held only this folder.
- each twin's `lines.json` applied to a copy (each `find` matches once) and `node --check` on the result.

For the locked file, repo-rules also printed `NOTE size: not measured: git diff exited 128: error: open("notes/locked.md"):
Permission denied`: `chmod` changes the file's ctime, so git reads it again and can't. `runLanes` picks the first line
matching its error pattern, which that NOTE line does, so by reading the code I expect the base to print
`FAIL lint: NOTE size: …` where `#246.833bf30b` wants `BLOCKED lint: secrets: …`. That is a reading of the code, not a run.
