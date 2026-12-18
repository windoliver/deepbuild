# Blind redraft for #246: the lint lane's conditions

Drafted blind from issue #246's body, the design sections it links, AGENTS.md and the base `cf99b7386d` (main, which
already holds `scripts/repo-rules.mjs`). The scope is the lint-lane condition of three criteria: what the lint lane
(`checks`' `lint` entry in `scripts/lanes.mjs`, run through `runLanes`) prints and how its summary reads.

Run with Node 24 under the lane's own rules (`lane.json`: alone, both files slow):

```sh
node --test 'tests/acceptance/246-redraft-lint-b/*.test.mjs'
```

## Criteria, tests and twins

| ID | Lane condition | Test | Twin (`twins/<name>/lines.json`) |
|---|---|---|---|
| `#246.2e9cb165` | the lint lane prints `PASS lint (… s)` on this checkout | `checkout.test.mjs`: the lint lane on this checkout as it stands prints exactly one lint summary, `PASS lint (<n> s)`, and exits 0 | `clean-workflows-folder-fails`: in `scripts/repo-rules.mjs` an empty `.github/workflows/` reports `FAIL workflows`, so the lane reads `FAIL lint: …` and the summary assertion fails |
| `#246.094f105c` | the summary reads `FAIL lint: workflows: .github/workflows/ci.yml` | `planted.test.mjs`, first test: a copy of this checkout with `.github/workflows/ci.yml` | `workflow-file-goes-unreported`: `scripts/repo-rules.mjs` drops its `FAIL workflows` line, so repo-rules passes, the lane reads `PASS lint` and the summary assertion fails |
| `#246.833bf30b` | the unreadable file alone gives `BLOCKED lint: secrets: notes/locked.md cannot be read (EACCES)`; with a FAIL beside it, `FAIL lint: …` | `planted.test.mjs`, second and third tests: a tracked `notes/locked.md` at mode 000 alone, then with `.github/workflows/ci.yml` beside it | `lane-reads-every-state-as-fail`: `scripts/lanes.mjs` takes a state only from a `FAIL` diagnostic, so the BLOCKED line reads `FAIL lint: BLOCKED secrets: …` and the second test's summary assertion fails |

## How the tests reach the lane

Each test runs the lane in a child process: `runLanes(checks.filter(({ name }) => name === 'lint'), { cwd })`,
imported from this checkout's `scripts/lanes.mjs`, and reads the one line of its stdout that starts with a state and
`lint`.

- `checkout.test.mjs` runs it with `cwd` at this checkout and the environment the test has, so every command the lane
  names runs for real, cargo clippy included, through the throttle's machine table as a preflight does.
- `planted.test.mjs` runs it in a copy of this checkout as it stands: a `git clone --shared` at this checkout's HEAD,
  with this checkout's uncommitted and untracked files laid over it, its `origin/main`, its `node_modules` linked and its
  target folder named by `CARGO_TARGET_DIR`. There `scripts/repo-rules.mjs` is the real one. Every other command the
  lane names is given a stand-in that exits 0, so each can run there and none can change the summary: each other
  `scripts/*.mjs` it names is replaced in the copy, and `cargo fmt` and `cargo clippy` are answered by a `cargo` put
  first on `PATH` that hands every other cargo call (repo-rules' `cargo metadata`, `cargo tree`) to the real cargo.
  `HOME` is a temporary folder (so the lane's records stay out of the user's), with `CARGO_HOME` and `RUSTUP_HOME`
  kept, and the throttle keeps a table of its own unless the test already holds a timed grant.

## What I ran, and what I didn't

- Not run here: any of the four tests. Each starts `runLanes`, which runs every command through `scripts/throttle.mjs`
  and `scripts/lease`, and the lane names cargo; this job may not run either on this Mac. The readings go through the
  coordinator.
- Run here, outside the lane: the copy, its stand-ins and each plant, with `node scripts/repo-rules.mjs` run in the copy.
  The planted copies printed `FAIL workflows: .github/workflows/ci.yml` and
  `BLOCKED secrets: notes/locked.md cannot be read (EACCES)` as expected. That copy was not clean here, because this
  worktree has no `node_modules`, no built `target/debug/deep-physics` and none of the `refs/player/*` objects, so
  licenses, physics-build and player-sets read BLOCKED in it as they do in this worktree itself.
- To be watched in the reading of the second test: with the mode-000 file tracked, repo-rules' size note read
  `NOTE size: not measured: git diff exited 128: error: open("notes/locked.md"): Permission denied`. The lane picks
  its summary from the first output line that looks like an error (`error:`) before it looks for a state word, so the
  summary may read `FAIL lint: NOTE size: …` in place of `BLOCKED lint: secrets: …`. That would be a fault of the
  change under test, not of this test.
- The second test assumes the run isn't as root, since root reads a mode-000 file.
