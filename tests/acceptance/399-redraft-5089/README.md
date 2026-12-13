# #399's kit test, redrafted blind for #5089

Redrafted blind at base `dcd9bcace` (origin/main), for the owner's call on #5089: "Blind redraft of #399".

## What was read

- `AGENTS.md`;
- issues #399 and #5089, with their comments;
- `node scripts/design-section.mjs --issue 399` prints `BLOCKED` at the base (#399 is closed and not among the open
  issues it reads), so the design was read only as #399 quotes it: its scope bullet for `data@1`, `graph@1` and
  `vector@1`, its fields, and its criteria;
- the first draft `../399/` (`kit.test.ts`, `helpers.ts`, `README.md`, `BASE-FAILURE.txt`);
- at the base: `crates/deep-show/src/kit/mod.rs` (`PARTS`, `INTERFACE_PARTS`, `REGISTRY_PART`, `REFERENCES_PART`,
  `interface_parts()`, the part loop in `kit`, `registries_part`), `kit/fixtures.rs` (`references`),
  `kit/ledger.rs` (the release seal), `crates/deep-show/src/interfaces.rs`, `crates/deep-canvas/src/registry/mod.rs`
  (`Interface`, `SealedInterface::to_json`), `crates/deep-show/Cargo.toml` (the three test features);
- `docs/parallel-proof.md`, "A suite's own lane file";
- `../2359-redraft-4948/README.md` for shape.

Nothing about any change for #5089 was read.

## The criterion

#399.7d35b13d (scope), word for word:

