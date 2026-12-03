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
