# Acceptance tests for #4478

Written blind at `51a747be4`, from issue #4478 (its Evidence status banner, three findings, Scope, four acceptance
criteria, Proof, and the owner's comment that the cache and the unverified reload are still as read and that no circuit
breaker exists), the design (`node scripts/design-section.mjs --issue 4478`: Panels and devices (trusted ring); the
issue's Packs anchor resolves to no heading, so the Packs rows were read from the "Where agent-built panels run" Decided
row and the DeepBuild app row), AGENTS.md and GLOSSARY.md. Base code was read for surfaces only:
`packages/hub/src/packs.ts`, `packages/hub/src/canvas.ts` (`Canvas`, `checkPacks`), `crates/deep-app/src/hosted.rs`,
`installed.rs`, `panel_check.rs` and `crates/deep-panel-host`. Suites 4476, 4479, 1720, 358 and 4430 were read for
conventions only. Every expected value comes from the issue.

## Criteria and tests

| Criterion | Test |
| --- | --- |
| `#4478.92fb8c7d` hardened `PackRegistryAndHotReload.tla`, 0 violations | `model.test.ts` |
| `#4478.ea435ec9` transient `checkPacks()` failure recovers on the next `shipped(canvas)`; tampered cached JSON refused on reload | `packs.test.ts`: the transient test and the tamper test |
| `#4478.6b80686f` 3rd crash quarantines, rolls back to `v1`, app answers < 16 ms | `panel.test.ts`: the rollback test and the no-`v1` test |
| `#4478.a208bbe6` planted cache, unverified reload or breakerless host fails the regression test | every test in `packs.test.ts` and `panel.test.ts`, plus the twins below |

## How to run

```sh
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
JAVA=/path/to/java TLA2TOOLS=/path/to/tla2tools.jar NO_COLOR=1 \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4478 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4478/tsconfig.json
```

