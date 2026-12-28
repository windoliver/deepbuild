# Blind redraft for #3300: #896's measured tests gate on `crates/deep-show/reference-macs.json`

A blind redraft for #3300's fourth criterion (`tests/acceptance/896/` passes on a fit reference Mac), written from
#3300's, #854's and #896's issue bodies, the design (The reference Macs; Every task carries its own budgets; How we know
version 0 works; Dogfooding) and base commit `8d10937f7`. It runs in the place of `../redraft-3300/dirty.test.ts` and
`settled.test.ts`.

## Why

#896's measured tests gate on #854's `referenceMacProblem`, whose hard-coded list names two models, so a Mac that
`crates/deep-show/reference-macs.json` names (Mac17,10, Mac18,1) never runs them. See
`../../854/redraft-refmacs/README.md`.

## What changed

- `helpers.ts`: `export *` of `../redraft-3300/helpers.ts`, overriding only `referenceMacProblem` with
  `../../854/redraft-refmacs/helpers.ts`'s, which reads `crates/deep-show/reference-macs.json` and matches
  `sysctl -n hw.model`, its messages as the first draft's.
- `dirty.test.ts`, `settled.test.ts`: `../redraft-3300/`'s files, every test, name, ID, budget, assertion, message and
  made-up reading as written; only comments were dropped (a new file holds none), and `dirty.test.ts`'s unused
  `readFileSync` import, which failed `tsc --noEmit` (TS6133) as it does in `../redraft-3300/`.
- `lane.json`: alone and timed, as the files it replaces are.

## Wrong programs

`../twins.json` and `../twins/<name>/lines.json` (at the suite's top, where `scripts/proof-runs.mjs` `twinsOf` reads
them; the base had none for #896):

| Twin | Edit | Fails |
|---|---|---|
| `session-spins-per-item` | `crates/deep-show/src/efficiency.rs`: 1 µs of CPU per board item after each patch | `settled.test.ts`'s reference-Mac test (10 ms a patch); `dirty.test.ts`'s cpu_growth test (1 ms against 10 ms) |
| `session-ignores-reloads-revision` | `efficiency.rs`: the planted session off | `settled.test.ts`'s planted test |
| `frame-ignores-rebuilds-draw-list` | `crates/deep-show/src/hub/schedule_options.rs`: the planted marks2d.frame off | `dirty.test.ts`'s planted cpu_growth test |
| `view-ignores-repaints-every-mark` | `efficiency.rs`: the planted view off | `dirty.test.ts`'s planted upload test |

## Run it

```sh
npx vitest run --root tests/acceptance/896/redraft-refmacs --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/896/redraft-refmacs/tsconfig.json
```
