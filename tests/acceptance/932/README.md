# Acceptance tests for #932: logic programs proven built from the claim's source

Written first, from issue #932 (its Scope, five acceptance criteria and Proof line), its Oracle page
(`doneright/oracles/issues/932.md` in DeepBuildAI/deepbuild, branch `doneright`: no upstream test for any criterion),
the design sections it links and the base commit `762da65b` ("Merge pull request #4126 …"), by a job that never saw an
implementation: none existed, and no other branch or worktree was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live with `gh issue view 932 --repo windoliver/deepbuild`, and its Oracle page.
- `node scripts/design-section.mjs --issue 932`: The logic module (technical design); Logic `logic@1`, Logic: sandbox
  and Check input: logic kinds (canvas primitives), whose last paragraph gives `source: {paths, build: {toolchain,
  lockfile, target, command}}` and `logic.provenance`. AGENTS.md, GLOSSARY.md.
- At the base: `crates/deep-logic` (`lib.rs`'s calls, `planted.rs`, `lane.rs`, `fixtures.rs`'s `query`),
  `scripts/lane-x86.mjs` and `scripts/lane-x86.json` (#1983's linux/amd64 container lane, `rust:1.99.1-bookworm` by
  digest), `scripts/lanes.mjs`, `crates/deep-canvas/src/registry/check_kinds.rs`, and the suites `tests/acceptance/1983/`
  and `531/` (README, helpers.ts, 531's `rules/` crate) as patterns. Nothing is imported from them.

What the base already has, which these tests don't credit: deep-logic's `check` admits the fixture's module as a logic@1
program and refuses a `source` field (`logic@1 has no field source`); #1983's lane and its pinned image. It has no
`source`, no runner job, no receipt, no build key, no `provenance` call and none of this suite's planted names.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
colima start                             # once, if Docker is down: the Linux x86_64 host is #1983's container lane
docker pull --platform linux/amd64 "$(node -p "const p=require('./scripts/lane-x86.json'); p.image+'@'+p.digest")"   # once
rustup toolchain install 1.99.1 --target wasm32-unknown-unknown   # rust-toolchain.toml's channel; Homebrew's rustup is at /opt/homebrew/opt/rustup/bin
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/932 --no-file-parallelism
npx tsc -p tests/acceptance/932/tsconfig.json
rm -rf tests/acceptance/932/node_modules/.vite
```

What a run builds: `deep-logic` for this Mac (`cargo build --locked --bin deep-logic`, copied to a temporary folder),
and the fixture crate twice, clean and with the planted line, with rustup's `1.99.1-aarch64-apple-darwin` cargo called
by its path, in a temporary copy with an empty `HOME` and `CARGO_HOME` and no network (`CARGO_NET_OFFLINE`): these are
the modules the document names. The suite rebuilds nothing in a container itself; the runner job does. Every test
passes a 60-minute timeout; one job run may take 55 minutes before it is killed by its PID. `lane.json` says the folder
runs alone.

Gates: a missing host is `BLOCKED:` (a failed test, never a pass): a host other than the reference Mac (macOS arm64);
no rustup 1.99.1 toolchain; and, for the tests that need the Linux x86_64 host (criterion 1 and criterion 4's two-host
agreement), Docker unreachable (`colima start`) or no linux/amd64 image of the pin, naming
`docker pull --platform linux/amd64 <image>@<digest>`. The suite never pulls, removes or stops anything in the real
runtime. A job line whose `state` is `blocked` on a host the test needs is `BLOCKED:` with the job's ask, as the issue
lets the two-host agreement wait for #1090. Every test points `HOME` at a temporary folder, deleted after the file.

`BASE-FAILURE.txt` is the run at the base: every test fails on the missing surface, none is BLOCKED and none passes.

### What was checked against real components at the base

- The fixture crate (`fixture/`, no dependencies) builds with rustup's 1.99.1 for wasm32-unknown-unknown, with
  `COMMAND` below, in two temporary folders with empty homes, to one module: sha256 `fbe234ae…149268`.
- The base's `deep-logic check` admits that module as a logic@1 program (`n` at write offset 0) and bakes 10 steps; it
  refuses the same item with `source` (`logic@1 has no field source`), which the implementer changes.
- The planted line (`    x ^= x >> 7;` after rules.rs's `x ^= x << 5;`) gives another module, `669b2000…0ac5c`.
- In the pinned linux/amd64 image (`docker run --pull never --network none --platform linux/amd64`), the same command on
  a copy of the crate gives `fbe234ae…149268` too: the two hosts agree on the clean fixture. The image has no
  wasm32-unknown-unknown standard library; that check mounted the Mac's 1.99.1 one read-only. The runner job must add
  that target to the container's pinned toolchain itself (README: The runner job, step 4).
- Not checked: a build that writes its path into a custom section (no planted build exists to run; criterion 4's planted
  twin is the implementer's), and `rust@1.99.0` (not installed on this Mac).

## The surface under test

The issue names `source`'s shape, the runner job and its build key's fields, the receipt's fields, `logic.provenance`
and its verdicts, two hosts, and planted programs, but no command, store, call or failure field. **Every name below that
the issue or the design doesn't give is this job's invention**, the plainest one consistent with the design and the base
(deep-logic's JSON-lines calls and `--planted`, #1983's lane and its pin, `~/.deepbuild/`); the implementer builds
exactly these, or a dispute goes to a blind redraft.

### `source` on a logic item's program

`params.source = {"paths": [repo path], "build": {"toolchain": "<name>@<version>", "lockfile": repo path, "target":
"wasm32-unknown-unknown", "command": [arg]}}` beside `params.program`. This suite's fixture declares:

| Field | Value |
|---|---|
| `paths` | `["Cargo.toml", "src/lib.rs", "src/rules.rs"]`: the 3 source paths |
| `build.toolchain` | `"rust@1.99.1"` (criterion 5 moves it to `"rust@1.99.0"`) |
| `build.lockfile` | `"Cargo.lock"` (a lockfile with only the crate: nothing to fetch; no `[[patch.unused]]` rows, since every build runs outside the checkout, where the checkout's `.cargo/config.toml` patches don't reach, and `--locked` refuses a lock that names them) |
| `build.target` | `"wasm32-unknown-unknown"` |
| `build.command` | `["cargo", "rustc", "--locked", "--release", "--target", "wasm32-unknown-unknown", "--", "-C", "link-arg=--initial-memory=131072", "-C", "link-arg=--max-memory=131072", "-C", "link-arg=-zstack-size=16384"]` |

`check` admits a logic item with `source` and checks the program as before. The fixture crate is the claim's commit at
the root of a temporary git repository holding exactly those four files (helpers.ts `claimRepo`). The command's module
is the one `.wasm` file cargo writes in `target/<target>/release/`.

### The runner job: `node scripts/rebuild.mjs [--planted <name>]`

Run from the checkout, with one JSON line on stdin, `{"repo": <absolute path of a git repository>, "commit": <40 hex>,
"item": <logic ID>, "role": "logic", "source": Source}`. Its exit status isn't read; its stdout is: **one JSON line per
build it ran or reused**, `{"host": {"os", "arch"}, "state": "built" | "reused" | "blocked", "build_key": <64 hex>,
"receipt": Receipt | null, "ask": string | null}` (`receipt` null only when `blocked`; `ask` a string only then). It
finds `~/.deepbuild` through `HOME`.

1. **Hosts** come from `~/.deepbuild/rebuild-hosts.json`, `{"hosts": ["macos-arm64" | "linux-x86_64"]}`; the job
   answers one line per configured host, in that order. `macos-arm64` is this Mac; `linux-x86_64` is #1983's
   linux/amd64 container lane, the image of `scripts/lane-x86.json` by digest, run with `--pull never`, `--network
   none` and `--platform linux/amd64`. A host that can't run (Docker unreachable, no such image, a toolchain it can't
   install) answers `blocked` with one ask naming the command that unblocks it (for the image, `docker pull --platform
   linux/amd64 <image>@<digest>`), never `built`.
2. **The build key**, the same on every host: sha256 of the canonical JSON of `{"tree": <git tree hash of the source
   paths at the commit>, "toolchain": <name@version>, "lockfile": <sha256 of the lockfile's bytes at the commit>,
   "target", "command"}`, as lowercase hex. A change to any of the five changes the key.
3. **Reuse**: a key with a stored receipt for that host answers `reused` with the stored receipt, unchanged and not
   rewritten, and builds nothing.
4. **The build** otherwise: it checks the commit's source paths and lockfile out into a fresh folder with a fresh empty
   `HOME` and `CARGO_HOME` (no caches), with only the pinned toolchain (`rust@1.99.1` is rustup's `1.99.1`, with the
   target added) on `PATH`, fetches only what the lockfile pins, each by hash, with no other network, runs the command
   in the crate's folder, and answers `built`.
5. **The store**, under `~/.deepbuild/rebuilds/`: the module at `modules/<sha256>.wasm`, and each receipt as one JSON
   file in the key's folder, `<build_key>/<anything>.json`. Only the job writes there. A receipt is never rewritten
   once stored.

```text
Receipt = {"item", "role": "logic", "commit": <40 hex>, "paths": [{"path", "hash": sha256 of its bytes at the commit}],
           "toolchain": "rust@1.99.1", "lockfile": {"path": "Cargo.lock", "hash": sha256}, "target", "build_key",
           "module": sha256 of the built module's bytes, "host": {"os": "macos" | "linux", "arch": "aarch64" | "x86_64"}}
```

`host` uses Rust's names, as deep-logic's `about` and #1983's records do.

### logic.provenance: `{"call": "provenance", "piece", "claim": {"repo", "commit", "receipts"?: [Receipt]}}` to deep-logic

It reads the runner job's receipts for the piece's logic items from `~/.deepbuild/rebuilds/` by each item's build key
(computed as the job does, from the item's `source` and the claim's commit) and the hosts configured in
`~/.deepbuild/rebuild-hosts.json`, and answers `{"ok": true, "kind": "logic.provenance", "verdict", "failures":
[Failure], "refusals": [Refusal], "ask": string | null, "differs": Differs | null}`. It runs no build itself.

- **PASS** only when every logic item has a `source`, every configured host is one of the two and both are configured,
  each host has a receipt under the item's key, every receipt's `module` is one hash, and that hash equals the item's
  `program` (the hash the document names, before sandbox@1's rewrite); `failures` and `refusals` are then empty.
- **FAIL** when the hosts' one module hash differs from `program`: `{"rule": "hash_mismatch", "item", "named": <the
  document's hash>, "rebuilt": <the receipts' hash>}`. Never PASS.
- **INCONCLUSIVE** when two receipts under the key give different module hashes: `differs = {"item", "section": <the
  first WebAssembly section that differs: a custom section's name, else the section's kind ("code", "data", …)>,
  "modules": [<both hashes>]}`. Never PASS.
- **BLOCKED** with one `ask` (a string) when an item has no `source` (the ask names the item), when there is no receipt
  under its key (no runner has rebuilt it: the ask names the item and `node scripts/rebuild.mjs`), or when only one host
  is configured (the ask names the other host, as "Linux x86_64" or "macOS arm64"). Never PASS.
- **Refusals**, each keeping the verdict from PASS: a receipt in `claim.receipts`, one the claim carries rather than the
  job wrote, `{"rule": "carried_receipt", "build_key": <its build_key>}`, one for each; a receipt stored for the item
  and commit under a key other than the item's current key, `{"rule": "old_key", "build_key": <that old key>}`.
- **Order**, first match wins: no `source` → BLOCKED; no receipt under the key → BLOCKED; receipts under the key that
  differ → INCONCLUSIVE; their one hash ≠ `program` → FAIL; fewer than both hosts configured → BLOCKED; else PASS.
  Refusals are listed whatever the verdict.

### deep_query and deep_kinds

`deep_query {what: "logic"}` (deep-logic `query`) answers each item's `source` and its receipts; deep_kinds lists
`source` and `logic.provenance`. **Not tested here** (see below).

### Planted twins

Each is one criterion's wrong program, reachable only through `--planted <name>`, and changes nothing else.

| Name | Of | Criterion | The wrong program |
|---|---|---|---|
| `rebuild_ignores_key` | the runner job | 1 | builds again whatever its key, rewriting the stored receipt, and answers `built` |
| `provenance_passes_sourceless` | deep-logic | 3 | logic.provenance passes a logic item with no `source` (PASS, no ask) |
| `build_path_section` | the runner job | 4 | each configured host builds twice, in two build folders of different absolute paths, and adds a custom section `build_path` holding that folder's absolute path to each module before storing it; it answers one line per build (so two `macos-arm64` lines with only the Mac configured), each with its own receipt under the one key |
| `key_drops_toolchain` | the runner job | 5 | the build key leaves out `toolchain`, so a moved pin finds the old key and answers `reused` |

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white
space collapsed. Each test's name starts with its criterion's ID.

| ID | File (tests) | What it asserts, and the wrong program each fails on |
|---|---|---|
| 1 `#932.891b5c57` | `ac1-rebuild.test.ts` (2) | With both hosts configured, the job builds on macOS arm64 and Linux x86_64; each receipt names the item, role, commit, the 3 source paths with their hashes at the commit, `rust@1.99.1`, the lockfile and its hash, the target, the build key, the module hash (the fixture's) and its host; it stored each receipt under its key and the module by hash; logic.provenance passes; a second job on the same commit answers `reused` on each host with the same key and receipt, and the stored receipts are unchanged. `rebuild_ignores_key` fails that reuse, naming the rebuild |
| 2 `#932.99a25874` | `ac2-mismatch.test.ts` (1) | Only the Mac configured (a mismatch comes before the host count). The document names the planted module (the line added to rules.rs); after the job's rebuild of the commit, logic.provenance is FAIL with `hash_mismatch` naming `rules`, the planted hash and the rebuilt clean hash |
| 3 `#932.f410b4df` | `ac3-no-source.test.ts` (3) | A program with no `source`: BLOCKED with one ask naming `rules`; `provenance_passes_sourceless` fails that judgement, naming `rules`; two receipts carried in `claim.receipts` (with no job run) are each refused `carried_receipt` naming its build key, and the verdict isn't PASS |
| 4 `#932.2bab5fe1` | `ac4-hosts.test.ts` (3) | Both hosts' clean rebuilds give the fixture's one hash, each receipt naming its host; `build_path_section` with only the Mac configured gives 2 hashes and logic.provenance INCONCLUSIVE with `differs.section` `build_path` and both hashes; with only the Mac configured and a normal job, logic.provenance is BLOCKED with one ask naming `Linux x86_64` |
| 5 `#932.d7acd668` | `ac5-pin.test.ts` (2) | Only the Mac configured: after a build under `rust@1.99.1`, logic.provenance on the item moved to `rust@1.99.0` refuses `old_key` naming the old build key, never PASS; the job under the moved pin gets a new key and doesn't reuse (it answers `built` with toolchain `rust@1.99.0`, or `blocked` with an ask naming `rust@1.99.0`). `key_drops_toolchain` answers `reused`, and that judgement fails naming `toolchain` |

Test count: 2 + 1 + 3 + 3 + 2 = 11.

How each planted wrong program makes its test fail (reasoned; no implementation exists to run): `rebuild_ignores_key`
answers `built` and rewrites the receipt file, so the reuse judgement names "not reused" and "written again";
`provenance_passes_sourceless` gives PASS and no ask, so the judgement names `rules`; `build_path_section` is itself
the wrong program its test requires the check to catch (INCONCLUSIVE, never PASS); `key_drops_toolchain` keeps the key,
so the job reuses and the judgement names `toolchain`.

## Readings where the issue leaves a choice

- **"The claim's commit"**: a temporary git repository under the test's HOME holding the four crate files at its root,
  one commit; the job and the check take its path and commit.
- **"3 source paths"**: `Cargo.toml`, `src/lib.rs`, `src/rules.rs`. The lockfile is named apart, as the receipt's
  `lockfile`, not a source path.
- **"With no rebuild"**: observable as the job's `reused` answer and the stored receipt files' bytes and modification
  times unchanged.
- **"Equals the program's on the reference Mac"**: the document names the module this suite builds on this Mac with the
  pinned toolchain in a clean temporary home; the job's rebuild must give the same bytes.
- **"Two hosts"**: configured in `~/.deepbuild/rebuild-hosts.json`; "only the Mac configured" is `["macos-arm64"]`.
- **"Proven on one Mac with two build paths"** (criterion 4's custom section): the planted job builds twice on this Mac
  in two folders; no Linux host is needed for that test, nor for the one-host BLOCKED test.
- **"Until #1090 … BLOCKED"**: the two-host tests need #1983's container lane; without Docker or the image they are
  `BLOCKED:`, never pass. Criterion 1 needs both hosts because PASS needs both.
- **"Refused, naming it"** (a carried receipt): a refusal holding the receipt's `build_key`.
- **"Refused, naming the key"** (criterion 5): a refusal holding the old `build_key`, read from logic.provenance.
- **"The job runs again"** with `rust@1.99.0`, which this Mac lacks: `built` under the new key, or `blocked` with an ask
  naming `rust@1.99.0` when it can't install it with no network. Either way it is not `reused`, and its key differs.
- **"Fails, naming the field"** (the planted key): this criterion's judgement of the planted job's answers names
  `toolchain`, as #1983's planted reader fails its criterion.

## Not tested, because no criterion reaches it here

deep_query's `source` and receipts and deep_kinds listing `source` and `logic.provenance` (Scope, no criterion); a
change of lockfile, target or command (only the toolchain is in a criterion); the job's network refusal and fetching by
hash (the fixture has no dependencies); other program roles (#1063); a program with a source but no runner reachable
at all, beyond the missing-receipt BLOCKED rule.
