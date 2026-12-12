# deep-hook

## What it is for

The binary every agent hook runs as `deep-hook <agent> <event>`: it stamps the call with its seq and ID, matches it against the guard entries in `~/.deepbuild/rules.json`, forwards it to the hub and prints the reply; with the hub away it applies the fail-closed entries, allows the rest and spools the request for replay, and with the hub reached but late every block entry the call matched denies it too, saying to retry (#3920). It is also Claude Code's status line command, its background Stop waiter and, as `deep-hook mcp actions`, its deep-actions MCP server (#824), so a session runs one Node server rather than two. It only appends events and reads `rules.json`; it never holds the control token, and its waiter says hello as its session's waiter, which the hub binds by the agent process it runs under (#1851; technical design: deep-hook, Socket roles).

## Where new code goes

- `src/main.rs`: the hook, spool and status line paths, and what the waiter reads of its agent.
- `src/waiter.rs`: the waiter's wait for its session's answers, bound to the session by its agent (#1851).
- `src/rules_bin.rs`: `rules.bin`, the copy of `rules.json` the hub writes beside it in a form read with no JSON parse, mapped and taken only while it holds that `rules.json`'s SHA-256 (#4395).
- `src/matcher.rs`: each `match` predicate of a guard@1 entry. `src/shell.rs`: the shell reader those predicates read a command through.
- `default-rules.json`: the shipped guard entries, which packages/hub/src/setup.ts installs into `rules.json`.
- `src/matcher/http.rs`: the API form of an effect (#345). A `gh api`, `curl`, `wget`, `http` or `xh` request to a host that isn't loopback whose method is a write, named or implied by a body flag, counts as send; DELETE as delete; a write to a pull request's merge endpoint as merge, to `git/refs` as push, and a PATCH of an issue to `state=closed` as `close`. The same request to localhost, 127.0.0.0/8 or `::1` matches no class.
- `src/matcher/message.rs`: `message:<prefix>`, a line starting with `<prefix>` in the message a call carries (a commit's `-m`, `-F` file or here-document and `--trailer`; a pull request's `--body` or `--body-file`), and the `commit` and `wip-commit` effect classes (a commit whose message starts `WIP`).
- `src/matcher/rewrite.rs`: `rewrite:half`, a Write that replaces an existing file while changing under half its lines.
- `src/matcher/secrets.rs`: credential-store read filtering, recursive folder reads (`tar`, `cp -r`, `ditto`, `zip -r`, `rsync`), `effect:prints-credential`, and `effect:credential-send` (#1504).
- Tests: unit tests in each file's `#[cfg(test)]` module; the binary's behavior in `tests/cli.rs`, and the waiter's against a stand-in hub in `tests/waiter.rs`; acceptance suites under tests/acceptance drive the built binary.
- A public item in `src/matcher.rs` or `src/shell.rs` is an interface: the interfaces lane (scripts/api-surface.mjs) diffs it.

## What it may import

Core, beside the hub: deep-contracts for the wire types, deep-local-socket for the connection to the hub, std, and rustls with ring for a joined project's hub over TLS 1.3 (#1338, `src/remote.rs`), with the few libc calls it makes, `mmap` for `rules.bin` among them, declared in its own `extern "C"` blocks. It never imports a canvas, GPU or app crate.

## Deviations

- `src/lib.rs`: the matcher and shell reader are a library so the local preflight's cargo-semver-checks can diff their public items against the merge base (#139).
- `tests/busy_disk.rs`: its own test binary because it keeps the disk busy; cargo runs test binaries one at a time, so no other test's spool write runs beside it.
- `Cargo.toml`: the `plant-*` features build the planted wrong programs for #16, #304, #315, #316, #1097, #1407, #1503, #1676 and #4395's acceptance criteria; no default build has them. `env-plants` reads `DEEP_HUB_PLANT`, the planted programs a test selects at run time; a release build refuses it (#1408).
