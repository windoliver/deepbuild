# 0091: an in-step service is one import

Status: accepted (#3979). The design states `physics.query_sync@1` under Logic: between-step services and the subset's one exception under Logic: sandbox (`docs/canvas-primitives.md`); the decisions below are the ones written nowhere else.

## Why an import, against "a program imports nothing"

- **#3979 asks for answers during `step(k)`, with a fixed 2,000 fuel a call.** A logic program reaches nothing outside its memory but through an import, so the answer is a host function. A logic library over a copy of the world in the item's memory would keep the subset whole, but its fuel is what its own instructions burn, a sweep's GJK through a tree of 2,000 shapes well past 2,000, and it would have to match the backend's bytes by porting its geometry. The import is the smallest change that meets the issue: one function, `<service>.query (request: i32, result: i32)`, admitted only for an in-step service the item declares and the build binds (`check_importing` in `crates/deep-canvas-sandbox/src/check.rs`). Any other import is still refused.
- **The service stays a first-party canvas module's, through `logic.service@1`, its entry marked `sync: true`.** A pack, an extension or an agent can't fill that registry, so no outside code runs during a step.

## How a call runs

- **The host charges the call's fuel to the rewrite's own counter before answering, and traps `fuel` when what is left can't pay it.** `hosted` in `crates/deep-sandbox-wasmtime/src/lib.rs`. The rewrite's counter is the one budget every engine reads, so the charge lands at the same call on every machine.
- **The call past the item's `max_per_step` sets the rewrite's trap code to `services` (5) and stops the step.** The trap names the calling function and offset as any trap does, and the logic module adds the service and the count from the item's counter (`over_in_step` in `crates/deep-logic/src/services.rs`). The item keeps its last good step.
- **The result's pages are marked in the page bitmap by the host**, so checkpoints, rollbacks and seeks hold them as they hold the program's own writes.
- **Each item's calls are counted, and timed, per step, on counters the logic module clears before the step** (`Synced::before`). The time is `query_ns` on the step's record; it is a reading, never part of a bake.

## The frozen state

- **Before any item's step at time t, the service freezes each world as its last step before t left it** (`Held::freeze` in `crates/deep-play/src/cast.rs`), the state `physics.cast@1` answers step k's requests from. Freezing again at the same t is free, so each item's step asks it without coordinating with the others.
- **Calls read the frozen worlds through a shared lock, so items stepping at once on threads read the same state and never step a world.** The planted twin `query_sync_reads_live` steps the world on for each item after the first to ask, standing for a service that reads live memory while the world moves; under items stepping at once, which item is first is a race.
- **An item whose step runs in blocks is refused an in-step service.** Its blocks run in worker instances made without imports; giving them the import is left for when a game needs both.