`packs.test.ts` builds the canvas core once (`cargo build --locked --bin deep-show`, with `CARGO_TARGET_DIR` dropped,
since the hub looks under the checkout's `target/`). `panel.test.ts` builds
`cargo build --locked -p deep-app --features panel-check --bin deep-app -p deep-panel-host --bin deep-panel-host` into
`$CARGO_TARGET_DIR` or the checkout's `target/`, and runs `target/debug/deep-app`. Temp folders are `/tmp/dh4478-*`.
Only processes this suite started are killed: the `deep-app` it spawned, and that app's own panel host, by the PID the
app reports. Nothing leaves the machine and no model is called.

## Surfaces and readings

- **The model.** `formal/tla-ext/PackRegistryAndHotReload.tla` and `.cfg`, beside the other tla-ext models. The spec
  must define `Init`, `Next` and the three invariants, and the `.cfg` must list each. `tlc2.TLC` with one worker must
  report `Model checking completed. No error has been found.` with more than one distinct state. A missing `JAVA` or
  `TLA2TOOLS` is `BLOCKED:`, never a pass.
- **Transient failure.** The real `Packs` from `packages/hub/src/packs.ts` and the real canvas core through
  `Canvas` from `packages/hub/src/canvas.ts`. The injected failure is a `Canvas` whose first `call` rejects, so the
  first `checkPacks()` throws. The first `shipped(canvas)` must leave packs `not_checked`. The second must reach the
  canvas core again, give `installed` for every folder of `packs/` with a `pack.json`, read as `deepbuild/<name>`, and
  leave every one of them in `packs.all()`. "Installs all shipped packs" is read literally: every shipped pack's row is
  `installed`.
- **Tampered reload.** Two non-shipped packs, `acme/alpha@1.0.0` and `acme/beta@1.0.0`, are read with `readPack` and
  stored with `Packs.admit`. The cached JSON for alpha is found under `<root>/packs/*.json` by its `ref`, not by its file
  name. Its `manifest.title` is changed and its `digest` is left as it was. A new `Packs(root)` is the reload. "Refused"
  means `get(alpha.ref)` is `undefined` and `all()` doesn't offer alpha. Beta, untouched, must still load with its
  digest. Before the tamper, an untouched reload must keep alpha. The `.tmp` race and `fsync` from the Scope aren't in
  any criterion, so they aren't tested.
- **Self-built panel crashes.** The issue names no surface. This suite takes the app's real side of an agent-built
  panel, `deep-app panel-check ... --serve` (feature `panel-check`). It runs the panel in a real `deep-panel-host`,
  draws it in a headless window with the real question card (`--card`, `--question`), and answers JSON lines on stdin.
  The suite needs these new names from the implementation:
  - `--previous <dir>` names the panel's previous verified snapshot, its `v1`. Without it, there is no `v1`.
  - The serve command `{"cmd": "panel_state"}` answers
    `{"state": "live" | "quarantined", "crashes": <n>, "hostPid": <pid or null>, "version": <the running panel's version or null>}`.
    A panel's version is the `version` in its `gpui-shell.json`.
  - A crash is the test's `SIGKILL` of the reported `hostPid`. After crashes 1 and 2, the app starts a fresh host on
    its own: `live`, the same version, a different live PID, and `shown` still draws v2. After crash 3, the panel is
    `quarantined` with `crashes: 3`:
    - With `--previous`: `version` is `1.0.0`, and `shown` draws v1's text and not v2's.
    - Without it: `hostPid` is `null`, and it is still `null` 1.5 s later, so no host is started again. `shown` draws a
      placeholder whose text matches `/crash/i`, and not v2's text.
- **Responsive (< 16 ms).** This is read as the app's own `ping` round trip, measured by the test from write to
  reply. Every ping during the three crashes must answer in under 16 ms. The panel-check window has its frame and the
  question card but no session list, so the "list selection" part of the criterion isn't exercised by this surface. The
  rest is the window drawing a frame (`shown`) after each crash. The timing is best effort under load: each test logs
  its reading with the load average and core count.
- **"All #1720 and #1820 tests pass".** This suite doesn't wrap them, since that would duplicate them. They're proven
  by running `tests/acceptance/1720`, `tests/acceptance/1820` and the hub's `packages/hub/test/pack-*.test.ts` on the
  change.

## Planted twins

`twins.json` maps each criterion to the twins it must fail on:

| Twin | Patch | Must fail |
| --- | --- | --- |
| `packs-caches-not-checked` | `lines.json`: `shipped()` keeps its first answer forever in a wrapper, whatever the body does | `ea435ec9`, `a208bbe6` (the transient test: the second call answers `not_checked`) |
| `packs-reload-unverified` | `lines.json`: `get(ref)` falls back to the cached JSON on disk, unverified | `ea435ec9`, `a208bbe6` (the tamper test: alpha is still found) |
| `panel-no-breaker` | `lines.json`: in `crates/deep-app/src/panel_check.rs`, the breaker's strike test never trips, so every crash restarts the same panel | `6b80686f`, `a208bbe6` (both panel tests: after the 3rd crash the panel is `live` again on v2) |

The two packs twins find lines that are at the base and are likely to survive the fix: `shipped`'s signature and
`get`. If the change rewrites either one, the twin is stale and needs a blind redraft against the changed file.
`panel-no-breaker` was first a whole copy of the base `panel_check.rs`, because the breaker's lines couldn't be known
blind. It is now a `lines.json` against the change's own breaker; see Redraft below.

### Twins run

A twin's wrong program is what the base already does, so a twin can't be judged against the base. A scratch fix was
made in this worktree's `packages/hub/src/packs.ts` and then reverted, never committed. It had two changes: the
constructor skips a cached pack whose `hash(canonicalize(manifest))` isn't its `digest`, and `ship()`'s catch clears
`this.release`. On that fix both `packs.test.ts` tests passed, and the transient test saw the real canvas core install
every shipped pack (651 s with the cargo wait). Each packs twin, laid over that fix with its `lines.json`, then failed
its own test for its reason:

- `packs-caches-not-checked`: "the second shipped(canvas) call reaches the canvas core again: expected 1 to be greater
  than or equal to 2"
- `packs-reload-unverified`: "acme/alpha@1.0.0, whose manifest no longer hashes to its digest, is refused on reload:
  expected { id: 'acme/alpha', … } to be undefined"

`panel-no-breaker` was not run when the suite was written. It was the base file then, and the base run below already
fails both panel tests.

### Redraft

`panel-no-breaker` was redrafted blind into the line form (`tests/acceptance/1832/README.md`, "The line form"), the
same wrong program laid over the change as main holds it at `2c6e26588`. Read for it: AGENTS.md, the design's
Dogfooding and "Wrong programs" sections, issue #4478's body, this suite, the other two twins' `lines.json`, and the
change's breaker as the change `cf198e1cd` left it and main still holds it: `crates/deep-app/src/panel_check.rs` and
the strike count `struck` in `crates/deep-app/src/hosted.rs`.

The change's breaker is `Breaker::crash` in `panel_check.rs`: on each crash it asks `crate::hosted::struck` whether this
is the 3rd crash in the window, and only then quarantines the panel and rolls back to `--previous` or lays out the
placeholder and starts no host. The twin replaces that one condition line with `if false {`, so the strike test never
trips and every crash starts a fresh host on the same panel. That is the host with no breaker: after the 3rd crash
`panel_state` answers `live` with `crashes: 3` and v2's version, so the rollback test fails at "the 3rd crash
quarantines v2 and rolls back to v1" and the no-`v1` test at "the 3rd crash quarantines the panel with nothing to roll
back to". Nothing else changes, so the file still builds: `struck` keeps its other caller in `hosted.rs`, and every
name the skipped branch uses is still used.

The whole-file copy was removed, so the twin's folder holds only `lines.json`. The redraft job built and ran
nothing; the build and the lanes are left to the session that asked for it.

## Base run

See `BASE-FAILURE.txt`, with home folders written as `~`. All 5 tests fail, each for the expected reason:

- `model.test.ts` fails: the model file doesn't exist.
- The packs transient test fails: the second `shipped(canvas)` never reaches the canvas core, because the first
  `not_checked` answer is cached.
- The packs tamper test fails: the changed alpha is still held after the reload.
- Both panel tests fail: `panel_state` answers `no command panel_state`. Before that, the rollback test saw the real
  panel host draw v2's text, so the fixture panel and the text read from it work.

No timing reading was taken at the base, because no crash is counted there.
