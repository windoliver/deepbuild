# Blind redraft for #3300: #854's measured tests gate on `crates/deep-show/reference-macs.json`

A blind redraft for #3300's fourth criterion (`tests/acceptance/854/` passes on a fit reference Mac), written from
#3300's, #854's and #896's issue bodies, the design (The reference Macs; Every task carries its own budgets; How we know
version 0 works; Dogfooding) and base commit `8d10937f7`. It runs in the place of four measured files.

## Why

Every measured test here skips as INCONCLUSIVE unless `referenceMacProblem()` says the machine is a reference Mac. The
first draft's gate (`../helpers.ts`) holds a hard-coded list of two models with their chip and memory, so a Mac that
`crates/deep-show/reference-macs.json` names (Mac17,10, Mac18,1) never runs a measured test, and the criterion can't
be met on it. The design names that file as the reference Macs' one list.

## What changed

- `helpers.ts`: `export *` of `../redraft-3370/helpers.ts` (which carries `../redraft-3300/helpers.ts` and
  `../helpers.ts`), overriding only `referenceMacProblem`: it reads `crates/deep-show/reference-macs.json` as the
  checkout holds it and matches `sysctl -n hw.model`, as `tests/acceptance/2033/helpers.ts` does. Its other behavior is
  the first draft's: `platform <name>` off macOS, `cannot read the machine: ...`, and `not a reference Mac: <model> /
  <chip> / <n> GiB`.
- `patch.test.ts`, `replica.test.ts`, `scene-read.test.ts`: `../redraft-3300/`'s files, every test, name, ID, budget,
  assertion, message and made-up reading as written; only comments were dropped (a new file holds none).
- `idle.test.ts`: `../redraft-3370/idle.test.ts`, the same way (it had no comments).
- `lane.json`: alone and timed, as the files it replaces are.

## Wrong programs

`../twins.json` and `../twins/<name>/lines.json` (at the suite's top, where `scripts/proof-runs.mjs` `twinsOf` reads
them; the base had none for #854):

| Twin | Edit | Fails |
|---|---|---|
| `session-spins-per-item` | `crates/deep-show/src/efficiency.rs`: 1 µs of CPU per board item after each patch | `patch.test.ts`'s #896.b89e4aff test (10 ms a patch at 10,000 items) |
| `scheduler-ignores-runs-every-node` | `crates/deep-show/src/hub/schedule_options.rs`: the planted scheduler off | `patch.test.ts`'s planted test |
| `query-sleeps-60-ms` | `efficiency.rs`: `deep_query` sleeps 60 ms in its timed span | `scene-read.test.ts`'s reference-Mac test |
| `replica-sleeps-400-ms` | `crates/deep-gpu-layer/src/view3d.rs`: 400 ms before the first settled frame is timed | `replica.test.ts`'s reference-Mac test |
| `clock-arms-each-vsync` | `crates/deep-show/src/watch.rs`: a frame armed each vsync once settled, unplanted | `idle.test.ts`'s reference-Mac and release tests |
| `times-a-debug-build` | `benchmarks/canvas.mjs`: builds and runs a debug build | every measured test (`commonRuns` wants `release`) |

The judge-only tests take no build, so no product twin fails them except where the judge reads a report a twin made.

## Run it

```sh
npx vitest run --root tests/acceptance/854/redraft-refmacs --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/854/redraft-refmacs/tsconfig.json
```
