# Blind redraft of #3588's two scene tests: the run's own build grant, when a built binary takes none

Base `925c76313` holds `09956d8ac` (#3549): a run whose binaries are built and current takes no build grant. `prepare()` in `scripts/affected.mjs` first tries the build with cargo's compiler refusing (`foundBuilt`, line 653, called at line 666), and asks for the run's build grant only when that try fails (`noGrant`, lines 654 to 667). The grant, when one was taken, goes back at line 713; the `BINARIES` line reads `found built` where none was (line 696). `docs/parallel-proof.md`, section 5 ("Binaries for tests", line 111) and section 6 ("Builds on the pool", line 134) state the rule.

The two scene tests of `tests/acceptance/3588-redraft-3549/` build the fixture's binary before the run, as #3588's surface asks, and nothing changes after that build. So the run finds `tool3588` built, takes no build grant and gives none back. Their `runScene` waits for a `released` entry of class `build` in the fixture's throttle log before it starts the holders; none comes, the holders never start, the run sits to its limit, and both tests fail with "the run never gave back its own build grant, so no holder took the build slots after it". Seen on a right program on macOS on 2026-11-30 (the briefing session's report; this job ran nothing).

This folder redrafts the two tests from #3588's criteria 1 and 2 and the base. Both criteria stand as worded: "Once the run has given back its own build grant and before its timed phase, every build slot of the table is taken by other holders". The scene reaches that state by itself.

## How the scene reaches "the run has given back its own build grant"

Under the base's rule a run has a build grant of its own only when one of its binaries needs the compiler. So the fixture gives it that: `scene()` in `helpers.mjs` is the first draft's scene (the workspace built before the run by `cargo build --locked --offline`), and then sets the modification time of `crates/tool3588/src/main.rs` to 2 ms past the newest file the build left under the fixture's `target/`. Its content and the fixture's commit are unchanged. Cargo reads a source newer than its last build as changed, so the run's try with the compiler refusing fails, the run asks for its build grant, compiles the one crate under it, prints `BINARIES … built in <n> s, before the test grant`, and gives the grant back. From there the scene is the redraft's `runScene`, imported, not copied: the holders start at the run's `released` build entry, the go file is written once every holder holds, and the binary's folder is watched from the cleanup on.

Why this keeps what the issue names:

- **"A small Cargo workspace whose binary is built before the run (so the run's own build is quick)"**: the binary is built before the run, and the run's own build is one crate with no dependencies. The surface's own words expect the run to have a build of its own; under the base's rule it has one only when something is left to compile.
- **"Once the run has given back its own build grant and before its timed phase"**: read as written, from the fixture's throttle log. The test asserts it (`played.gaveBack`), so a fixture the run found built fails at that assertion and never passes for another reason.
- It doesn't depend on what the machine built beforehand: the fixture's `target/` and `CARGO_HOME` are the sandbox's, and the source is made newer than whatever that build left.
- Nothing after the scene's start changes: the holders, the cleanup, the 4 minutes, the lines, the record and the exit codes are read as in the first drafts.

What I chose not to do: start the holders at the `BINARIES` line or before the run. Either would drop the criterion's "once the run has given back its own build grant", and holders that hold the ceiling before the run would refuse the run's own build grant. That would be a criterion change, which is the owner's.

`touchSourceAfterItsBuild` reads no clock and waits for nothing: it takes the newest modification time under `target/` and writes a later one on the source, then asserts the source is newer. If a toolchain ever judges freshness by content, not by time, the run would find the binary built again and both tests would fail at `played.gaveBack`, loudly.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old scene no longer holds | Replaced by |
|---|---|---|---|
| `3588-redraft-3549/bound.test.mjs` › #3588.7a8aaa71 with every build slot held from before the timed phase, the rebuild before the timed job waits at most the time left and at the bound builds nothing: … | #3588.7a8aaa71 | The fixture's binary is built and current, so the run takes no build grant (#3549, `09956d8ac`) and never releases one; `runScene` waits for that release to start the holders, so the scene never starts | `bound.test.mjs` › same name. Only change: the fixture's source is made newer than its build, so the run has a build of its own under its own grant |
| `3588-redraft-3549/granted.test.mjs` › #3588.704a8c75 with every build slot held from before the timed phase, and the holders letting go 20 s after …: … | #3588.704a8c75 | The same | `granted.test.mjs` › same name. Only change: as above |

