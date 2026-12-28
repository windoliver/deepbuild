# #348's budget test, on the repo's own reference Macs (blind redraft)

A blind redraft of `tests/acceptance/348/budgets.test.ts`, criterion `#348.b0d5cd73`: loading an extension takes under
100 ms, and the host adds under 0.5 ms per event for each subscribed extension.

**Why.** The old file judged with `tests/acceptance/348/helpers.ts`, which keeps its own list of two reference Macs and its
own copy of the timing rule. The design names four reference Macs, so the old file read `BLOCKED` on two of them. This one
keeps neither: `scripts/benchmark.mjs` gives the list (`references`, inside `judgeLimit`), the machine (`fingerprint`),
each run's idle cores (`idleMark`, `idleSince`) and the verdict (`judgeLimit`).

Drafted from the issue, `docs/technical-design.md` (How we know version 0 works), the old file and the repo at
`2845276cd0`.

## Run

```sh
npm run build --workspaces
node scripts/throttle.mjs test --wait 20 -- node node_modules/vitest/vitest.mjs run tests/acceptance/348-redraft-macs/
```

It runs alone and timed (`lane.json`).

## Tests

| Test | What it checks |
|---|---|
| the perf lane's task | `extension-host` runs `node benchmarks/extension-host.mjs`, its reason names #348, and the budgets are valid against the merge base's |
| the bench | it exits 0 and prints `loadMs` and `eventMs`, each for the hub and the sandbox |
| the limits | one warm-up, then five bench runs; each of the four readings is judged by `judgeLimit` at 100 ms or 0.5 ms |
| planted twin, slow | on each reference Mac the repo lists, 99 ms and 0.49 ms pass, and one 110 ms load or one 0.55 ms event fails, naming the reading |
| planted twin, refused | the same passing readings read `INCONCLUSIVE` on an unlisted machine, on a hot reference Mac and with one loaded run |

The twins plant readings and machines, never a bench run, and go through `holdToLimits`, the function the real readings go
through.

## Verdicts

The limits test passes only when `judgeLimit` reads `PASS` for all four readings. Otherwise it throws, its first words the
worst verdict (`FAIL`, `BLOCKED` or `INCONCLUSIVE`) with the rule's own reason, so the lanes read that state. It never skips.
