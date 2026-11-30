# 0030: A sandboxed package's process

Status: accepted (#3827). The first section holds the decisions the comments on `sandboxed` and `interpreter` in `packages/extension-host/src/host.ts` held and that were written nowhere else; the code moved to `packages/extension-host/src/package-process.ts` and the comments are gone, as [0001](0001-code-carries-no-comments.md) asks. The second holds what #3827 decided.

## How it starts and stops

- **One socket per start, gone before the package's code runs.** `package-process.ts`, `connect`. The host listens on a socket in a folder of its own under the hub's home, the package's one connection takes it, and the folder is removed before `load` is asked.
- **Stoppable from the moment the supervisor starts it.** `connect`, `Kept.end`. An unload while it connects, at close or at a revoke ends its process.
- **What it printed before it connected is its own words.** `connect`, `early`. Only its exit is named in the refusal; none loads here as a release package.
- **Its connection gone, it is gone.** `connect`, the socket's `close`; `host.ts`, `gone`. A load still running is unloaded. A process the host itself ended is not.
- **On Linux a scan tracks it before the load answers.** `connect`, `supervisor.lives`. There the package's process is the launcher's child.
- **A start has ten seconds to connect and ten to register.** `LOAD_MS`, at its conformance run, at its load and at a start after a sleep.
- **A `main` may name one of five interpreters, each only as the program of that name on the hub's own PATH.** `INTERPRETERS`, `interpreter`. Its grant reads that interpreter's install: the folder above its program's own, or on macOS a framework's `Versions/<v>`. Only an install of its own counts, never one that holds your home or the package. A system program such as `/bin/sh` needs no grant, and any other adds none.
- **Apple's `/usr/bin/python3` gets the command line tools, named as its developer folder too.** `COMMAND_LINE_TOOLS`. The stub runs the Python in the developer folder it is told, and the selected one may be an Xcode outside the grant.

## When it sleeps and how it starts again (#3827)

- **Five idle minutes end it.** `IDLE_MS`, `PackageProcesses.rest`, called from the host's `tick`. Idle is counted on the host's clock from the end of its last call. A call is anything the host asks of it and anything it asks of the host; while one is under way it is not idle.
- **Asleep is loaded.** `rest`. The process ends as an unload ends it, through the supervisor's cleanup, and nothing else of the load changes: the host's lists still hold what it registered, and it still takes calls.
- **What holds something open never sleeps.** `package-process.ts`, `holdsOpen`. A stream source, a registered channel, an index, a lease this load holds and an environment it started. Every channel reads your answers through its `receive`, and the host can't tell which channels the hub turned on. An index that fills `index@1` keeps what it was given in its own process. A sandboxed package's lease names its run, and the lease table ends it once the run's processes are proven gone. An environment's processes are its run's, which a cleanup stops.
- **Its next call starts it.** `asked`, `wake`. The start takes a new run, as the kit's restart does, and runs the package's code with the params its load had. Calls that arrive while it starts wait for that one start.
- **Nothing is registered twice.** `calling`, `DECLARES`. A declaring call (`deep.register…`, `deep.on`, `deep.store`, `deep.provide`, `deep.use`, `deep.schedule`) the package made at an earlier start is answered as it was then and applied once. Calls are counted per start, so two equal calls in one start stay two.
- **A start that fails leaves it asleep.** `wake`. The call that needed it gets the failure, and the next call tries again. A start that overruns its time is an overrun like any other: where the host unloads a package that overran, it unloads this one.
- **Its memory doesn't outlive a sleep.** What a package must keep, it keeps in its store.
- **The row.** `benchmarks/package-processes.mjs`, the task `package-processes` in `benchmarks/budgets.json`. It loads this repo's 14 packages on an extension host in its own process, with the model hosts of bakes and speech stood in by a local server and encode's canvas qualification answered in place, since neither is part of what a package's process holds.
