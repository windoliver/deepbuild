# @deepbuild/extension-host

## What it is for

The extension host (#348-#351): loads a package in the hub's process when it is inside DeepBuild's signed release, and in the platform sandbox otherwise, after conformance and project trust; checks every call against the package's grant; fills the hub's slots; serves sources and secrets (#364) and hosted terminals (#104); runs plug-ins' model jobs through the runner and their own tests (#366); and wires composition's typed edges, with the contract tests and reopened claims a new version brings (#103). The hub opens it.

## Where new code goes

- `src/host.ts`: loading, grants, slots and installs; each load owns its runtime environment starts and handles, drains starts during removal, and closes handles before dropping its handlers. Cleanup retains the old load's handler, never the replacement's. `src/replies.ts`: hook reply checks and joins; `src/trust.ts`: re-exports project trust, which lives in `@deepbuild/record`.
- `src/compose.ts`: composition's rules as data (#103): matching a use to a provider by type, the first schema path that differs, serving a reading at the use's minor, cycles and dependents. The host wires, stages, tests and reopens with them.
- `src/sources.ts`: `Sources` owns transport, secrets, quotas and recordings; `HostSources` owns loaded source/work/library calls, stream cursors, secret controls, read-now and while-shown state. Its inputs are the record, clock, files, live loads and bounded package calls, plus the transport and series store. Pack/library downloads (#1820) keep bounded ranges, partial-file resume, the 2.2× disk check and whole-file hash verification; binary recordings refer to verified file ranges. The pre-ask reachability call sends no HTTP request or asset bytes but consumes Source quota and is recorded.
- `src/schedules.ts`: `Schedules` owns cadence; `HostSchedules` owns run scopes, dispatch, judgment, recorded history and controls. It takes the record, live loads, source access and send rows, plus the cadence engine. `src/sends.ts`: `Sends` owns sends and their rules; `Notices` owns subscriptions, freshness and notice rate state, using the record, clock, files, installs/loads, scheduler, series and job-answer reader. Store/action writes still report changes into the run's original scope.
- `src/jobs.ts`: `Jobs` owns model-job inputs and answer records, with record, clock, runner and the host's narrow record-grant capability; `JobTools` owns qualification, pinned builds and bounded process/host execution, with installs, supervisor, home, clock, files and plant. Sandbox registration itself stays with Host's load lifetime. `src/adapter-routing.ts` owns adapter registrations and session routing under `{ usable, ask, plant }`, including exact-load removal. `src/action-schema.ts` holds pure schema rules.
- `src/package-process.ts`: `PackageProcesses` owns a sandboxed package's process (#3827): its start through the supervisor on a socket of its own, its end after five idle minutes unless the load holds something open, the start its next call makes, and the answers to the declaring calls it already made, so nothing is registered twice. It takes the supervisor, home, clock, the host's dispatch and what to do when a process is gone. Its decisions are in `docs/adr/0030`.
- `src/tally.ts`: the host's tally (#1788, as far as #3827 reads it): for each loaded package, one count for each slot in the contract's slot list, its handlers' event kinds, its schedules and the processes the record holds under its run. It takes the loads, the scheduler's declarations and the record. Its decisions are in `docs/adr/0031`.
- Internal `host-types.ts`, `source-types.ts`, `schedule-types.ts` and `send-types.ts` keep shared values below their owners, including type-only imports; `host-shared.ts` holds shared deadline, trusted-path and atomic-file primitives; `node-runtime.ts` keeps the Node roots shared by package and tool sandboxes. Public reexports stay unchanged. `src/terminals.ts`: hosted terminals; `src/plays.ts`: what a running check's `deep.canvas.play` may play and what a pass must have played, a catalog.dominance check's pairs among them (#832); `src/digest.ts`: a package folder's digest; `src/kit.ts`: the host's kit. `src/plant.ts`: the planted program a tool's environment carries (`DEEP_5329_PLANT`), the one place the package names it, which the release stage stubs.
- The extension API schema and the sandbox side live in `runtime/`; `src/index.ts` re-exports the schema.
- Regression tests go in `test/`; acceptance tests live in `tests/acceptance/348` to `351`, `363` to `366`, `104` and `103` and are never edited.

## What it may import

Hub-side core: `@deepbuild/adapters`, `asks`, `conformance`, `contracts`, `evidence`, `leases`, `record`, `runner` (its types: the hub hands it the runner) and `supervisor`, through their public entries. It never imports an extension package, the hub, the CLI or the app; packages reach it only at run time through the host.

## Deviations

- `runtime`: plain `.mjs` with only Node's built-in modules, shared by the hub and the sandbox runner, so a sandboxed package needs to read nothing but this folder and Node.
- `kit/decision-kinds`: a planted package that tries to append decisions itself, which the host must refuse; its manifest's zero digest is a placeholder `src/kit.ts` replaces on its copy.
