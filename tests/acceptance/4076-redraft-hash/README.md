# Blind redraft for #4076: one export per set writes the base's `player.hash`

Issue #4076 moves each web player set's `player_bg.wasm` out of main's tree and history, named by the hash `sets.json` holds. This folder redrafts one criterion of its blind suite, `tests/acceptance/4076/`, after a dispute (below):

| ID | Criterion |
|---|---|
| `#4076.c0b11656` | An export of one document per set writes the same `player.hash` before and after the change: `figure`, `game2d` and `full` |

The ID is `#4076.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, with white space collapsed (`criterionId` in `scripts/proof-change.mjs`). Written blind on November 30, 2026, at the base `f3a568730`, by a job that saw no implementation; none was in its worktree. Per AGENTS.md the implementing agent doesn't edit these files.

## Files

| File | What it is |
|---|---|
| `hash.test.mjs` | The test. It builds deep-show from the checkout it sits in (`cargo build --locked --bin deep-show`, through `scripts/lease`), exports each of three documents to the web through `deep-show run`, and holds that each is exported, that its receipt's `player.module_set` names its set, and that the three `player.hash` values are the ones the base's own export wrote, written in the test |
| `helpers.mjs` | The build, the three documents and the export scenario. The documents and the scenario are the first draft's, copied |
| `twins.json`, `twins/player-gains-a-section/lines.json` | One planted wrong program (Wrong program) |
| `lane.json` | Alone, `hash.test.mjs` slow (Run) |
| `BASE-FAILURE.txt` | What ran at the base: the readings, and the test file's own run, stopped while it waited for a grant |

## What was read

- The issue as it read on November 30, 2026: opening, The ruling, Scope, acceptance criteria and Proof. Its Proof asks for "the three exports' `player.hash` before and after".
- The design section it links, Export: web player (`node scripts/design-section.mjs --issue 4076`): the receipt's `player: {core version, module-set digest, module set, hash}`, the three fixed sets, and that an export takes the smallest set holding every module the document uses.
- The first draft, `tests/acceptance/4076/` in commit `8e9248071`: `build.test.mjs`, `helpers.mjs`, `README.md`, `lane.json`, `twins.json` and its `export-pads-player` twin.
- At the base, for surfaces only: `crates/deep-show/src/export/web.rs` (`player()`, the stored files, `player_sha` and the receipt's `player` object), `scripts/lease`, `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (how a twin's `lines.json` is laid), `scripts/twins-lint.mjs` and `scripts/alone-lint.mjs`.

## The dispute

The first draft's `build.test.mjs` held, as the base's `player.hash`, each set's `wasm.sha256` from the base's `crates/deep-player/web/dist/sets.json`, read from the code and never from an export: its README says no build ran. On the base the receipt's `player.hash` is not that. Since #2892 the bundle stores the player gzipped: `crates/deep-show/src/export/web.rs` sets `player.hash` to the SHA-256 of the stored file (`player_sha = sha256_hex(&files.by_path[&player_path].0)`), and `crates/deep-show/build.rs` gzips each set's wasm once per build. So no program, the base included, could meet the first draft's values.

This redraft reads the before values from the base by exporting there (Readings), and writes them into the test. It keeps the first draft's three documents and export scenario, which the dispute isn't about. It asserts nothing about how the bytes are laid or what `sets.json` names; those are other criteria of the first suite.

## Readings

Read on December 1, 2026 (UTC), at a 1-minute load of 37 to 59:

1. **The base tree.** `git archive f3a568730 | tar -x` into `<tmp>/deep-4076/base-f3a568730`, with no `.git`. The base embeds the committed `player_bg.wasm` of each set, so it builds without git.
2. **The build.** This folder's `helpers.mjs`, copied into that tree, ran its `buildShow()` there: `scripts/lease cargo build --locked --bin deep-show` with `DEEP_LEASE_WAIT=60` and `CARGO_TARGET_DIR=<tmp>/deep-4076/target`. The first try got no grant in 60 minutes (`INCONCLUSIVE no grant`). The second was granted and built in 50.4 minutes, exit 0.
3. **The exports.** Its `webExport()` then exported the three documents through that build's `deep-show run`, with the base tree as the folder. Each reply's outcome was `exported`:

| Set | Receipt's `player.module_set` | Receipt's `player.hash` on the base | The base `sets.json`'s `wasm.sha256` |
|---|---|---|---|
| `figure` | `figure` | `3b75d5d5809a7e2211c4710898b73a12a91400b2bddf223a602ec696bce426f1` | `b0d3cdc80649e8f152b11ca171e95d0f01ce56568bb64956c82f731f48287bde` |
| `game2d` | `game2d` | `9bec6cc80945177027f842501815479230604ddf657d81a6ef85dcbeefcca25b` | `0ae76d371de1095c7517e752d72c79b79f026056ce070d66c47990165f37ac2c` |
| `full` | `full` | `f7607324007ff046e903480087416532e9a105682de223be9d68b61dcc284805` | `7131f2883feb989ff1871417b3d2c9cf7ad095d69b2f26817c7c004827147a88` |

4. **A cross-check of the bundles.** Each bundle holds `<player.hash>.gz`, whose SHA-256 is that hash and which inflates to the base's committed `crates/deep-player/web/dist/<set>/player_bg.wasm`, the bytes `sets.json` names. So the dispute holds: `player.hash` is the hash of the stored gzip, not of the wasm.

**The shared target folder.** `<tmp>/deep-4076/target` was shared with the first draft's planted copy `<tmp>/deep-4076/trees/build`, a newer tree that a session building the change works in. Cargo names a workspace crate by its path relative to the workspace root and judges freshness by source mtimes, and `git archive` stamps the base tree's files with the commit's time. So this build may have taken some of the newer tree's artifacts as fresh: the binary that exported is not proven to be the base's alone. The readings still hold, for these reasons. `player.hash` is the SHA-256 of `gzip()` in `crates/deep-show/src/export/gzip.rs` over the set's wasm: `build.rs` stores it, and the export hashes what it stores. That file is byte-identical in the two trees. It writes no name, no time and no comment, and it uses only `miniz_oxide` 0.9.1 at level 9 and `crc32fast` 1.5.2, the same locked versions in both trees' `Cargo.lock`. The stored file inflates to the base's committed wasm (4). The same compressor over the same bytes writes the same stored file, so a build of the base alone would write the same three hashes. **Not run:** a build of the base in a target folder of its own. A cold one was measured at 2 h 8 min under load (suite 3532), and the hour's grant budget was spent. The test now builds in `<tmp>/deep-4076-redraft/target`, which only this folder uses.

## Wrong program

- **`player-gains-a-section`** (`twins.json` under `#4076.c0b11656`): `crates/deep-show/src/export/web.rs`'s `player()` appends a 7-byte empty custom section named `twin` to the set's bytes, so every export embeds bytes other than the ones the build laid while the module stays valid WebAssembly and the export still goes through. Each set's stored player then differs, and the test fails at its last assertion with the three `player.hash` values moved. Its one `find` line, `    let mut wasm = set.wasm.to_vec();`, appears once in the base's `web.rs` (`git show f3a568730:crates/deep-show/src/export/web.rs | grep -c`, 1). It wasn't run: it needs another build of deep-show, and the hour's grant budget was spent.
- **The base.** This criterion holds at the base: the base's export writes the values the test holds, so the test guards the base's behavior rather than failing there. The test file's own run at the base waited 55 minutes for a grant and was stopped (`BASE-FAILURE.txt`). Its build and export are the readings' `buildShow()` and `webExport()`, and those gave each set's name and these three hashes. The proof lanes run a twin for a criterion the base doesn't fail, so the twin is what shows the test fails on a wrong program.

## Run

```sh
node --test tests/acceptance/4076-redraft-hash/hash.test.mjs
```

Plain `node:test` and Node built-ins, Node 24, with git and cargo with the workspace's dependencies fetched (the build is `--locked`); no `npm ci` is needed.

- The build runs in the checkout itself, with `CARGO_TARGET_DIR=<tmp>/deep-4076-redraft/target` (`<tmp>` is the system's temporary folder, realpathed). Only this folder builds there, and it is kept between runs. `/opt/homebrew/opt/rustup/bin` leads PATH. The build goes through `scripts/lease`; one the throttle gives no grant throws `INCONCLUSIVE: …`. After the change, the build is where the set's bytes are laid from git, so the checkout must be one git can read.
- The exports run `<tmp>/deep-4076-redraft/target/debug/deep-show run` with the checkout as its folder, into a temporary folder under `<tmp>/deep-4076-redraft` that the test removes when it ends.
- Every `GIT_*` variable is left out of every process the test starts.
- `lane.json` puts the file alone, since a second run from another checkout would build into the same target folder and could replace the binary mid-run.
- **Times.** The build is the cost: 50.4 minutes for the base after a 60-minute grant wait that came to nothing and a granted retry, in a target that already held most dependencies, at a load of 37 to 59. The three exports took 8.1 s, 2.5 s and 2.2 s. A first run in the new target folder is a cold build, about 2 hours under load. The test's limit is 4 hours, and the lease's own wait comes first.
