# CompositionTypeAndPinSafety

A TLA+ model of the install's type check and contract test (`packages/extension-host/src/compose.ts`, `wireCheck`, `contract` and `removalHeld` in `packages/extension-host/src/host.ts`), for #4476. Each behavior runs four parts side by side:

- `row`: a provider's row, which keeps digests or not, and a use that states a digest or not. `NoUnverifiedDigestBypass`: a use that states a digest is wired only to a row that keeps digests and holds that digest.
- `pref` and `other`: a use's preferred provider and another provider that also matches it. A new version of the preferred provider that stops matching, or disabling it, would rewire the use to `other`. A `replaces` rewires it with no ask, as #103's AC9 says. `NoSilentUntrustedFallback`: no use moves off its preferred provider to another with no refusal and no ask.
- `edges`: `y` uses `x`, and `x` uses `alpha`. When a new `alpha` stops matching, `x` reads `y` instead. `NoIndirectCycle`: no cycle is left anywhere in the graph, including one that doesn't pass through the piece being installed.
- `rows`: the `composition.tested` rows a provider's new version writes for two users, each loaded or not, whose tests pass or not. `UnloadedUserNeverMarkedPassed`: a row says passed only when that user's tests ran and passed.

`CompositionTypeAndPinSafety.cfg` is the fixed host. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `digests-bypass` | a row that keeps no digests matches a use that states one (`row.digests === undefined \|\|` in `mismatch`) | `NoUnverifiedDigestBypass` |
| `silent-fallback` | a use rewires off its preferred provider on an update or a disable with no refusal and no ask (the base's `resolve` used alone) | `NoSilentUntrustedFallback` |
| `cycle-through-installed` | the cycle check looks only through the piece being installed (the base's `cycleThrough(graph, id)`) | `NoIndirectCycle` |
| `unloaded-passed` | a user that isn't loaded gets `passed: true` with its tests never run (the base's `contract`) | `UnloadedUserNeverMarkedPassed` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config CompositionTypeAndPinSafety.cfg CompositionTypeAndPinSafety.tla
```

`TLC-RUN.txt` holds one run of each config.

# ModularCleanUnloadAndIsolation

A TLA+ model of the host's unload, removal hold, wiring and safe mode (`unload`, `releaseLeases`, `removalHeld`, `leaveProject`, `providerOf` and `loadNow` in `packages/extension-host/src/host.ts`, `HostFiles` in `host-shared.ts`, `Packs` in `packages/hub/src/packs.ts`), for #4479. Five packages load, are disabled and load again in any order: two providers of one interface, `user` with a required use of it, `watcher` with an optional one, and `projectPackage`, which a project brings in on `enterProject` and which leaves on the last `leaveProject`. A start in safe mode begins with each of `installed.json`, a package's `deepbuild.json` and a `packs/*.json` readable or cut off.

- `NoDanglingRequiredDependent`: a loaded package's required use always has a loaded provider, unless your yes to the removal ask left it with none. Disabling the last provider of a required use asks first and detaches nothing until you answer; an optional use may go missing.
- `ZeroLeakedResourcesOnUnload`: an unloaded package keeps no schedule, route, view or while-shown cadence, isn't live, and holds no lease of that load. A sandboxed lease whose run left a process stays held pending proof only while that process is there, until the supervisor proves it gone. `projectPackage` is loaded only while someone is inside its project.
- `OrderIndependentComposition`: the wired edges are always the ones the loaded set alone gives, whatever order the packages loaded in.
- `SafeModeRecoveryGuaranteed`: in safe mode the core never stops whatever the disk holds, no extension is loaded or holds anything, and no unreadable file is saved over.
- `SafeAsksAnswered` (a liveness property, under weak fairness of the safe start and of raising and answering an ask): a safe-mode start always reaches an answered ask.

`ModularCleanUnloadAndIsolation.cfg` is the fixed host. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `keeps-route` | `unload` skips `turnOff`: the route's server stays open | `ZeroLeakedResourcesOnUnload` |
| `keeps-timer` | `unload` skips `scheduler.drop`: the schedule stays | `ZeroLeakedResourcesOnUnload` |
| `keeps-leases` | `unload` skips `releaseLeases`: the load's lease stays held | `ZeroLeakedResourcesOnUnload` |
| `unheld-removal` | `disable` skips `removalHeld`: the last provider of a required use goes with no ask | `NoDanglingRequiredDependent` |
| `order-dependent` | a load wires only its own uses and keeps the others' cached edges (no `routes.clear()`) | `OrderIndependentComposition` |
| `safe-reads-corrupt` | safe mode parses a cut-off file and the core stops (the base's `HostFiles.read` and `Packs`) | `SafeModeRecoveryGuaranteed` |
| `saves-over-unreadable` | safe mode saves over a file it couldn't read (no `unreadable` refusal in `HostFiles.save`) | `SafeModeRecoveryGuaranteed` |
| `asks-unanswered` | the core never answers an ask | `SafeAsksAnswered` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 1 -config ModularCleanUnloadAndIsolation.cfg ModularCleanUnloadAndIsolation.tla
```

`TLC-RUN.txt` holds one run of each config.

# PackRegistryAndHotReload

A TLA+ model of the pack store and the app's hosted panels (`Packs` in `packages/hub/src/packs.ts`; `mount_with` in `crates/deep-app/src/hosted.rs`, with `earlier` in `installed.rs` and `view.crashed` in `packages/hub/src/extension-stage.ts`), for #4478. Each behavior runs one of three parts:

- `cache`: `shipped(canvas)` runs while the canvas core starts. A check that fails because the core isn't up gives `not_checked` rows. `NoPermanentPackStuckCache`: once the core is up, the store never answers from a cached result that holds `not_checked`.
- `disk`: two writers save the same store file through a temp file and a rename, the power may be cut once, someone may edit the saved file, and the store reads it again. `PackDiskIntegrityVerified`: the store holds only a version whose digest matches, and the file is never left cut off.
- `panel`: a hosted panel's host crashes or hangs, and is started again. `CrashCircuitBreakerProtectsCore`: the core stays live, the third crash within the window leaves the panel off or on the version before, and the version before runs only if there is one.

`PackRegistryAndHotReload.cfg` is the fixed store and app. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `caches-not-checked` | the base's `this.release ??= this.ship(canvas)`: a failed check is kept | `NoPermanentPackStuckCache` |
| `reload-unverified` | the base's constructor: a stored file is held with no digest check | `PackDiskIntegrityVerified` |
| `shared-tmp` | the base's `${file}.tmp`: every writer uses one temp name | `PackDiskIntegrityVerified` |
| `unsynced` | the base's `writeFileSync` then `renameSync`, with no fsync | `PackDiskIntegrityVerified` |
| `no-breaker` | a host loop that starts a crashed host again with no count of its crashes | `CrashCircuitBreakerProtectsCore` |
| `waits-on-ui` | a host's reply is waited for on the app's main thread | `CrashCircuitBreakerProtectsCore` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 1 -config PackRegistryAndHotReload.cfg PackRegistryAndHotReload.tla
```

`TLC-RUN.txt` holds one run of each config.

# SelfExtendAtomicLifecycle

A TLA+ model of the extension host's installs, upgrades and replacements (`packages/extension-host/src/host.ts`, `install` and `loadNow`; `Versions` in `packages/extension-host/src/lifecycle.ts`), for #4475. Each behavior moves one of three parts:

- `install`: two installs at once, A using B and B using A. Each checks its edges against what is installed, then commits. `GlobalGraphAcyclicUnderConcurrency`: what is installed never holds the cycle.
- `upgrade`: v1 is loaded and v2 installs over it. v2 starts, and it may crash on load; the hub may be killed at any step and start again on the same home, where v2 starts afresh. `AtomicRollbackPreservesPrevious`: once v2 has failed, v1 is the entry, its folder is there, and it serves.
- `replace`: one package replaces two. Each save of `installed.json` is a step, and the hub may be killed after any of them. `NoPartialMultiReplace`: `installed.json` always holds both old packages or the new one alone.

`SelfExtendAtomicLifecycle.cfg` is the host's design: installs take turns, the previous version is kept with a mark that the new one hasn't started yet, the mark is on disk, and a replacement is one save. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `unlocked` | the base's `install()`: no turn between the edge check and the commit | `GlobalGraphAcyclicUnderConcurrency` |
| `drops-previous` | the previous version's folder removed when the new one installs | `AtomicRollbackPreservesPrevious` |
| `forgets-on-restart` | the base's `Versions`: the new version's first start is known only in memory, so a hub started again never takes the previous one back | `AtomicRollbackPreservesPrevious` |
| `save-per-package` | the base's `replaces` loop: one save for the new entry, then one for each package it removes | `NoPartialMultiReplace` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config SelfExtendAtomicLifecycle.cfg SelfExtendAtomicLifecycle.tla
```

`TLC-RUN.txt` holds one run of each config. #4422 runs `formal/` in the release preflight.

# SelfExtensionPrivilegeBoundary

A TLA+ model of what an install may take over and of what a panel may read (`refuseUnapproved` in `packages/extension-host/src/approval.ts`, `admit` and `installNow` in `packages/extension-host/src/host.ts`, `raise` and `activate` in `packages/hub/src/extension-stage.ts`, `install` in `packages/hub/src/trusted-actions.ts`; the panel guest in `crates/deep-panel-runtime`), for #4477. Each behavior moves one of two parts:

- `install`: an agent can swap the package's bytes between any two steps. The hub reads their digest, then shows what they ask for (the digest, what they replace and their publisher key), then you say yes or no, and an install may come at any point. `NoUnapprovedSlotHijack`: no check, job or package slot is taken by bytes whose card, with your yes, didn't name that slot. `NoSilentTofuBind`: a publisher key is trusted only if you said yes to a card that named it. `TrustedRingImmutable`: the ring stays the core's.
- `panel`: a panel starts in the app's process and reads what its guest imports let it. `PanelSandboxIsolatedFromHome`: it never holds your `HOME`, `~/.deepbuild` or `~/.ssh`.

An install the hub's own code starts for a package no agent wrote, outside any project, is not modeled: `deep install` is the one that reaches your machine, and it always shows the card.

`SelfExtensionPrivilegeBoundary.cfg` is the fixed host. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `agent-replaces` | `installNow` takes over what `replaces` names with no approval (the base's) | `NoUnapprovedSlotHijack` |
| `digest-alone` | the approval is held to the digest alone, so a card drawn from swapped bytes counts for the real ones | `NoSilentTofuBind` |
| `silent-first-key` | the first signed install's key is trusted with no approval (the base's) | `NoSilentTofuBind` |
| `ring-replaced` | `admit` doesn't refuse a piece of the trusted ring | `TrustedRingImmutable` |
| `forwards-home` | the app hands the panel your `HOME` at its start | `PanelSandboxIsolatedFromHome` |
| `guest-reads-files` | the panel's guest imports file reads | `PanelSandboxIsolatedFromHome` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 1 -config SelfExtensionPrivilegeBoundary.cfg SelfExtensionPrivilegeBoundary.tla
```

`TLC-RUN.txt` holds one run of each config.
