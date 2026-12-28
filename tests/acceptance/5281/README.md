# Acceptance tests for #5281: the Stop holds and Release gates lines read their own records

Drafted blind from:

- issue #5281 and its three criteria
- `docs/parallel-proof.md` 12a, the bullet "Lines no window judges (#5281, owner decision 2026-12-10)", and "Numbers and
  the table (#2674)" before it
- AGENTS.md
- the base commit `e5a61b491`, which has the design and no implementation; for shape `scripts/budget-table.mjs`
  (`collect|write|check`), `scripts/release-budgets.mjs`, `benchmarks/windows/numbers.md`, and `tests/acceptance/2674/`
  and `3935/`

Nothing from scripts/ is imported: every test runs the scripts as child processes.

## Run

```sh
node --test tests/acceptance/5281/design.test.mjs tests/acceptance/5281/table.test.mjs tests/acceptance/5281/release-record.test.mjs tests/acceptance/5281/committed.test.mjs
```

No `npm ci` is needed. `table.test.mjs` copies `scripts/`, `package.json` and `benchmarks/{windows,budgets.json,tasks}`
to a temp folder, plants `benchmarks/dogfood/stop-holds.json` and `benchmarks/releases/<candidate>.json` there, and runs
`node scripts/budget-table.mjs write|check`. `release-record.test.mjs` makes a throwaway git repo with two commits, the
first tagged `release/0.0.1`, whose `benchmarks/budgets.json` holds `release.margin` 0.1 and two tasks,
`deep-hook-overhead` and `hub-idle`, each printing one JSON line, and runs `scripts/release-budgets.mjs --rounds 1` on it
with `HOME` set to a temp folder, then reads `~/.deepbuild/lanes/release-budgets-<candidate>.json` there and runs
`budget-table.mjs collect` with that `HOME`.

| Criterion | Tests |
|---|---|
| `#5281.2e8ef678` 12a names the records | `design.test.mjs` |
| `#5281.f997bddc` write from the record, check fails what it doesn't give | `table.test.mjs`, `release-record.test.mjs` |
| `#5281.b4388c92` both lines read a state after the dogfood week and a release | `committed.test.mjs` |

`committed.test.mjs` reads the repo's committed `benchmarks/dogfood/stop-holds.json`, `benchmarks/releases/` and table. It
fails until the dogfood week (#43) has been recorded and a release has had a last release to compare with: that is what
criterion 3 waits on, so it is expected to fail on the implementing PR.

## Twins (`twins.json`)

Each is a `lines.json`. The budget-table twins add lines after `import { fileURLToPath } from 'node:url';`, which the base
file has and its fix likely keeps; they change what `JSON.parse` returns for an object holding `stops` or `lastRelease`,
so they plant whatever reader the fix uses as long as it parses with `JSON.parse`.

- `design-unnamed`: 12a's bullet no longer names `benchmarks/dogfood/stop-holds.json` for Stop holds.
- `records-unread`: budget-table reads neither record, as at the base.
- `numbers-ignored`: budget-table sees every stop-hold reading within its budget and hold and every release number equal
  to the last release's, so it can't fail a PASS its numbers don't give.
- `fields-filled`: budget-table fills a missing date, machine or method and reads an unknown state as PASS.
- `release-record-bare`: release-budgets writes its record with no `machine` or `method`.

`BASE-FAILURE.txt` is the run at the base; `TWINS-RUN.txt` each twin laid on the base in a scratch copy. At the base the
budget-table twins fail trivially, since the base itself reads no record; they are for the implementing PR's proof run.
