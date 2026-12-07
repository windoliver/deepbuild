# Blind redraft of #1620's planted loader after #4382

`tests/acceptance/1620-redraft-4375/planted_loader.rs` judges #326 AC5 (`#326.0a9b47e1`): "A panel package whose
manifest lists a git dependency is refused at install, naming the dependency, and loading it makes no network
request". It reaches its helpers through `#[path = "../326/panels/common.rs"]`, and that file imports `gpui_kit`,
which #4382 retires, so the target `acceptance_1620_redraft_4375` stops building. This redraft keeps the judge, its
three wrong loaders and its pass case word for word. Only the `#[path]` changes: it now names
`tests/acceptance/326-panels-redraft-4382/common.rs`, #4382's redraft of the same helpers, which imports no gpui
crate.

## What was read

- `tests/acceptance/1620-redraft-4375/{planted_loader.rs,README.md,BASE-FAILURE.txt}`.
- `tests/acceptance/326-panels-redraft-4382/{common.rs,README.md,BASE-FAILURE.txt}`: `Scratch`, `copy_fixture`,
  `Listener` and `run` are the first draft's, unchanged in behavior; `fixtures()` still resolves to
  `tests/acceptance/326/panels/fixtures`, whose `fetched-dependency/gpui-shell.json` lists the Git dependency `pad-326`
  at `http://127.0.0.1:__PORT__/pad-326.git`.
- `crates/deep-replica/Cargo.toml`'s `[[test]] acceptance_1620_redraft_4375` entry, and `scripts/lanes-lists.mjs`,
  which already maps the first draft to this folder.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `a_loader_that_fetches_what_the_manifest_names_is_rejected` | same name, unchanged | `#326.0a9b47e1` |
| `a_loader_that_refuses_after_fetching_is_rejected` | same name, unchanged | `#326.0a9b47e1` |
| `a_loader_that_refuses_without_naming_the_dependency_is_rejected` | same name, unchanged | `#326.0a9b47e1` |
| `the_judge_passes_a_refusal_naming_the_dependency_with_no_request` | same name, unchanged | `#326.0a9b47e1` |
| `#[path = "../326/panels/common.rs"]` | `#[path = "../326-panels-redraft-4382/common.rs"]` | all |

The app itself is judged by `tests/acceptance/326-panels-redraft-4382/panels.rs`. It isn't repeated here.

## The surface the implementer provides

None beyond what `326-panels-redraft-4382/common.rs` needs to build: `deep_shell` as a dependency of
`crates/deep-replica`, with the `deep_shell::ui` names that file imports. This test calls only `Scratch`,
`copy_fixture`, `Listener` and `run`, and uses `serde_json`.

## Registration

The entry keeps its name, so callers that run it by name reach this folder. Only `path` changes:

```toml
[[test]]
name = "acceptance_1620_redraft_4375"
path = "../../tests/acceptance/1620-redraft-4382/planted_loader.rs"
harness = false
```

No `lane.json`: the test binds a free port on 127.0.0.1 and a scratch folder named by its process id, so it runs
beside other suites, as the first draft did.

## How to run

```sh
node scripts/throttle.mjs test --wait 20 -- cargo test --locked -p deep-replica --test acceptance_1620_redraft_4375
```

## Base run

No `BASE-FAILURE.txt`. The first draft's said the test was BLOCKED because it had no `[[test]]` entry; it has one now,
so that no longer applies. This test judges a judge with wrong loaders written in the test, so no product change
makes it pass or fail. It was not run at the base, `66ea6817`; there it can only fail to build, because `deep_shell`
is not a crate there, with the errors `326-panels-redraft-4382/BASE-FAILURE.txt` records for `common.rs:13` and
`common.rs:14`.

## What a reviewer may revisit

- The test now builds only when `deep_shell::ui` provides every name `326-panels-redraft-4382/common.rs` imports,
  though it uses none of them. If that coupling is unwanted, copy `Scratch`, `copy_fixture`, `Listener` and `run`
  into this folder.
