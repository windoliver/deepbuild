# #2958 final checks (owner's skip-affected rule, 2026-11-30)

Run fin4, a direct named run under one build grant, in a detached tree outside `~/deepbuild` (RULE cargo-tree-outside-home).

- head `4ff8d01d59ac70b0fea4004c6ceafac8c12a5d88`, a merge of main
- origin/main `4743e9592f5f93a3251d1d1da969ab3a07908028`, at grant
- merge-base `7f6646cc9a085d6908b490b9646038e393bdc13b`
- builds at -j 3 on CPUs 0-11 (RULE build-cores: 79G available at grant); test steps on CPUs 12-15; each test step bounded, 53 min in all
- step log: `status.txt`

| Step | Result | File |
| --- | --- | --- |
| #2958 acceptance AC1–AC3 by name | 3/3 pass | `head-acc-2958.txt` |
| #3481 AC1 redraft (`tests/acceptance/3481-redraft-2958/`) | 1/1 pass | `head-acc-3481-redraft.txt` |
| `cargo test -p deep-app -p deep-replica`, incl. `hub::tests::the_token_beside_the_socket_else_the_installed_roots` and `record::opening::tests::the_windows_reader_presents_the_token_of_a_hub_started_after_it` | both named pass; 7 others fail, all main's (below) | `head-cargo-test.txt` |
| clippy `-p deep-app -p deep-replica --all-targets -D warnings`; clippy `--workspace` | pass | `head-clippy*.txt` |
| 12 lanes tests by name | 38 pass, 3 fail, all main's or NOT RUN (below) | `head-lanes.txt` |
| lint lane | fails only on main's files, except the waits in `tests/acceptance/2958/helpers.mjs`; b14984358 later removed that suite (see `../redraft-checks/`) | `head-lint.txt` |

The 7 deep-app failures, all main's:
- `acceptance_1141` ac2 is on `scripts/known-failures.json`.
- `acceptance_1141` ac3, `acceptance_1141_memory` ac1 and `acceptance_995` `the_pictures_no_shown_revision_uses_are_freed_from_the_gpu` read INCONCLUSIVE off macOS.
- `acceptance_34` ac11 (BLOCKED setup, the log ends at 900, not 898), `card_unseen` `a_card_behind_a_lock_or_on_a_display_asleep_is_not_armed_until_shown_for_its_interval` and `a_picture_drawn_behind_a_lock_was_not_shown` fail with the same message at the merge base (`base-tests.txt`).

The lanes failures:
- `tests/listed-failures.test.mjs` › "Cargo results use the same rerunnable IDs…" reads INCONCLUSIVE, platform: no Mac reference list.
- `tests/takes-timed.test.mjs` names `tests/acceptance/1624/lanes.test.mjs` and `tests/preflight-exclusion.test.mjs`, which are missing from the timed list.
- Both fail the same at the merge base (`base-lanes.txt`).
- `tests/preflight.test.mjs` is NOT RUN: the RULING preflight-test-timed struck it by PID before any timed request; none in the throttle log. Its 4 timed subtests go to the Mac: symlinked path, still running, block perf, check budget comes from budgets.

Lint lines naming files main changed:
- rustfmt in deep-canvas-effects, deep-canvas-test-modules, deep-gpu-layer, deep-scene3d-render and deep-show
- canvas-lint and pass-fixtures
- comment ceilings in `packages/hub` and `packages/record`
- doc-ceilings in `docs/technical-design.md`
- size of `crates/deep-replica/src/drive/mod.rs`: 2271 lines at the merge base too

NOT RUN:
- `affected.mjs`, owner's skip, 2026-11-30.
- The 70 timed files (RULE no-timed-spark).
- `tests/acceptance/3481/hub-check.test.ts`, which runs by hand on macOS; on Linux it reads BLOCKED.