`tests/acceptance/3588/bound.test.mjs` and `granted.test.mjs`, which the #3549 redraft replaced for their holder count, have the same fault and stay replaced.

## Kept as they are

- The two test files are `3588-redraft-3549`'s byte for byte; they import this folder's `helpers.mjs`. Each holds one test, so each redraft file holds the whole file.
- `helpers.mjs` re-exports `tests/acceptance/3588-redraft-3549/helpers.mjs` (and through it `tests/acceptance/3588/helpers.mjs`) unchanged, `runScene` and the holder count from `buildLimit()` included. Only `scene` is wrapped.
- No file of `tests/acceptance/3588/` or `tests/acceptance/3588-redraft-3549/` is edited or deleted; a person approves the swap.
- Criteria 3 (the 3296 and 3567 suites unchanged) and 4 (by diff review) have no test here, as in the first drafts.
- `lane.json`: the folder runs alone (it builds with cargo), both files slow, since each runs `affected.mjs` for up to 4 minutes 20 s. The first drafts carry none; `AGENTS.md` asks a new redraft folder for one.

## Twin

`twins.json` names `skips-the-rebuild` for #3588.704a8c75, which passes on the base (regression protection). `twins/skips-the-rebuild/lines.json` is the first drafts' twin: it removes the line `        ready(root);` from `scripts/affected.mjs`, the check of the run's binaries before each timed job (line 925 at this base, where the line matches exactly once), so a binary a cleanup removed stays removed. Expected failure: "no build grant was granted to the run once the holders let go: nothing was built again of what the cleanup removed". The run's own first build grant doesn't hide it: the test reads only grants logged after the first holder's release.

The `find` line is this base's. I didn't see the change; if it rewrites that line the twin is stale, and its `find` line needs checking against the change before the twin run.

#3588.7a8aaa71 has no twin: its wrong program is the base, whose rebuild waits 30 minutes for a build grant (`buildBinaries`, `scripts/proof-binaries.mjs` line 286, reached from `ready`, `scripts/affected.mjs` line 859).

## What the tests can't see

Unchanged from the first drafts' list (`tests/acceptance/3588/README.md`): the third Scope line's `no build grant came within <min> min` reading, the 30-minute cap, the alone block's and the untimed jobs' rebuilds, and an in-place build. One thing more: a run that finds its binaries built, the #3549 path itself, isn't in this scene by design; #3549's own suite covers it.

## Runs

This job ran nothing: no test, build, npm or cargo command, on any program. `node --check` passed on the three `.mjs` files. That the touched source makes the run compile under a grant of its own is read from the base's code and from cargo's rule for a changed source, not seen.

The briefing session owes:

| Run | Program | Expected |
|---|---|---|
| `node --test tests/acceptance/3588-redraft-built/bound.test.mjs tests/acceptance/3588-redraft-built/granted.test.mjs` | base `925c76313` | #3588.7a8aaa71 fails: "affected.mjs was still running 260 s after its start, … its rebuild before the timed job was still waiting for a build grant behind the holders"; #3588.704a8c75 passes |
| `node --test tests/acceptance/3588-redraft-built/granted.test.mjs` | twin `skips-the-rebuild` on the base | #3588.704a8c75 fails: "no build grant was granted to the run once the holders let go: nothing was built again of what the cleanup removed" |
| both files | the change | both pass; the run's output holds `BINARIES … built in` (not `found built`), and the throttle log a `released` build entry of the run's before the holders' grants |
| both files, macOS and Linux | the change | as above on each; nothing here ran on either |

A failure at `played.gaveBack` on any of these means the fixture's source didn't read as changed, a fault of this redraft, not of the program.
