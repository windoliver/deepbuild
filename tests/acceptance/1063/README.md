# Acceptance tests for #1063: logic provenance for libraries, bots, providers and migrations

Written first, from issue #1063 (one acceptance criterion, `#1063.516aaea8`), the design sections it links (The logic
module; Sandbox and budgets; Logic `logic@1`; Logic: sandbox; Check input: logic kinds) and the canvas primitives that
name each program (Logic: linked libraries; Logic: saves across changes; Provider `gen@1` and its links, meshes and
library form; Check input: playtest; Play interface `game.play@1`), and the base commit `8499761b0` ("Merge pull request
#4861 …"), by a job that never saw an implementation. #932's surfaces at the base (`crates/deep-logic/src/provenance.rs`,
`scripts/rebuild.mjs`, `tests/acceptance/932/`) are reused: `helpers.ts` and `fixture/` are copied from 932's suite
(the crate renamed `acceptance-1063-rules`), and nothing is imported from it. Its `Cargo.lock` is the one cargo
writes outside the checkout, with no `[[patch.unused]]` rows: the fixture always builds in a temporary folder, where
`.cargo/config.toml`'s patches don't reach (tests/standalone-locks.test.mjs reads it as current from there). The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
rustup toolchain install 1.99.1 --target wasm32-unknown-unknown   # Homebrew's rustup is at /opt/homebrew/opt/rustup/bin
node scripts/throttle.mjs test --wait 30 -- env NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/1063 --no-file-parallelism
npx tsc -p tests/acceptance/1063/tsconfig.json
```

A run builds `deep-logic` (`cargo build --locked --bin deep-logic`) and the fixture crate twice, clean and with the
planted line `    x ^= x >> 7;` after rules.rs's `x ^= x << 5;`, with rustup's `1.99.1-aarch64-apple-darwin` cargo, in
temporary copies with empty homes and no network. Each of the four cases makes a claim repository holding the clean
crate at one commit, configures only the Mac (`~/.deepbuild/rebuild-hosts.json` under a temporary `HOME`), runs the
runner job once on `{repo, commit, item, role, source}`, and calls `deep-logic`'s `provenance`. Off the reference Mac,
or with no rustup 1.99.1, a case is `BLOCKED:`, a failed test. `lane.json` says the folder runs alone.

## The surface under test

`source` is #932's: `{paths: ["Cargo.toml", "src/lib.rs", "src/rules.rs"], build: {toolchain: "rust@1.99.1", lockfile:
"Cargo.lock", target: "wasm32-unknown-unknown", command: [cargo rustc …]}}`, placed beside each program the design
names. The piece's logic item `rules` names the clean module as its own program, with no `source`. Each case names the
planted module in one place, and the call is `{call: "provenance", piece, claim: {repo, commit}, …}`:

| Role | Where the planted module and its `source` sit | `item` |
|---|---|---|
| `library` | `items.rules.params.links: [{name: "rules_lib@1.0.0", asset, source}]` | `rules` |
| `bot` | the call's `playtest: {bots: [{logic: {program, source, reads: [], plays: {}}}]}` | `bot` (the ID play gives a logic bot) |
| `provider` | the call's `packs: [{name: "fixture", version: "1.0.0", providers: {rules: {program, source, params, out}}}]`, named by `items.rules.params.assets: [{gen: "fixture.rules", params: {}}]` | `rules` |
| `migration` | `items.rules.params.saves: {request: "save", migrate: [{from: {layout, content, modules}, by, source}]}` | `rules` |

`item` is the piece item that names the program, and the logic bot's `bot`. The runner job takes the same `item` and
`role`. The reply must be `verdict: "FAIL"` with a failure `{rule: "hash_mismatch", item, role, named: <planted
module's sha256>, rebuilt: <clean module's sha256>}`. Every name the issue and design don't give (the call's
`playtest` and `packs` fields, the role names `library` and `bot`, `item` for each role) is this job's choice.

The planted twin is the base: it rebuilds and judges logic items only, so every case fails there (`BASE-FAILURE.txt`).
