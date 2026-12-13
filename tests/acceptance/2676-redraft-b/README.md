# Acceptance tests for #2676's AC5, redraft b: the sandbox-report stream's cost and its end

Written blind from issue #2676, the design and base commit `1c55869618` by a job that saw no implementation, branch,
pull request or later commit. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

The criterion, word for word: "The sandbox-report stream retires under 1 M instructions a second at 2,000 system log
messages a second, on whichever filter that Mac's reports need (drafted from Nov 10's 0.30 to 0.47 M), and ends with
its hub."

| Criterion | Test (`stream.test.mjs`) | Passes when |
|---|---|---|
| AC5 `#2676.21908497`, the cost | `retires under 1,000,000 instructions a second at 2,000 system log messages a second, on the filter the hub keeps` | Summed over every `/usr/bin/log stream` child the hub keeps after 15 s to settle (and up to 30 s more for one to be left), and each child it has, the instructions `benchmarks/process-reader.mjs` reads over 60 s, divided by the span, are under 1,000,000, while `/usr/bin/logger` writes 2,000 messages a second that the system log is seen to take |
| AC5 `#2676.21908497`, the end | `ends with its hub: no sandbox-report stream outlives the hub's end` | Within 5 s of the hub's SIGKILL, no stream the hub kept is alive |

The hub is `node packages/cli/dist/main.js hub run` with HOME a fresh `<tmp>/home` and no session, the scope's
"installed-style hub ... and no session"; the 30-day record is left out, as the stream reads the system log and not the
record. The filter is whichever the hub keeps on the Mac that runs the test; each reading names it. The 2,000 messages
are written on top of what the machine already logs, so the rate is at least 2,000 a second.

A reading that can't be taken is not a pass: with no instruction count from the kernel, or with the system log taking
fewer than 95% of the written messages, the cost test throws `INCONCLUSIVE`, with the load. With no built CLI the hub
can't start and the tests throw `BLOCKED: an unbuilt checkout`. Both tests skip off macOS.

## Planted wrong programs (`twins.json`)

| Twin | Its wrong line in `packages/supervisor/src/supervisor.ts` | Fails |
|---|---|---|
| `sender-alone-kept` | `FILTERS` puts the sender alone first, so the hub keeps the stream that reads every message the machine writes | the cost test, naming the instructions a second and the kept filter |
| `stream-off-leash` | the stream runs as `/usr/bin/log` itself, off the helper's leash | the end test, naming the stream that outlived its hub |

## At the base

See `BASE-FAILURE.txt`.

## Running

```
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/2676-redraft-b/stream.test.mjs
```
