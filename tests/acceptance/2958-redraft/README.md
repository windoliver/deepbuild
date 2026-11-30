# Acceptance tests for #2958: the app and the replica present the token of the hub they call

Written blind from issue #2958 (its report, Scope, three acceptance criteria and Proof), the two design sections it links
(Socket roles and contract versions; One hub per user, a tiny hook client, and extensions in-process) and the base tree
`7f6646cc9`, with no history, branch, pull request or implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria

| AC | ID | File | What the test is for |
|---|---|---|---|
| AC1 | `#2958.9c0089ca` | `hub-check.test.ts` | `hub.address` in `~/.deepbuild/config.json` points at a hub run with `--root` in another folder; `deep-app --hub-check` is answered by that hub as the app: exit 0, a stdout line starting `hub ok`, and neither `refused` nor `credential` in its output |
| AC2 | `#2958.db948145` | `hub-check.test.ts` | no `config.json`, the installed hub running at `~/.deepbuild/hub.sock`; `deep-app --hub-check` reaches it as before: exit 0, `hub ok`, no `refused` |
| AC3 | `#2958.2a729810` | `sources.test.ts`, reader in `token-sites.ts` | every Rust file under `crates/deep-app/src` and `crates/deep-replica/src` is read; each site that names `control.token` must lie in one function, in `crates/deep-app/src`; otherwise the test fails listing every site as `file:line` with the function it is in |

Each ID is `scripts/proof-change.mjs`'s `criterionId`: the first 8 hex digits of the SHA-256 of the criterion's text
after `- [ ] `, whitespace folded, over the issue text this job was given. Each test's title starts with its ID.

## The surfaces

- **The hub**: the built CLI's `deep hub run [--root <folder>]`, through `tests/acceptance/16/helpers.ts`
  (`startHub`, `stopHub`, `makeHome`, `setAddress`, `Conn`, `cleanup`), each world in its own `/tmp/dh16-*` HOME. The
  suite stops only the processes it started, by PID.
- **The app**: `deep-app --hub-check` from `cargo build --locked -q -p deep-app --bin deep-app` through `scripts/lease`,
  copied into the world's temp folder and run with `HOME` set to the world's home and the environment of #16's
  `childEnv`. The hub needs `target/debug/deep-hook`, built the same way first.
- **AC1's world**: the installed hub ran once and was stopped by its PID, so its `control.token` is in `~/.deepbuild` and
  nothing answers at its socket; a second hub runs with `--root <tmp>/dev`; `hub.address` is `unix:<tmp>/dev/hub.sock`.
  Before the app runs, a precondition says hello on the hubs alone: the `--root` hub must refuse an app hello carrying
  the installed root's token with code `credential`, and take one carrying its own token as `role: app`. Otherwise the
  test stops `BLOCKED`.
- **AC2's world**: a fresh home, the installed hub running, no `config.json` (checked; `BLOCKED` if the hub wrote one),
  and the hub taking its own token as the app (checked).
- **AC3's reader**: Rust text with comments blanked (line, nested block and doc comments), strings and char literals
  kept for the search and masked for brace matching, raw strings included. A site is an occurrence of `control.token`
  in code, or a use of a module-level `const`/`static` whose initializer holds it. Items under `#[cfg(test)]` are not
  sites.

Before it reads the real sources, the AC3 test runs the reader on seven in-memory twins and stops `BLOCKED` if it
misjudges one: a passing shape (the one function in `deep-app`, a block and a line comment naming the file, a test
module writing it, braces inside strings, chars and raw strings, an array type in the signature), and six failing
shapes (a second function in a replica file, the same as a raw string, a second function in the same file, a constant
used outside the one function, no site at all, the one function in `deep-replica`), each failing shape also naming the
stray's `file:line`. Mutating the reader (returning no sites, keeping line or block comments, reading test modules,
ignoring constants, not masking strings, ignoring raw strings, dropping the bracket count or the `deep-app` rule) made
the twins stop it each time.

## Run them

With the repo's Node (24), on macOS or Linux:

```sh
npm ci                                  # once, if node_modules is missing
npm run build --workspaces              # the hub is the built CLI's deep hub run
node node_modules/vitest/vitest.mjs run tests/acceptance/2958-redraft
```

`hub-check.test.ts` builds `deep-hook` and `deep-app` itself through `scripts/lease` (a cold `deep-app` build is long,
so the file is listed `slow` in `lane.json`; the folder runs alone because it builds into `target/` and starts hubs).
A missing CLI build, a failed cargo build, or a hub that doesn't start reads `BLOCKED`, never a pass.
`sources.test.ts` only reads files. No network, sign-in or model call; no token value is printed or kept.

## Expected at the base

Not run here: this job may not build. Expected from the base tree:

- **AC1 fails**, as the issue says it does on the merge base. `deep-app --hub-check` sends the installed root's token
  (`deep_app::hub::root().join("control.token")`, `crates/deep-app/src/main.rs:174`) to the hub at `hub.address`, which
  refuses the hello with `credential`; since #3481 the app then prints `the hub at … refused the app's hello: credential
  at /token: …` and exits 1. The test fails at the `refused` assertion.
- **AC2 passes**: with no config both the address and the token are the installed root's. It guards the default.
- **AC3 fails**, naming 9 sites in 8 functions, the issue's list at this tree's lines: `crates/deep-app/src/hub.rs:261`,
  `main.rs:174`, `main.rs:345`, `main.rs:593`, `show.rs:619`; `crates/deep-replica/src/canvas.rs:44`, `drive/mod.rs:495`,
  `live.rs:222`, `main.rs:153`. The reader was run on the base tree with Node to get this list. The doc comments in
  `hub.rs` and `canvas.rs` that mention the file are not counted.

## Readings where the issue leaves a choice

- **"the config's `hub.address`"**: `hub.address` in `~/.deepbuild/config.json` as `unix:<socket>`, the setting
  `deep_app::hub::configured_address()` reads, written by #16's `setAddress`.
- **"answered by that hub as the app, with no refusal"**: exit 0, a stdout line starting `hub ok` (printed only after
  the hub took the app's hello), and no `refused` in stdout or stderr, which also rules out the `the hub refused a call`
  line the check prints after an accepted hello. That the answer is that hub's follows from it being the only hub
  running: the installed one is stopped.
- **"the one function"**: its name and file are the implementer's. The Scope puts it in deep-app, so a single function
  that names the file from `crates/deep-replica/src` fails. Several sites in that one function (beside the socket, else
  the installed root's) pass.
- **What counts as a site**: code, not comments; a use of a constant holding the name counts, so a constant can't carry
  the name past the rule. Unit tests under `#[cfg(test)]` are not client sites (the Scope's "client site"), so a test of
  the one function may write a `control.token` fixture. A name built from pieces (`format!("control.{}", …)`) is not
  seen.
- **deep-hook's waiter** is out of scope (the issue leaves it to #1851); `crates/deep-hook` isn't read.