> The data, graph and vector modules' interfaces `data@1`, `graph@1` and `vector@1` (#185): each manifest names its
> implementation, and each conformance kit is every part of the canvas kit (#138) on that module's fixtures, with no
> behavior part, so each seals only bit, canonical implementations; a planted graph implementation declared bit whose
> layered layout breaks a tie by registration order instead of by ID, a planted data implementation whose m4
> decimation drops each column's last row, and a planted vector implementation that maps `currentColor` to ink
> instead of through `colors` each fail the kit, naming the fixture and the first field, and a release build refuses
> each; vector registers through the registry (#305) from the start, and data and graph extend the modules the canvas
> modules task (#137) laid out

## What is disputed, and how parts outside an interface's own kit are judged

The first draft required every part the kit runs on a module to be one its interface's kit lists. At the base the kit
runs, on every module, each of `PARTS` (the thirteen parts of #138's canvas kit), the interface parts (`bit`,
`behavior`), and then the parts it runs by what a module declares: `registries` (#200) on a module that declares a
registry, `references` (#1801) on a module whose own fixtures hold its kinds' items, plus `sandbox`, `laws` and the
`control@1` parts on the modules those name. A part with nothing to test on a module doesn't run there. An interface's
kit list is `interface_parts()`: the thirteen parts and `bit` (and, for sandbox@1 and physics@1, their own parts). It
never names `registries` or `references`, because those belong to no interface: they are the canvas kit's checks of
what a module declares, run on every module that declares it. #5089's reproduction shows graph running both.

The criterion asks that each interface's kit be every part of the canvas kit on that module's fixtures, with no
behavior part, and that each pass. It does not ask that the kit run nothing else on the module; the first draft's
"only listed parts" check was its reading of "no behavior part", written before #200 and #1801 added parts to the
canvas kit. The redraft keeps that intent and judges as follows:

- **Listed parts.** Each interface's kit lists every one of the thirteen parts of the canvas kit, as before.
- **No behavior part.** The interface's `behavior` is `none` and its kit doesn't list `behavior` (the release seal
  reads either as a behavior part, `kit/ledger.rs`).
- **Parts outside the list.** A part the kit runs on the module that its interface's kit doesn't list must be
  `registries` or `references`, and the plan's interfaces must list neither of those anywhere, so neither is an
  interface's part. Any other unlisted part (`behavior`, another interface's `sandbox`, anything new) still fails.
- **Each passes.** Every part run on the module, listed or not, ran every case it declares (at least one) and passes,
  and the module's kit verdict is PASS. The release seal admits a module by its whole ledger verdict, which counts
  every part the kit ran on it, so a part outside the interface's list gates the seal like a listed one; asserting it
  passes is asserting no less than the criterion.

Nothing the criterion states is dropped: the implementation's name and version, reference, bit and canonical, the
module named for each interface, the kit at the interface's digest, the fixtures part running each of the module's
own fixtures, and all three plants failing by fixture and field and being refused by a release build.

## Old test → new test → criterion

| Old (`../399/kit.test.ts`) | New (`kit.test.ts`) | Criterion |
|---|---|---|
| the shipped data, graph and vector modules are the bit, canonical references …, and each passes on its own fixtures (every part run is one the interface's kit lists) | the same title; every part run is one the interface's kit lists or `registries`/`references`, which no interface in the plan lists; no `behavior` in the kit; every part run, these included, runs each declared case and passes | #399.7d35b13d |
| a planted graph@1 implementation … breaks a tie by registration order … fails the kit, naming the fixture and the first field, and a release build refuses it | unchanged | #399.7d35b13d |
| a planted data@1 implementation … m4 decimation drops each column's last row … | unchanged | #399.7d35b13d |
| a planted vector@1 implementation … maps currentColor to ink … | unchanged | #399.7d35b13d |

## Surface

`deep-show` built `--no-default-features --features full`, and with each of `test-graph-tie-by-registration`,
`test-data-m4-drops-last` and `test-vector-currentcolor-ink`, driven by `deep-show run`: `{"call": "schedule"}` (the
plan's `interfaces`), `{"call": "manifest"}`, `{"call": "kit", "sequences": 100, "param_sets": 50, "modules"?,
"ledger"?}`, and release builds with `DEEP_KIT_LEDGER` whose seal refuses at startup (`seal_refused`, exit 2). All of
it through `../399/helpers.ts`, unchanged. No new surface.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/399-redraft-5089
```

It builds `deep-show` four ways in debug and three ways in release, so it runs alone and is slow (`lane.json`).

## Registration

```js
redrafted['tests/acceptance/399/kit.test.ts'] = 'tests/acceptance/399-redraft-5089/';
byHand.push('tests/acceptance/399/kit.test.ts');
```

## Base run (`BASE-RUN.txt`)

4 tests pass, exit 0, in 3,832 s at base `dcd9bcace` plus this folder (uncommitted), under a 1-minute load of 36 to
66 on 18 cores. The four debug builds were made beforehand under `scripts/lease`. The shipped-modules test passes at
the base: the first draft was wrong, not the base's code. Each plant test passes by seeing its plant fail the kit by
fixture and field and a release build refuse it.

## Twins (`TWINS-RUN.txt`)

The shipped-modules test fails on five wrong programs, none committed:

| Wrong program | Where planted | The test fails at |
|---|---|---|
| the kit runs a part named `behavior` on graph (cases that pass) | scratch copy of the base, `kit/mod.rs`, by env | every part run on graph is listed or by declaration: `['behavior']` |
| the kit's `registries` part fails every case on graph | scratch copy of the base, `kit/mod.rs`, by env | `graph.registries passes`: FAIL |
| `full,test-graph-tie-by-registration` | the base's test feature | graph@1's implementation is not its reference |
| `full,test-data-m4-drops-last` | the base's test feature | data@1's implementation is not its reference |
| `full,test-vector-currentcolor-ink` | the base's test feature | vector@1's implementation is not its reference |

The first two are the redraft's own reading: a part outside the interface's list that isn't run by declaration still
fails, and a part admitted by declaration still has to pass.

## A reviewer may revisit

- The admitted set is named: `registries` and `references`. A later canvas-kit part run by declaration on these
  modules fails this test until the set names it; that is on purpose, so an unlisted part never passes unseen.
