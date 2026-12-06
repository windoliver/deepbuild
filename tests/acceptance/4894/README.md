# Acceptance tests for #4894: 932's fixture lock holds outside the checkout

Written blind at base `f3425feb3` (origin/main, "Merge pull request #4885 …") from issue #4894's text, AGENTS.md and
the design's Dogfooding section, by a job that saw no implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

Issue #4894; AGENTS.md; `docs/technical-design.md` (Dogfooding); `tests/acceptance/932/` (README head, `helpers.ts`,
`ac2-mismatch`, `ac3-no-source`, `ac5-pin`, `lane.json`, `fixture/`); `scripts/rebuild.mjs`;
`crates/deep-logic/src/provenance.rs`'s judging of one item; `tests/standalone-locks.test.mjs`; the lane-file and
alone-reason readers in `scripts/lanes.mjs` and `scripts/lanes-lists.mjs`; `scripts/proof-change.mjs`'s criterion ID.

## The surfaces

932's ac2, ac3 and ac5 reach logic.provenance through two builds of `tests/acceptance/932/fixture/`, both in the
system's temporary folder, outside the checkout, where `.cargo/config.toml`'s `[patch]` doesn't reach:

- 932's `moduleOf`: `Cargo.toml`, `src/lib.rs`, `src/rules.rs` and `Cargo.lock` copied to a temp folder and built with
  rustup's 1.99.1 `cargo rustc --locked --release --target wasm32-unknown-unknown …` (932's `COMMAND`), offline. Every
  one of the three files calls it first.
- The runner job `scripts/rebuild.mjs` (ac2, ac5): the claim's commit untarred into a temp folder, `cargo fetch
  --locked`, then the same command.

`moduleOf` turns a failed build into a thrown `BLOCKED`, so it can't fail on an assertion. These tests run the same copy
and command themselves (`buildOutside`) and reuse 932's other helpers through `../932/helpers.ts` (`claimRepo`,
`runJob`, `lineFor`, `pieceOf`, `provenance`, `plantLine`, `logicBin`, …), so they read what 932's suite reads.

## Criterion → test

| Criterion | Test (`fixture-lock.test.ts`) | Passes when |
|---|---|---|
| `#4894.8507a082` `tests/acceptance/932/` ac2, ac3 and ac5 build the fixture crate outside the checkout with `--locked` and reach logic.provenance, with no `cannot update the lock file` BLOCKED | `the fixture crate copied outside the checkout … builds with rust@1.99.1's cargo rustc --locked …` | The clean crate and the crate with 932's planted line each build outside the checkout: no `cannot update the lock file`, exit 0, one module, and the two modules differ. |
| same | `the runner job scripts/rebuild.mjs builds the fixture … and logic.provenance compares it …` | `rebuild.mjs` on macos-arm64 answers `built` with no `cannot update the lock file` ask, its receipt's module is the clean module built outside the checkout, and logic.provenance on the planted module (932's ac2 case) is FAIL with a `hash_mismatch` naming the item, the planted hash and the rebuilt hash. |

A third test, `guard: …`, carries no criterion ID: the issue's Scope says the lock must still hold in the checkout, so
it runs `node --test tests/standalone-locks.test.mjs` and needs its check to have run with no line naming 932's fixture
(stale or unreadable). It doesn't need exit 0: at the base that file fails on other suites' stale locks
(`tests/acceptance/1858/probe`, `1859/probe`, `2700/probe`, `2700/probe-reached`), which are not this issue's. It
passes at the base and stays a guard against a fix that breaks the checkout's lock check for 932's fixture.

### Calls made here

- **ac3 has no test of its own.** Its lock-dependent step is `moduleOf(false)`, the clean build of test 1; what follows
  (logic.provenance on a sourceless program) reads no lock.
- **ac5's moved toolchain isn't rebuilt here.** Its first job run is test 2's job run under `rust@1.99.1`; the second
  run under `rust@1.99.0` asks for a toolchain, not the lock.
- **One host.** logic.provenance needs both hosts for PASS; Linux is the Docker lane of #1983, which ac2, ac3 and ac5
  don't need. A planted module's FAIL needs only this Mac's rebuild, and shows the verdict was reached on the rebuild.

## Planted twin

The before lane lays the change's test paths over the merge base, 932's fixture lock included, so the merge base runs
the change's lock and both tagged tests pass there. The wrong program is the issue's: a fixture lock that keeps a
`[[patch.unused]]` row, which cargo outside the checkout wants to drop. `twins/lock-keeps-patch-rows/lines.json`
finds the lock's one `[[package]]` / `name = "acceptance-932-rules"` / `version = "0.0.0"` block and adds the config's
`citationberg` patch row after it. It's kept as lines, not a whole `Cargo.lock`, so `tests/standalone-locks.test.mjs`
never reads it as a standalone lock. Checked by hand in a scratch copy of the checkout. With the lock cargo reads as
current outside the checkout (the base lock without its patch rows), all three tests pass. With the twin laid over
that lock, both tagged tests fail at their lock assertions (`fixture-lock.test.ts:46` and `:68`).

## Base run

`BASE-FAILURE.txt`: both `#4894.8507a082` tests fail on their lock assertions at the base, the guard passes.
