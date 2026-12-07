# SchedulerFairnessAndHOL

A TLA+ model of the hub's three schedulers, with each behavior moving one of them (#4430):

- `gate`: the slow-lane queue (`packages/hub/src/slow-queue.ts`). Places of one tier rank 0 or 1, as `on_base: fails` does, and a place a later-queued place has started past starts next. `BoundedWorktreeWait`: a later-queued place starts past b at most 2 times.
- `mem`: the heavy queue's memory admission (`packages/hub/src/heavy.ts`). `big` needs 12 units, `small1` and `small2` 1 each, and the reading outside DeepBuild is 10 or 14. `NoMemoryQueueHOL`: a small waiter that fits is never held by a big one that doesn't. `HeadRunsOnceItFits`: nothing starts past `big` once it fits.
- `canvas`: the hub canvas's admission (`packages/hub/src/canvas.ts`). Session A sends 8 revisions of one doc, session B 1. `NoCanvasWriterFloodHOL`: B waits for at most 1 of A's calls. `OneWaitingPerWriter`: a session's newer revision supersedes its waiting one.

`SchedulerFairnessAndHOL.cfg` is the hub's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `no-aging` | ranks without aging | `BoundedWorktreeWait` |
| `no-backfill` | the first in line holds every later waiter | `NoMemoryQueueHOL` |
| `no-reserve` | later waiters pass the first in line even once it fits | `HeadRunsOnceItFits` |
| `arrival-turns` | lanes take turns in arrival order | `NoCanvasWriterFloodHOL` |
| `no-coalesce` | every revision waits for its turn | `OneWaitingPerWriter` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config SchedulerFairnessAndHOL.cfg SchedulerFairnessAndHOL.tla
```

`TLC-RUN.txt` holds one run of each config. #4433 runs this folder in the release preflight.

# ExtensionSecretsAndSends

A TLA+ model of three paths in the extension host (#4467):

- Notices (`packages/extension-host/src/sends.ts`, `Notices.sendOnce`). Three callers each send a notice with one of three keys. `NoticeAtMostOnce`: each key's `notice.sent` lands once. `NoticeCapHolds`: the plug-in's sent notices stay within its cap (2 in the model, one minute's window), across one hub restart.
- Sends (`Sends.sendNow`). An ask is answered yes while the grant may be revoked. `NoSendAfterGrantRevoked`: a send whose grant was revoked during its ask wait makes no HTTP request.
- Source fetches (`httpClient` in `packages/extension-host/src/sources.ts`). A name resolves to any non-empty set of public, loopback and private addresses. `NoPrivateIpSSRF`: no connection reaches a loopback or private address.

`ExtensionSecretsAndSends.cfg` is the host's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `no-lock` | the duplicate check and the append run unserialized | `NoticeAtMostOnce` |
| `memory-cap` | the cap counts in memory, reset by a restart | `NoticeCapHolds` |
| `no-recheck` | the grant is read once, before the ask | `NoSendAfterGrantRevoked` |
| `no-filter` | resolved addresses go unchecked | `NoPrivateIpSSRF` |
| `no-pin` | the socket resolves again after the check (DNS rebinding) | `NoPrivateIpSSRF` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config ExtensionSecretsAndSends.cfg ExtensionSecretsAndSends.tla
```

`TLC-RUN.txt` holds one run of each config.

# RollbackAndDeterministicSim

A TLA+ model of three parts of the logic module's state (#4471), with each behavior moving one of them:

- `mem`: the checkpoint ring (`crates/deep-logic/src/world.rs`, `merge` and `Live::thin`). Memory starts at 1 page and may grow to 2; the first checkpoint holds it whole, later ones the pages written since, and thinning merges the second into the first. `SafeCheckpointMergeOnGrow`: no merge reads past the whole memory, and the merged checkpoint restores the memory the later one saw.
- `occ`: the occurrence lists after a rollback (`Record::occurrences_after`). The bake holds rows at some of steps 1 to 4, the rollback goes back to `back` and runs again only up to `rerunTo`. `NoPhantomRollbackOccurrences`: a row at or after `back` is one the run again made.
- `hash`: the globals the step and full-state hashes take (`encode_globals`), an i32 and a v128. `CompleteStateHashing`: two states whose globals differ encode differently.

