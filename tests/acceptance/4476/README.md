# Acceptance tests for #4476: no digest bypass, no silent rewire off a preferred provider, no indirect cycle, no unrun contract test marked passed

Written first, blind, by a job that saw only issue #4476, the design and base commit `6616e1fa6`. No implementation
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #4476 as of December 2, 2026: its Evidence status banner, four findings, Scope, five acceptance criteria and
  Proof, plus its comment saying finding 1 is fixed on `main`. Epic #4474 was not read beyond the `formal/tla-ext/`
  path the job was given.
- The design: `docs/technical-design.md` Extensions, Declared edges ("A use that states a digest never matches a
  provider's row that keeps no digests", "the one the use prefers when several are installed", "a manifest that
  replaces a provider rewires its users", "removing the provider of a required use asks you once, naming its users")
  and Changes travel along edges ("the contract tests between each user and what it uses run again", "An install whose
  uses would make a cycle in the composition graph is refused, naming the cycle"). AGENTS.md.
- The owner's decisions on this job, which set the expected values where the issue and the design leave a choice
  (Readings, below).
- At the base, for surfaces and never for expected values: `packages/extension-host/src/compose.ts` and the parts of
  `host.ts` covering `install`, `wireCheck`, `contract`, `disable`, `removalHeld`, `providerOf` and `edges`;
  `packages/contracts/src/manifest.ts` (which interfaces a package may provide); `scripts/proof-change.mjs`
  (`criterionId`) and `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`, `atAssertion`). #103's suite
  (`README.md`, `helpers.ts`, `wiring.test.ts`, `versions.test.ts`, `replace.test.ts`) and #4467's and #4430's
  suites were read for format and for how they drive the host.

## Run them

```sh
npm ci
npm run build --workspaces
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4476
node node_modules/typescript/bin/tsc -p tests/acceptance/4476/tsconfig.json
```

Run from the checkout's root. The folder takes about 15 seconds, plus TLC's run. It needs no model and no network.
Every test but the model's opens #103's world (record, asks core, supervisor) and runs test plug-ins in its sandbox,
so `lane.json` runs the folder alone, as #103's is. Without `JAVA` the model test runs `java` from `PATH`. If no Java
runs, or `TLA2TOOLS` names no file, it fails with a message starting `BLOCKED:`. It never passes in that case.

## The surfaces

- **The host** is #103's world, imported read-only from `tests/acceptance/103/helpers.ts`: `openWorld`, `openHost`,
  `piece` (the generic test piece), `provides` and `uses` (manifest rows with schemas and d1 digests), `admit` /
  `admitted` (install, check, load), `edgesOf` (`ExtensionHost.edges`), `tested` (`composition.tested` rows),
  `asksNaming` and `answer` (the asks core), `loadedVersion`, `settledWithin` and `waitUntil`.
- **A row that keeps no digests** is a `provides` row written by hand with `interface`, `kind`, `minor` and `schema`,
  and no `digests`.
- **Removing a provider** is `ExtensionHost.disable`, as #103 reads it.
- **An installed but unloaded user** is `ExtensionHost.install` with no `check` or `load` after it.
- **`model.test.ts`** runs TLC on `formal/tla-ext/CompositionTypeAndPinSafety.tla` with the `.cfg` of the same name,
  as #4467's and #4430's model tests do.

## Criteria to tests

Each tag is `#4476.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it from the issue's body.

| Tag | Criterion | File | Test | Base |
|---|---|---|---|---|
| `#4476.e843b90f` | `CompositionTypeAndPinSafety.tla` 0 violations | `model.test.ts` | TLC checks formal/tla-ext/CompositionTypeAndPinSafety.tla with its .cfg and finds 0 violations of NoUnverifiedDigestBypass, NoSilentUntrustedFallback, NoIndirectCycle, UnloadedUserNeverMarkedPassed | fails: no `.tla` |
| `#4476.09960780` | a provider omitting `digests` with a breaking schema is refused | `digests.test.ts` | a brief whose use states a digest is refused at install beside a provider that keeps no digests and retypes cents, naming the edge, the provider and /properties/cents/type | passes (fixed on main); its twin fails it |
| `#4476.61297360` | no silent rewire off `use.from` (new version) | `pinned.test.ts` | a new version of the preferred provider whose row no longer matches the use is refused, naming the edge, the provider and /properties/cents/type, while another installed provider matches; 1.0.0 stays and the brief stays wired to it | fails: installs, rewires to `acme/quotes` |
| `#4476.61297360` | no silent rewire off `use.from` (removal) | `pinned.test.ts` | removing the preferred provider of a required use while another provider matches asks you once, naming the brief, and rewires nothing before your yes | fails: rewires with no ask |
| `#4476.61297360` | indirect cycle after rewiring refused | `cycle.test.ts` | a new version of acme/alpha that stops matching acme/x's use, which would rewire it to acme/y and close acme/x → acme/y → acme/x, is refused naming both pieces and nothing is installed or rewired | fails: installs, cycle closed |
| `#4476.090928df` | an unloaded dependent is never marked passed | `unloaded.test.ts` | stocks 2.0.0 halving every price, with the brief installed but never loaded, records no passed: true for the brief and is refused naming the edge; 1.0.0 stays | fails: `passed: true` recorded |
| `#4476.6dc1e37f` | planted wrong programs fail the regression tests | `digests.test.ts`, `pinned.test.ts`, `unloaded.test.ts` | the tests above that carry this tag | see Planted twins |

### Digests (`#4476.09960780`)

`acme/stocks` provides `ext.stocks.prices@1` at minor 0 with no `digests`, its schema typing `cents` as a string. The
brief uses it at minor 0 with the digest of `{ symbol: string, cents: integer }`. Asserted:

1. The brief is refused at install.
2. The reason names `acme/brief uses ext.stocks.prices@1`, `acme/stocks` and `/properties/cents/type`.
3. Nothing of the brief is wired.

### Preferred provider (`#4476.61297360`, first half)

`acme/stocks` and `acme/quotes` both provide `prices@1` at minor 0 with the same schema. The brief uses it with
`from: "acme/stocks"` and is wired to it.

New version: `acme/stocks` 2.0.0 retypes `cents` as a string. Asserted:

1. It isn't admitted.
2. The reason names `acme/brief uses ext.stocks.prices@1`, `acme/stocks` and `/properties/cents/type`.
3. 1.0.0 stays loaded, and the brief stays wired to `acme/stocks`.

Removal: `disable('acme/stocks')`. Asserted:

1. One ask names the brief.
2. The removal waits for your answer, with the brief still wired to `acme/stocks`.
3. After your yes, the removal ends and the brief is wired to `acme/quotes`.

### Indirect cycle (`#4476.61297360`, second half)

`acme/alpha` and `acme/y` both provide `ext.alpha.level@1`, the same schema. `acme/x` uses it and provides the action
`ext.x.lookup@1`, which `acme/y` uses. `acme/x` resolves to `acme/alpha`, the first by ID, so the graph is
`y → x → alpha`, with no cycle. `acme/alpha` 2.0.0 retypes `level`, so `acme/x` would rewire to `acme/y`, closing
`x → y → x`, which doesn't pass through `acme/alpha`. Asserted:

1. It isn't admitted, and the reason holds `cycle`, `acme/x` and `acme/y`.
2. 1.0.0 stays loaded, and the edges are as before.

This is reachable on the base, and the base installs it.

### Unloaded dependent (`#4476.090928df`)

`acme/stocks` 1.0.0 is admitted. The brief, whose own test totals the watchlist at 300.00 from `t.read`, is installed
and never loaded. `acme/stocks` 2.0.0 halves every price, so the brief's own test fails against it. Asserted:

1. No `composition.tested` row for the brief and 2.0.0 reads `passed: true`.
2. Exactly one such row is recorded, with `passed: false`.
3. 2.0.0 isn't admitted, and the reason names `acme/brief uses ext.stocks.prices@1`.
4. 1.0.0 stays loaded.

Both outcomes the owner accepts meet these: the brief's tests run staged and fail, or they don't run and the row says
`passed: false` and the install is refused.

### Model (`#4476.e843b90f`)

Asserted as #4467's model test does:

1. The `.tla` and `.cfg` exist.
2. The `.cfg` has an `INVARIANT(S)` section.
3. Each of the four invariants is defined in the `.tla` and named in the `.cfg`.
4. TLC prints no violation or error.
5. TLC prints `Model checking completed. No error has been found.` and exits 0.

## Readings where the issue and the design leave a choice

These follow the owner's decisions on this job.

- **Finding 1** is fixed on `main`. Its criterion is still proven, by a test that passes at the base, and its twin
  plants the bypass.
- **`use.from` stays a preference** (design: "the one the use prefers when several are installed"). A `replaces`
  still rewires its users to the replacement, as #103's AC9 tests. "Removing a pinned provider refuses silent
  rewiring" is read in two ways. A new version of the preferred provider that no longer matches is refused, as the
  install of a provider whose type breaks a use is. Disabling the preferred provider of a required use asks you once,
  as removing a required use's only provider does in #103's AC10. Neither test sets `fallback`, which the Scope names
  and the design doesn't.
- **"Naming the cycle"** is read as the reason holding `cycle` and each piece in it, as #103's AC8 reads it.
- **"Never records passed: true without running"** is enforced by making the unloaded user's own test fail against the
  new version, so a `passed: true` row is wrong whether or not its tests ran.

## Planted twins

`twins.json` names one twin with lines, `digests-bypass`. It puts `row.digests === undefined ||` back into
`mismatch()` in `compose.ts`, so a row that keeps no digests serves a use that states one. It is tagged under
`#4476.09960780` and `#4476.6dc1e37f`. This job laid it by hand over the base and ran `digests.test.ts`, which failed
at its assertion: the brief was wired to `acme/stocks`.

The criterion's other two wrong programs, silent fallback off `use.from` and `contract()` logging `passed: true` for
an unloaded user, are the base's own behaviour. `pinned.test.ts` and `unloaded.test.ts` fail at the base for that
reason (BASE-FAILURE.txt). Their exact lines in a fix are the implementer's, so no line twin is written for them. The
lane reads a test that fails at the base at its assertion as proven before the fix. The cycle's wrong program, a
check only through the installed id, is the base too, and `cycle.test.ts` fails on it.

## Not asserted

- "All `#103` and `#139` composition tests pass." Running those suites proves it.
- `use.fallback === 'any'` and a person approving a rewire through some other surface. The design names neither.
- A replacement through `replaces` that closes an indirect cycle. The new-version scene is the smaller one.

## What this job did besides writing

It ran `npm ci` and `npm run build --workspaces` in this checkout, laid the twin over `compose.ts` by hand, ran
`digests.test.ts` on it and restored the file with `git checkout`. `git status` shows only this folder.
