# Blind redraft of #1620's planted loader after #4375

`tests/acceptance/1620/planted_loader_proposal.rs` judges #326 AC5 (`#326.0a9b47e1`): "A panel package whose manifest
lists a git dependency is refused at install, naming the dependency, and loading it makes no network request". Its
wrong programs were built on the toolkit shell's own loader, which #4375 retires. This redraft keeps the judge and its
three wrong loaders. Each wrong loader is now written in the test itself: it reads the manifest's Git dependencies and
opens a real TCP connection to each one's host, as a loader that fetches would. It uses no product crate's loader.

## What was read

- `tests/acceptance/1620/planted_loader_proposal.rs`.
- `tests/acceptance/326/panels/common.rs` (`Listener`, `Scratch`, `copy_fixture`, `run`) and the fixture
  `tests/acceptance/326/panels/fixtures/fetched-dependency` (Git dependency `pad-326` at
  `http://127.0.0.1:__PORT__/pad-326.git`).
- `deep_app::{mount_panel, admit, fetched_dependency}` at the base, and #4375's acceptance README.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| wrong loader 1, the bare toolkit loader with no admission check | `a_loader_that_fetches_what_the_manifest_names_is_rejected` | `#326.0a9b47e1` |
| `refuse_after_fetching_loader_is_rejected` | `a_loader_that_refuses_after_fetching_is_rejected` | `#326.0a9b47e1` |
| `refuse_without_naming_loader_is_rejected` | `a_loader_that_refuses_without_naming_the_dependency_is_rejected` | `#326.0a9b47e1` |
| (none: the judge's pass case) | `the_judge_passes_a_refusal_naming_the_dependency_with_no_request` | `#326.0a9b47e1` |

The app itself is judged by `tests/acceptance/326/panels/panels.rs`, as before. It isn't repeated here.

## The surface the implementer provides

None. The test uses `common.rs` from #326 (the `Listener` counts real connections) and `serde_json`.

## How to run

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease cargo test --locked -p deep-replica --test acceptance_1620_redraft_4375
```

## Registration

`[[test]]` in `crates/deep-replica/Cargo.toml`:

```toml
[[test]]
name = "acceptance_1620_redraft_4375"
path = "../../tests/acceptance/1620-redraft-4375/planted_loader.rs"
harness = false
```

`scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/1620/planted_loader_proposal.rs'] = 'tests/acceptance/1620-redraft-4375/'; byHand.push('tests/acceptance/1620/planted_loader_proposal.rs');
```

The old `[[test]] acceptance_1620_planted_loader` entry goes when the old file stops compiling under #4375.

## Base run

See `BASE-FAILURE.txt`. It's BLOCKED: running the test needs the `[[test]]` entry above in
`crates/deep-replica/Cargo.toml`, which this job may not edit. Nothing in it depends on #4375, so it is expected to
pass at the base and after #4375.

## What a reviewer may revisit

- `common.rs` imports the toolkit's test types for #326's window helpers. This test uses none of them. If #4375 drops
  `gpui-kit` from deep-replica's dev-dependencies, copy `Listener`, `Scratch`, `copy_fixture` and `run` into this
  folder.
- The wrong loaders are test-side programs rather than plants in the product. A plant `DEEP_HUB_PLANT=panel-fetch-unchecked`
  that skips `fetched_dependency` in `admit` would also show the app's own path failing the judge. It wasn't added, so
  that the product gains no new surface.
