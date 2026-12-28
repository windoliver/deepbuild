# Acceptance tests for #4157: the app reads an agent's installer row by a platform name install.json doesn't use

Written first and blind, at base commit `587836859` ("Merge pull request #4161 …", origin/main), from issue #4157's
body (its problem, one acceptance criterion and its Proof line), the design and the base, before any implementation.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- **The issue**, #4157, its body only. Its epic #6 and the issues it names (#1355, #3836) weren't followed.
- **The design**, `docs/technical-design.md`: How it installs (With no agent found, Set up also installs one: the
  `install` row holds when no shipped agent's program is on the login shell's PATH "or where its installer puts it",
  named per platform in `adapters/install.json`), Platforms ("each agent's installer (#1349) … named per platform in
  `adapters/install.json`"), Dogfooding (Who drafts it, Proven on the base). `AGENTS.md`.
- **The base**, for surfaces only: `crates/deep-app/src/setup.rs` (`read_plan`, `installers`, `screen_of`, `screen`,
  `assume_unfinished`, `login_path`), `hub.rs` (`root`), `plain.rs` (`planted`), `lib.rs`, `Cargo.toml` (features,
  the `[[test]]` targets); `adapters/install.json`; `contracts/setup-steps.json`; `scripts/proof-change.mjs`
  (`criterionId`); the suites `1349/` and `1100/` (how the setup screen is reached), `2117/app/panel.rs` (a deep-app
  `[[test]]` with no libtest harness, each reading in a process of its own) and `3927/README.md` (naming a surface).

No branch, worktree, pull request or session working on #4157 was read.

## Criterion to tests

Criterion `#4157.85b4da8d`: SHA-256 of the criterion's text, trimmed, white space collapsed, first 8 hex, as
`scripts/proof-change.mjs` computes it: "The app finds an agent's installer row on a Mac and on Windows, and a planted
row keyed by the other platform's name isn't read".

| File | Test | Criterion | What it shows |
| --- | --- | --- | --- |
| `app/setup.rs` | `ac1_85b4da8d_on_a_mac_the_setup_screen_finds_the_shipped_darwin_installer_row` | `#4157.85b4da8d` | On this Mac, with the shipped `adapters/install.json`: with nothing on PATH and nothing in the home, the screen shows Claude Code's `install:claude-code` step (else BLOCKED); with an executable at `~/<darwin lands>` (`~/.local/bin/claude` at the base) and still nothing on PATH, it doesn't. |
| `app/setup.rs` | `ac1_85b4da8d_on_a_mac_a_planted_row_keyed_by_another_platforms_name_isnt_read` | `#4157.85b4da8d` | On this Mac, with a planted install.json whose Claude Code entry has rows keyed `darwin`, `macos`, `linux`, `win32` and `windows`, each landing at its own `~/planted/<key>/claude[.exe]`: only the `darwin` row's program there hides the install step; only another row's program there (each tried alone) leaves it shown. |
| `app/setup.rs` | `ac1_85b4da8d_on_windows_the_setup_screen_finds_the_win32_row_and_a_planted_row_keyed_by_another_platforms_name_isnt_read` | `#4157.85b4da8d` | The same planted install.json with the screen standing as Windows (`DEEP_APP_TEST_PLATFORM=windows`): only the `win32` row's program hides the install step; only `darwin`'s, `macos`'s, `linux`'s or `windows`'s leaves it shown. |

"The setup screen" is `deep_app::setup::screen()` after `deep_app::setup::assume_unfinished()`, the replica's door to
the first-launch window (`fixtures` build): the window's Claude Code row lists its steps, and the install row shows as
its `install:claude-code` step. The app's "check for an installed agent" is whether that step is there. Every reading
runs in a process of its own, with `HOME` a fresh temp folder, `PATH` an empty folder, `SHELL` a stand-in login shell
that prints that `PATH`, and no other environment, so no agent on this machine and no real `~` is read.

## The surface this suite names

Two environment variables, read by the setup screen in a build with deep-app's `fixtures` feature only (a shipped
build reads neither). The fix implements exactly these names and meanings.

- **`DEEP_APP_TEST_INSTALL_FACTS`**: a path to a JSON file in `adapters/install.json`'s shape. When set, the setup
  screen reads agents' installer rows from it in place of the shipped `adapters/install.json`. Unset, the shipped
  file. This is how a row keyed by another platform's name is planted.
- **`DEEP_APP_TEST_PLATFORM`**: the platform the setup screen stands as, in Rust's name for it, as
  `std::env::consts::OS` would give it there (`macos`, `linux`, `windows`). When set, the screen picks an agent's
  installer row as it would on that platform; unset, `std::env::consts::OS`. The tests set it only to `windows`.

At the base neither is read, so the planted tests' "found" cases fail on the base's own reading (the screen still
offers the install), not on a missing surface.

## What this Mac proves and what it doesn't

- **The Mac half is proven here**, on the shipped install.json and on a planted one, through the app's own setup
  screen on macOS.
- **The Windows half is proven only as the platform-name choice**, on this Mac, with the screen standing as Windows
  through `DEEP_APP_TEST_PLATFORM`. The app on a Windows machine isn't run: `setup.rs` builds on unix only at the base
  (`std::os::unix::fs::PermissionsExt`), and this suite has no Windows machine. Whether the real Windows build reads
  `std::env::consts::OS` as `windows` and finds `~/<win32 lands>` (with `%USERPROFILE%` and `.exe` lookups) stays
  open until a Windows run; the shipped install.json has no `win32` row at the base, so the Windows half uses a
  planted one.
- **Linux isn't named by the criterion** and isn't asserted beyond its row not being read on a Mac or on Windows.

## How to run

macOS, cargo on `PATH` (an arm64 toolchain first if `~/.cargo/bin` proxies are x86_64):

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo test --locked -p deep-app --test acceptance_4157
```

Wired into deep-app by the `[[test]]` entry `acceptance_4157` (`harness = false`). Each reading's temp folder,
`<temp>/acc4157-<pid>-<name>`, is removed when its test ends. No network, no model, no hub.

## Base result

`BASE-FAILURE.txt`: all three tests FAIL at the base, each on its "found" case's assertion (the setup screen still
offers to install Claude Code with its program where the row being read says it lands), and every "not read" case
passes there.