`RollbackAndDeterministicSim.cfg` is the logic module's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `no-resize` | `merge` writes a page past the whole memory without growing it | `SafeCheckpointMergeOnGrow` |
| `no-truncate` | the replaced steps the run again didn't reach keep their rows | `NoPhantomRollbackOccurrences` |
| `no-v128` | a v128 global is left out of the encoding | `CompleteStateHashing` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config RollbackAndDeterministicSim.cfg RollbackAndDeterministicSim.tla
```

`TLC-RUN.txt` holds one run of each config.

# CpuJobPoolAndPressure

A TLA+ model of the hub's compile job pool and its memory-pressure reads (`packages/hub/src/heavy.ts`, #4578). The pool holds 17 tokens, an 18-core host's. Builds A and B each take one token for their first job, are lent tokens into a pipe of their own, and the hub takes back what they leave unread. Their jobs read tokens from it and give them back to it. A build may finish, or be killed holding tokens. A `jobs: n` runner takes its worker count of free tokens, and the hub reads memory pressure three times.

- `ZeroPermanentTokenLeak`: a build that ended holds no token, in its pipe or its jobs, even while the other runs.
- `NoGreedyAllTokenStarvation`: a runner that starts while a build runs takes at most half the pool, 8.
- `ZeroSyncEventLoopSysctl`: no pressure read blocks the hub's loop.
- `TokensConserved`: free, runner's and builds' tokens always add up to the pool.

`CpuJobPoolAndPressure.cfg` is the hub's design. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `refill-when-idle` | a killed build's tokens come back only once no leased command runs | `ZeroPermanentTokenLeak` |
| `take-all` | the runner takes every free token | `NoGreedyAllTokenStarvation` |
| `sync-sysctl` | each read waits on `execFileSync('/usr/sbin/sysctl')` | `ZeroSyncEventLoopSysctl` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config CpuJobPoolAndPressure.cfg CpuJobPoolAndPressure.tla
```

# HostMemoryAndSoakBounds

A TLA+ model of two memory bounds (#4579), with each behavior moving one of them:

- The evidence store's text sink (`text()` in `packages/evidence/src/index.ts`). An input of 5 symbols reaches the sink one at a time, and two adjacent `1`s are one secret that the scrub masks. The sink scrubs in windows of 2 with a lookahead of 1. Each cut moves back so that no mask crosses it, as `scrubPrefix` does, and what follows the cut is carried into the next window. `BoundedScrubWindow`: the sink never holds more than a window plus its lookahead. `WindowedScrubEqualsWhole`: once the input has been read and closed, the output equals the scrub of the whole input.
- The soak's hub maps. Up to 5 sessions start, at most 2 are open at once, and each is kept in a map until it ends. `BoundedSoakMaps`: the map never holds more sessions than can be open at once.

`HostMemoryAndSoakBounds.cfg` is the design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `whole-buffer` | the sink holds the whole input and scrubs it at close, as main's did | `BoundedScrubWindow` |
| `no-carry` | each window is scrubbed alone and cut at its end, with nothing carried | `WindowedScrubEqualsWhole` |
| `unbounded-map` | an ended session stays in the map | `BoundedSoakMaps` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config HostMemoryAndSoakBounds.cfg HostMemoryAndSoakBounds.tla
```

`TLC-RUN.txt` holds one run of each config.

# GpuPipelineAndPacing

A TLA+ model of three waits on the GPU's pacing (#4576), with each behavior moving one of them:

- The see-through fragment count (`crates/deep-scene3d-render/src/oit.rs`, `Oit::check`). Up to 6 frames are submitted, the GPU finishes them in order, and after each the CPU checks the count. A frame copies its count into one of 3 readback buffers, the first one not being mapped; the check maps it and reads every mapped one the GPU has finished, without waiting. `NoSyncGpuDrainInLiveFrame`: no check waits for the GPU to finish. `NoCopyIntoMappingRead`: no frame copies into a buffer still being mapped.
- The wait for a free slot (`crates/deep-gpu/src/view.rs`, `View::wait_free`). The render side takes one of 3 slots per render; the UI side frees them. With none free, the render side sleeps on a condition variable that each freeing move signals. `ZeroBusySpinSlotWait`: the render side never wakes while no slot is free. `NoSleepPastFreeSlot`: it never sleeps on while a slot is free.
- A still 3D view (#3516). Refreshes tick from 0 to 5 and the document holds until 4. `ZeroStillViewGpuBurn`: no refresh draws before the document's `valid_until`.

`GpuPipelineAndPacing.cfg` is the design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `sync-drain` | the check waits for every submitted frame, as main's did | `NoSyncGpuDrainInLiveFrame` |
| `one-read` | one readback buffer, copied into each frame | `NoCopyIntoMappingRead` |
| `sleep-poll` | the render side sleeps a tick and checks again, as main's did | `ZeroBusySpinSlotWait` |
| `no-notify` | a freeing move signals no one | `NoSleepPastFreeSlot` |
| `still-repaint` | the view draws at each refresh | `ZeroStillViewGpuBurn` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config GpuPipelineAndPacing.cfg GpuPipelineAndPacing.tla
```

`TLC-RUN.txt` holds one run of each config.
