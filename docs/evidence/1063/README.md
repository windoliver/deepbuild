# #1063 evidence: logic.provenance on each program role

`provenance-roles.png` compares two builds of the real `deep-logic` binary and the runner job `scripts/rebuild.mjs`:

- **Fix reverted:** the branch with `crates/deep-logic` and `scripts/rebuild.mjs` taken from the merge base `eb25bea20`.
- **Branch:** PR #4896 at `bbf23bd8d`.

## The run

Both builds ran on the fixtures of `tests/acceptance/1063` (its `helpers.ts`), on macOS arm64 with rust 1.99.1 for wasm32.

Setup:

- The rebuild hosts are macOS arm64 and Linux x86_64. The Linux host is #1983's linux/amd64 container lane.
- The host logic item `rules` names the clean module and carries its `source`, so only the role's program differs between cases.
- The clean module is `9514a043698a…`. The planted module adds one line, `x ^= x >> 7;`, to `rules.rs` and is `c565cedae513…`.

For each of `library`, `bot`, `provider` and `migration`, the run did four things:

1. Ran the runner job for that role.
2. Called `{call: "provenance"}` with the role's program set to the planted module.
3. Called it again with the role's program set to the clean module.
4. Called it again with the clean module and that program's `source` removed.

## Results

| Case | Fix reverted | Branch |
|---|---|---|
| Runner job, role ≠ logic | exit 2: `role: "logic"` only | exit 0 |
| Planted module | **PASS** (the program is never read) | FAIL, `hash_mismatch` naming item, role, named and rebuilt hashes |
| Clean module | PASS | PASS |
| `source` removed | **PASS** | BLOCKED, asking for that role's program's `source` |

With the fix reverted, a planted library, bot, provider or migration passes. That breaks invariant 2. The branch gives the expected verdict in all 12 cases.

## #932's suite on the branch

`tests/acceptance/932` passes 5 files and 11 tests in 109 s. That includes ac1 and ac4: two hosts, with Docker running the pinned `rust:1.99.1-bookworm` linux/amd64 image.

For this run only, the fixture's `Cargo.lock` was replaced by the lock cargo writes outside the checkout. The only difference is the `[[patch.unused]]` rows it drops (#4894). The committed lock was restored afterwards and is unchanged.
