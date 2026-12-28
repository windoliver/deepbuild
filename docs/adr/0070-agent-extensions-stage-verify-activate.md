# 0070: an agent's extension is staged, verified, approved once and activated with a health window

Decisions in `packages/hub/src/extension-stage.ts`, from #4479. `tests/acceptance/4479/extend.test.ts` proves the flow end to end.

- **Four cli-role methods, each one step.** `extension.stage` copies the package under `<root>/extensions/staged/` and refuses it unless the copy's digest is the one given. `extension.verify` runs its conformance and kits. `extension.activate` installs and loads it. `extension.rollback` loads the version before. An agent builds and calls them; it never writes config files or restarts the hub.
- **Verify runs in a throwaway extension host.** It gets a home of its own on the hub's record and supervisor, so the running version keeps running until you say yes. Installing into the hub's own host would unload it at the verify.
- **One card, raised at the first passing verify.** It is an authority ask on the trusted path from the source `extension.activate`, naming the id, version, digest, access words and what it replaces. Verifying again doesn't raise another, and activate raises none: it reads your answer.
- **A health window after activate.** The new version must stay loaded for 5 s. If its load is refused, or it stops in that window, the hub calls `host.rollback(id)` and appends `extension.rolled_back@1`. `loadNow` already takes a version back when its start fails; a crash after start needs this watch.
- **`checks.kinds` lists registered kinds apart.** A check kind a loaded extension registers goes under `registered`, not `kinds`. `kinds` only lists kinds with a route into a gate run, and naming a route these kinds don't have would be false.
- **Not taken here.** An unapproved stage is kept in memory, so a hub restart drops it and the agent stages again. The health window doesn't probe the extension's answers, only whether it stays loaded.
