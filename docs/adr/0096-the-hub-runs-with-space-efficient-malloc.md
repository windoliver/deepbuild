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

## The waits read

- **The core thread sheds after it answers the waits read.** `packages/hub/src/core-worker.ts`, `waits`: the event loop asks once, as it opens, for how long each command took and the turns and calls still running, and `waitsFromRecord` reads them from the record. On the 30-day record that read took the core's used heap from 24.6 to 31.7 MB in 36 ms, after the core had shed its start, and with idle collections off the garbage stayed until some later allocation happened to collect it. Five starts at a one-minute load of 7 to 12 read 86.36 MB at the median, where the base reads 98.6 MB; a collection 14 s after start took the core's used heap from 32.8 to 24.7 MB and the footprint read 75.8 to 76.7 MB.
- **It is one full collection, once a process.** The event loop asks for the waits only as it opens.
