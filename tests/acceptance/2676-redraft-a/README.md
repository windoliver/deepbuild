# #2676 AC5, redraft a

Written blind at base `1c55869618`, from the issue, the design and the base's code only.

Run from the repo root, after `npm run build --workspaces`, on macOS:

```
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/2676-redraft-a/
```

| Criterion | Test | Pass rule |
|---|---|---|
| AC5 `#2676.21908497`: the sandbox-report stream retires under 1 M instructions a second at 2,000 system log messages a second, on whichever filter that Mac's reports need, and ends with its hub | `AC5 #2676.21908497 the sandbox-report stream stays under 1 M instructions a second ...` | `deep hub run` on a temp home with #16's 30-day record and the shipped guard entries (`crates/deep-hook/default-rules.json`), no session. The test waits for the hub's socket to appear and answer, lets the hub settle 15 s, then waits (by `process-exits.c`, on the kernel's exit events) for the hub to end every `/usr/bin/log stream` child but the one it keeps, whatever filter its canary chose. `load-writer.c` then writes exactly 2,000 messages a second to the system log for 24 s, once a counting stream has received its first message; `benchmarks/process-reader.mjs` reads the kept stream and its watcher from the writer's 2 s mark to its 22 s mark. Passes when that is under 1,000,000 instructions a second and the stream is gone within 5 s of the hub's SIGKILL |
| AC5's planted twin | `AC5 twin: a hub whose sandbox-report stream filters by sender alone fails ...` | The same hub started with `--import twins/sender-only-filter.mjs`, which loads the supervisor with its one filter by sender, so `log` tests every message the machine writes. Passes when the hub keeps that filter and the first test's budget check throws, naming the stream, its filter and its instructions a second |

The load is the writer's 2,000 messages a second on top of whatever the machine writes already, so the reading is at 2,000 or more. A second `log stream` filtered to the writer's process counts what the system log delivered; if the writer fell short of 48,000 messages or the log delivered fewer within 2 s of its end, the test fails `INCONCLUSIVE`, never passes. A missing instruction count is `INCONCLUSIVE` too. Off macOS both tests are skipped: the stream is macOS's.

Every wait is for an event (the socket file, a process's exit, a line from the writer or the counting stream) under a `// deadline:` bound, except the issue's 15 s settle, a span no event announces.

## At the base

See `BASE-FAILURE.txt`: both tests are BLOCKED on an unbuilt checkout, since neither the build nor the run got a grant within this job's 30 minutes. The base already runs the stream on the cheapest filter its canary shows, on the helper's leash, so the first test is expected to hold there unless that Mac's reports need the kernel's filter; the criterion was drafted from the base's own readings (0.30 to 0.47 M on the subsystem filter).
