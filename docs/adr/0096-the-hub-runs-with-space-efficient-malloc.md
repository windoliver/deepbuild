# 0096: The hub runs with space-efficient malloc

Status: accepted (#2677). Criterion 1 holds a hub started on #16's 30-day record at an 82 MB footprint and a 96 MB peak, the median of five starts read 15 s after `deep hub start --root` returned (`tests/acceptance/2677/start-footprint.test.ts`). The decisions below are the ones written nowhere else.

## The switch

- **A hub on macOS starts with `MallocSpaceEfficient=1` in its environment.** `packages/hub/src/settle.ts`, `SPACE_EFFICIENT_MALLOC`: the login service's plist sets it under `EnvironmentVariables`, and a dev hub's spawn in `startHub` sets it. libmalloc reads it once, as the process starts, so the launch is the only place it can come from. A relaunch to add it would start the hub twice, which `packages/hub/test/service-launch.test.ts` refuses.
- **Why.** By default libmalloc keeps a magazine of small blocks for each core and keeps the pages of the blocks a thread frees. A hub on the 30-day record held 29 MB of small-zone pages for 12 MB of live allocations, freed by its threads' start. With the switch, a start on that record read 9 s after it was ready, with no health call, went from a 98.2 to a 74.1 MB footprint and from a 104.1 to an 80.0 MB peak (one start each, load about 8); criterion 1's five starts went from a 97.6 to an 88.6 MB median, before the two changes below.
- **The hub takes it out of its own environment once it runs.** `packages/hub/src/settle.ts`, `leaveSpaceEfficientMallocToTheHub`, right after the relaunch in `deep hub run`. Agents, builds and checks the hub starts get libmalloc's defaults, so a build's threads keep a magazine each.
- **The switch is libmalloc's own and undocumented.** `man malloc` doesn't list it; the system library holds the name. A libmalloc without it ignores the variable and the hub runs as before, and criterion 1's budget task, `benchmarks/tasks/0228-hub-start-footprint.json`, fails then, naming the footprint.
- **Elsewhere it's an unread variable.** The systemd unit doesn't set it; glibc and Windows have no such switch.
- **`benchmarks/hub.mjs` launches its hub with it**, as it launches it with the service's flags ([0027](0027-a-hubs-collector-is-given-at-launch.md)).

## The release's packs in the health reading

- **`hub.health` keeps each shipped pack's ID, version, ref, digest and required packs, never its manifest.** `packages/hub/src/packs.ts`, `releasePacks`. A manifest holds each local asset's bytes as hex: kept, the release's 30 packs held 13 MB in the core thread, and reading them grew its heap by 62 MB that a hub with idle collections off never gave back. The first `deep hub status` took a hub from 104 to 182 MB. `packages/hub/test/startup-memory.test.ts` holds the read to under 4 MB of a thread's heap and its process's peak to under 16 MB more.
- **A pack's digest is fed to its hash a piece at a time.** `packages/hub/src/packs.ts`, `feed`: the JCS text `canonicalize` makes, with each local asset's bytes hex-encoded 64 KB at a time. `canonicalize` held a plain copy of the manifest, its whole text and that text's bytes at once, each as large as the hex, and navlib's 2.6 MB of assets made about 20 MB of them. The health reading reads no hex at all; `readPack` still gives a manifest with it, for an install and a canvas's check. `packages/hub/test/pack-digest.test.ts` holds each shipped pack's digest to `sha256Hex(canonicalize(manifest))`, so an installed pack's digest never changes.
- **The read sheds after itself**, `shedStartup`, as a thread sheds its start: it is the first health call's, once a process.
- **A canvas's check reads the manifests again**, in `Packs.ship`, for the packs neither installed nor refused.

## The children's thread

- **The thread that starts the core's child processes loads only its own module and Node's.** `packages/hub/src/children-worker.ts` imported `children.ts` for its side effects, and with it `@deepbuild/supervisor` for one constant. The tables those side effects fill belong to the thread that runs them, and the table the core audits at exit is the core's own (`tests/acceptance/1906/exit`). The core starts the thread at the first CLI connection, `deep hub start`'s own health call, and keeps it: it held 9.6 MB of heap in a hub on the 30-day record. `packages/hub/test/startup-memory.test.ts` lists what it loads to run a child.

## The first reads

- **The core thread sheds once more, 10 s after it has started.** `packages/hub/src/core-worker.ts`, `FIRST_READS_MS`: the first requests after a start read the record, and with idle collections off their garbage stays until some later allocation happens to collect it. On the 30-day record the waits read, which the event loop asks for as it opens, alone took the core's used heap from 24.6 to 31.7 MB.
- **One collection at a set time, not one after a named read.** With a collection after the waits read, some starts still held about 9 MB more than others: five read 75.99, 76.05, 84.72, 85.56 and 85.01 MB, over the ceiling at the median. Which later request left it was not established. With the collection at 10 s, five starts read 74.36 to 75.04 MB, with peaks of 86.73 to 92.73 MB, at a one-minute load of 24.
- **It is one full collection, once a process.** It runs on the core thread, and its timer holds no process open.

## The start's peak

- **The hub runs without incremental marking.** `packages/hub/src/settle.ts`, `HUB_COLLECTION`: the login service, a dev hub's spawn, the installed `deep` and `benchmarks/hub.mjs` all give `--no-incremental-marking` beside `--memory-reducer-gc-count=0`, and `deep hub run` relaunches once to add whichever one is missing, as it did for the one flag before. `packages/hub/test/service-launch.test.ts` holds the login service's hub to both from its launch.
- **Why.** At a start on the 30-day record, the asks replay reads the record in pages, and the core thread allocates about 390 MB in its first 2.5 s: 128 MB in the asks' `apply` and about 125 MB in the record's `read`, sampled over six starts with V8's allocation sampler. Every start allocates the same, within 1 MB. In some starts an incremental mark is under way while the replay runs, and what the replay allocates then in old space is kept until that mark ends: the core's heap went from about 31 to 57–63 MB within 50 ms, with no scavenge between, and the next mark freed it. Criterion 1's peak read a 100.61 MB median at a load of 5 (peaks 93.67 to 103.97 MB).
- **Without incremental marking**, eight starts peaked at 85.55 to 93.29 MB, an 87.21 MB median, with footprints at 15 s of 73.86 to 75.09 MB. Eight starts with it, the same hour, peaked at 86.49 to 102.74 MB, a 94.26 MB median, four of them over 94 MB. Each start made 13 or 14 full collections; the longest pause was 8.25 ms without incremental marking and 5.67 ms with it.

## Archived copies

- **Only a running session's archived copy is parsed as it lands.** `packages/record/src/index.ts`, `append`: a `transcript.archived` whose `source.ended` is true goes to the record without entering `placing`, and the first read that needs it parses it then. A running session's copy is still parsed on arrival, so an ask placing its plan's targets finds it ready (#1098); an ended session raises no more asks.
- **Why.** `placing` keeps up to 32 MB of parsed transcripts, and it filled with copies no ask would read: every copy in the month's churn came from an ended session, 96 of them in the eighth 5,000-cycle run. That run's core heap snapshot gained 1,874 objects, 173 arrays and 91 promises between cycle 1,000 and 5,000. In a 400-cycle run with the archive pass every 12 minutes, the objects the snapshots' retainer paths put under `placing` grew by 336 and its promises by 16. `packages/record/test/learned.test.ts` puts 32 ended copies of 260 KB through the record: the heap grew 9.2 MB before this change.
