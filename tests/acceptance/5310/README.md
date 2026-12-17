# Acceptance tests for #5310: the app's key through deep-supervisor's Secret Service, not secret-tool

Written blind, by a job that saw only the issue, the design and base commit `a7314d9509` (the worktree stood at
`5cae4b4f60`, whose only change past it is under `tests/acceptance/212-redraft-5409/`), never an implementation: none
existed where it could look, and no other branch, worktree, pull request or stash was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind redraft (design: Dogfooding).

## What was read

- `gh issue view 5310` and its two acceptance criteria.
- `AGENTS.md`; `docs/adr/0094-the-secret-service-is-reached-over-a-plain-session.md`
  (`node scripts/design-section.mjs --issue 5310` links no section).
- At the base, for surfaces only: `crates/deep-app/src/keystore.rs` (the Linux `os` module and its item),
  `crates/deep-app/src/device.rs` (`Device::moved`, `read`, `encode`, `ALPHABET`), `crates/deep-app/src/hub.rs`
  (`root`), `crates/deep-local-socket/src/lib.rs` (`installed_root`, `user_home`), `crates/deep-app/Cargo.toml`,
  `crates/deep-supervisor/src/lib.rs` (`secret_service_get`, `_set`, `_delete`) and `src/secret_service.rs` (its
  `get`, `set`, `delete`); `tests/acceptance/4636/` (README, twins, the keyring recipe), `tests/acceptance/5014/`
  (`acceptance.test.mjs`, `lane.json`) and `5014-redraft-lint/lane.json`; `scripts/proof-runs.mjs` (`twinOverlay`).
- The job's brief, which gave the surface facts this suite relies on (the item's attributes and label, the public
  reach through `Device::moved`, the host's missing `secret-tool`).

## Criteria

Each ID is `#5310.` and the first 8 hex digits of the SHA-256 of the bullet's text, white space collapsed, as
`criterionId` works it out.

| ID | Bullet | Tests |
|---|---|---|
| `#5310.75176100` | Make `keystore.rs`'s Linux store call the crate's Secret Service functions, under the same item it keeps now, with no `secret-tool` spawn. | `acceptance.test.mjs` (1), over `main.rs`'s `moved_puts_the_older_apps_key_…_5310_75176100` |
| `#5310.8db78579` | A host without `secret-tool` installed then keeps the app's key too. | `acceptance.test.mjs` (1), over `main.rs`'s two `…_5310_8db78579` tests |

- **75176100**: a valid `device.json` (`{"device", "seed"}`, a random 32-byte seed in base64url) planted under
  `<hub root>/app/`; `Device::moved()`; the file is gone, the Secret Service item with `service=deepbuild.device` and
  `account=<hub root>` holds the file's exact text, it is the one item with those attributes, it sits in the
  collection the `default` alias names, and its label is `DeepBuild device key`. The whole test binary runs under
  `strace -f -e trace=execve,execveat`, and no execve of a path ending in `secret-tool` is recorded, found or not.
- **8db78579**: `/usr/bin/secret-tool` is absent on the host (else the test fails, saying BLOCKED). A key put in the
  item first, then a different key's `device.json`, then `Device::moved()`: the file is gone and the item still holds
  the first key, which needs the store's key read. Then a key moved into an empty store, a second file moved after
  it: both files gone and the first key kept.

## Readings where the brief leaves a choice (mine)

- **Public reach**: `keystore` is private, so the store is reached through `Device::moved`, whose branches show both
  a read (`get` holding a key, the file only goes) and a write (`set`, then the file goes; a failed `set` keeps it).
- **Independent reader**: the value is read and set with `crates/deep-supervisor/src/secret_service.rs` included by
  path into the test binary, so `deep-app`'s `Cargo.toml` gains only the `[[test]]` entry; the item's collection and
  label are read with `gdbus` on the Secret Service's own D-Bus API (`ReadAlias`, `SearchItems`,
  `Properties.Get`), which needs no session.
- **"No `secret-tool` spawn"**: strace's execve record of the test process tree, which sees an attempt at a missing
  path too (`= -1 ENOENT`), so it holds on this host where `secret-tool` is not installed.
- **The bus**: `dbus-run-session` with `gnome-keyring-daemon --unlock --components=secrets` given a random password
  on stdin, `HOME`, `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME` and `XDG_RUNTIME_DIR` temporary folders,
  removed after; the binary refuses to run without the runner's `DEEP_5310_PRIVATE_BUS=1`. No key is printed:
  assertions compare values without showing them.

## Wrong programs (planted twins, `twins/`)

| Criterion | Twin | Wrong program |
|---|---|---|
| `#5310.75176100` | `keystore-also-runs-secret-tool` | `keystore::get` first runs `/usr/bin/secret-tool lookup` on the item and ignores it: the store works, the strace record fails |
| `#5310.8db78579` | `keystore-reads-no-kept-key` | `keystore::get` answers None once the hub root exists, as a store that can't read a kept key: `moved` writes the file's key over the held one |

## How to run

`node --test tests/acceptance/5310/acceptance.test.mjs` from the repo root on Linux with `dbus-run-session`,
`gnome-keyring-daemon`, `gdbus` and `strace` installed (on the Spark under `node scripts/throttle.mjs test --wait
<min> --`). It builds deep-app's `acceptance_5310` with cargo, then runs it once on a private bus. `lane.json` keeps it
alone.

## Base run

See `BASE-FAILURE.txt`.
