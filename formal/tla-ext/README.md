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
