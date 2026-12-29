# Acceptance tests for #579, criteria 4 and 14: kinds a canvas module keeps, listed in the cache manifest

Written first and blind, from issue #579's body (Scope, Fields, criteria 4 and 14), the design sections it links
(`docs/canvas-primitives.md`: Carried state: the cache manifest; Carried state; Content key; `docs/technical-design.md`:
Evidence), AGENTS.md, GLOSSARY.md and base commit `d9bef6de0` (main), which holds no implementation of this issue. At
the base only these were read for the surfaces extended: `crates/deep-canvas/src/registry/mod.rs` (the seal,
`SealError`, `Carried`, `Registrar::carried`), `crates/deep-canvas/src/gauge.rs` (the memory meter, #1431),
`crates/deep-show/src/main.rs` (the seal's refusal line), `crates/deep-show/src/kit/modules.rs` (the kit's test canvas
modules, each `test.kit.<x>` under the feature `test-kit-<x>`), `crates/deep-show/Cargo.toml`, and the suites
`tests/acceptance/138/`, `522/`, `1918/` and `1832/README.md`. The other twelve criteria are drafted by other jobs.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

| Criterion | ID | File |
|---|---|---|
| 4: "A test canvas module that writes a kind to disk with no manifest entry is refused at the seal, naming the module and the kind, and the same module with its entry seals" | `#579.d41346a1` | `disk-kind-at-seal.test.ts` |
| 14: "A test canvas module that keeps a keyed result in memory with bytes on the meter and no manifest entry fails the kit, naming the module and the kind" | `#579.bb5b311f` | `memory-kind-in-kit.test.ts` |

## Run them

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/579 --no-file-parallelism
npx tsc -p tests/acceptance/579/tsconfig.json
```

`lane.json` runs the suite alone: each file builds `deep-show` into the checkout's `target/debug` (or
`CARGO_TARGET_DIR`) in its `beforeAll`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set, and
copies each binary into a temporary folder before the next build. Nothing is timed.

| File | Builds |
|---|---|
| `disk-kind-at-seal.test.ts` | `cargo build --locked -p deep-show --bin deep-show --features test-kit-disk`, then `--features test-kit-disk-unlisted` |
| `memory-kind-in-kit.test.ts` | the same with `--features test-kit-memo`, then `--features test-kit-memo-unlisted` |

Each build is the default set (`full`) plus the one feature. `helpers.ts` imports `../138/helpers.ts` read only for
`start`, `run`, `scenario`, `REGISTRY`, `REFUSED_EXIT`, the `kit` call and its report readers (`moduleOf`,
`failuresIn`, `matching`). No process is started but `cargo` and `deep-show`, each waited for.

## The surface under test

The issue names the manifest entry `{name, owner: canvas module, store: evidence | pages | memory, key: 128 bits,
rebuild: evaluation | job, kept_while: [...]}`, the seal's refusal and the kit, but no test module, feature or reply
field. **Every name below that the issue or the design doesn't give is this job's invention**, the smallest these two
criteria need; the implementer builds exactly these.

### Test canvas modules (Cargo features of `deep-show`, in `kit/modules.rs` beside #138's)

| Feature | Module | What it registers and does |
|---|---|---|
| `test-kit-disk` | `test.kit.disk` 1.0.0 | Keeps the kind **`test.kit.disk.bake`** on disk (it declares that it writes it, beside its carried state), with its manifest entry `{name: "test.kit.disk.bake", owner: "test.kit.disk", store: "evidence", key: 128 bits, rebuild: "evaluation", kept_while: ["revision"]}`. Seals. |
| `test-kit-disk-unlisted` | `test.kit.disk` 1.0.0 | The planted twin: the same module writing `test.kit.disk.bake` to disk, with no manifest entry. The seal refuses the build at startup. |
| `test-kit-memo` | `test.kit.memo` 1.0.0 | A kind and a fixture the kit evaluates; it keeps a keyed result (by content key) in memory as the kind **`test.kit.memo.result`**, its bytes on a memory-meter gauge named `test.kit.memo.result` (`deep_canvas::gauge`) while it holds one, with its manifest entry `{name: "test.kit.memo.result", owner: "test.kit.memo", store: "memory", key: 128 bits, rebuild: "evaluation", kept_while: ["revision"]}`. |
| `test-kit-memo-unlisted` | `test.kit.memo` 1.0.0 | The planted twin: the same module and gauge, with no manifest entry. It seals (the seal can't see the meter); the kit fails it. |

`twins.json` lists each criterion's planted twin by its feature.

### Replies

- **The seal's refusal** (#200's line, exit 2): `{"ok": false, "code": "seal_refused", "reason":
  "manifest_entry_missing", "modules": ["test.kit.disk"], "kinds": ["test.kit.disk.bake"], …}`. The reason code
  **`manifest_entry_missing`** and the field **`kinds`** (the kinds written with no entry, sorted) are new. `modules`
  names exactly the module that writes them, so every shipped module that keeps a kind on disk carries its entry.
- **The kit's failure** (#138's report): with `{"call": "kit", "modules": ["test.kit.memo"]}`, the module's result
  reads FAIL, the kit's verdict FAIL, and one of its failures (the module's own, a part's or a case's) is
  **`{"code": "manifest_entry_missing", "module": "test.kit.memo", "kind": "test.kit.memo.result", …}`**: a kind the
  meter counted bytes for that no manifest entry lists. With the entry, no `manifest_entry_missing` failure.

## What each test expects to fail at the base

At the base no feature `test-kit-disk*` or `test-kit-memo*` exists, so every build fails and each test fails on
`deep-show builds with --features …`. Past that, on a program that checks nothing: the unlisted disk module seals
(exit 0, no refusal line), failing the first test; the unlisted memory module raises no `manifest_entry_missing`,
failing the third. The clean twins guard against a seal or a kit that refuses or fails every module.
