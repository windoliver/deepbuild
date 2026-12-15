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

# AppListAndEventFoldCost

A TLA+ model of the app's list under hub events and the pointer (#4431), against `crates/deep-app/src/{list,states,views}.rs`:

- `HubEvent`: a hub event moves one row, and may move it in the list's order. The table logs the row it moved (`Table::moved_since`), and `list::patch` reads again and builds again that row alone, with Needs you's heading when its count moves. `IncrementalRowPatch`: at most 2 items are built per event. `NoReverseEventScanPerRow`: no row reads the view's newest events. `DrawnIsRecord`: the list as patched is the record's.
- `Hover`: the pointer moves from one row to another, and each row is a view of its own (#1482). `HoverRepaintsOnlyChanged`: at most the 2 rows it left and entered draw again.

`planted/AppListAndEventFoldCostRebuild.tla` is the merge base's list: every event builds all 1,000 rows again, and each row may walk the 256 newest events. TLC must find `NoReverseEventScanPerRow` violated there, with a trace state holding `rowsRebuiltPerEvent = 1000` and `eventsScannedPerRow = 256`.

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -deadlock -workers 1 -config AppListAndEventFoldCost.cfg AppListAndEventFoldCost.tla
```

`TLC-RUN.txt` holds one run of each.

# DirtyAndLayoutCost

A TLA+ model of one frame's dirty stamping and retained auto layout on a large board (#4426): `crates/deep-canvas-marks/src/dirty.rs` (`Dirty::stamp`) and `crates/deep-canvas-marks/src/layout.rs` (`Kept::solve`). The board holds `N` = 10,000 items; the 15 it models form a tree 4 deep (item `i`'s parent is `i \div 2`). Each frame one item changes in one class: transform, geometry, shading, presence or text. The stamp marks the item and its ancestors; the frame then sets the style of each item a geometry, presence or text change was stamped on, and only those.

- `DirtyDiffIsODirty`: a frame visits at most 4 items to stamp a 1-item change, the item and its ancestors.
- `LayoutIsRetained`: a frame sets at most 8 Taffy nodes for a 1-item change.
- `ZeroFullMapClones`: a frame copies the items 0 times.
- `RetainedMatchesFresh`: once a frame ends, every node holds what was last written to its item, as a fresh build would.

`DirtyAndLayoutCost.cfg` is the design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `full-diff` | each frame diffs all `N` items, as the base's `Dirty::advance` did | `DirtyDiffIsODirty` |
| `fresh-tree` | each frame builds all `N` nodes again, as the base's `solve_items` did | `LayoutIsRetained` |
| `clone-items` | each frame keeps a copy of the items to diff the next against | `ZeroFullMapClones` |
| `skip-text` | layout skips a text change, as if only geometry and presence moved nodes | `RetainedMatchesFresh` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config DirtyAndLayoutCost.cfg DirtyAndLayoutCost.tla
```

`TLC-RUN.txt` holds one run of each config.

# RenderShadowAndFusionCost

A TLA+ model of three costs in the 3D renderer and the effects module (#4429), with `Init` picking one part, so their state spaces add:

- `clip`: `shadow::light_clip` (`crates/deep-scene3d-render/src/shadow.rs`) over `Solids` = 10,000 solids, each with 8 corners and up to 8 ground points. `ZeroShadowClipHeapAllocs`: the scan allocates 0 heap bytes.
- `shadow`: the key light's single map (`Renderer::shadow_job` in `crates/deep-scene3d-render/src/lib.rs`), keyed by the sun and its casters. Each of 4 frames moves the camera only, the sun or a caster. `StaticShadowCachedOnCameraOnly`: a camera-only frame after the first draws the map 0 times. `ShadowMapMatchesScene`: once a frame ends, the map holds the current sun and casters.
- `post`: pass fusion (`crates/deep-canvas-effects/src/fusion.rs`) over `grade`, `film_grain` (seeded noise), `vignette`, `bloom_composite` (add) and `depth_ink_outline` (reads depth at its own pixel). `FusedPostChain`: at most 2 passes. `EachMemberKeepsItsSeed`: the five members draw with five seeds. `DepthReadsDepth`: the depth read reads the depth target.

`RenderShadowAndFusionCost.cfg` is the design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `vec` | the scan collects 16 points of 24 bytes a solid in a list, as the base did | `ZeroShadowClipHeapAllocs` |
| `redraw` | the map is drawn every frame, as the base did | `StaticShadowCachedOnCameraOnly` |
| `stale` | the map is never drawn again after the first frame | `ShadowMapMatchesScene` |
| `base` | seeded noise and other targets keep a pass apart, as the base's `pixel_wise` did | `FusedPostChain` |
| `drop-seed` | every member draws with the first member's seed | `EachMemberKeepsItsSeed` |
| `misread-depth` | a fused member's depth read takes the member before's color | `DepthReadsDepth` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config RenderShadowAndFusionCost.cfg RenderShadowAndFusionCost.tla
```

`TLC-RUN.txt` holds one run of each config.

# GraphAndMotionEvalCost

A TLA+ model of three costs on a large data view (#4432), each frame being one of a motion frame, a graph edit, a zoom or a pan:

- Motion (`crates/deep-canvas-motion`, #2659): a frame of `N` = 10,000 animated items evaluates each item once, in one shared evaluation. `LinearMotionEval`: a frame runs at most `N` evaluations.
- Graph layout (`crates/deep-canvas-graph/src/incremental.rs`, `Incremental`): a graph of `Nodes` = 10,000 nodes in ranks `Width` = 250 wide (3 ranks modelled). An edit adds a node to one rank, and only that rank is placed again. `IncrementalGraphLayout`: an edit moves at most 500 nodes.
- Label placement (`crates/deep-canvas-graph/src/labels.rs`, `BucketCache`): each frame shows the placement of the view's √2 zoom bucket from a cache that holds one set of labels and of boxes they avoid, by bucket. On a miss it runs the chain from the base bucket, `|bucket| + 1` occupancy passes. A graph edit changes what labels avoid, so the view takes a new cache. `PanReusesZoomBucket`: a pan runs 0 passes. `PlacementMatchesCold`: what shows is the placement of the current labels and avoid boxes at the current bucket, the one a cold evaluation gives.

`GraphAndMotionEvalCost.cfg` is the design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `per-constraint` | each item evaluates every other item's motion, as the base before #2659 did | `LinearMotionEval` |
| `full-relayout` | an edit lays all 10,000 nodes out again | `IncrementalGraphLayout` |
| `rechain` | every frame runs the chain from the base bucket, as the base's `labels::place` did | `PanReusesZoomBucket` |
| `key-without-avoid` | the cache is kept across an edit, its buckets found by bucket alone, so the edit shows the placement from before it | `PlacementMatchesCold` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config GraphAndMotionEvalCost.cfg GraphAndMotionEvalCost.tla
```

`TLC-RUN.txt` holds one run of each config.
