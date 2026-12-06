# Acceptance tests for #4274: logic.provenance as a deep_run requirement kind

Written blind from issue #4274, its parent #932, docs/canvas-primitives.md ("Check input: logic kinds", whose
`logic.provenance {}` reads "its claim's `repo` and `commit`") and the base commit, by a job that saw no implementation.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
colima start                             # once, if Docker is down: the Linux x86_64 host is #1983's container lane
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/4274 --no-file-parallelism --testTimeout=600000
```

A missing host fails `BLOCKED:`, never passes: a host other than macOS arm64, no rustup 1.99.1 toolchain, Docker
unreachable or no linux/amd64 image of `scripts/lane-x86.json`'s pin (ac1 only), or a runner job line `blocked`.

## The surface under test

Reused from #932 as the base has it: the fixture crate, read from `tests/acceptance/932/fixture` at run time; its
`source`; the planted line in rules.rs; `node scripts/rebuild.mjs` with `~/.deepbuild/rebuild-hosts.json`; deep-logic's
`provenance` call, whose `ask` for a program with no source is "#932's ask"; its planted `provenance_passes_sourceless`.
The fixture's committed `Cargo.lock` holds the repo's `[[patch.unused]]` rows (0168f0192), which `--locked` refuses
outside the repo's `.cargo/config.toml`; the claim's commit and this suite's builds take it without them, a lockfile with
only the crate, as #932's README describes it.

New, and named here because the issue leaves the names open:

- **The claim** in a `deep-show run` scenario: `claims: {<id>: {session, deliverables: [doc], requirements: [{id,
  check: {kind: "logic.provenance"}}], repo: <absolute path of the claim's git repository>, commit: <40 hex>}}`.
- **The verdict row** (`{"call": "verdict"}`'s `requirements[]` entry for that requirement): `result` is the check's
  verdict, and the row holds, anywhere inside it, exactly one object with the keys `verdict`, `failures`, `refusals`,
  `ask` and `differs`, as deep-logic's `provenance` call answers them (a failure is `{rule: "hash_mismatch", item,
  named, rebuilt}`). #932's ask appears in the row as that exact string.
- **The planted check** in deep_run: the scenario's `planted: "provenance_passes_sourceless"`, reaching the report as
  deep_run hands other module checks their planted program.
- `HOME` of `deep-show run` and of the runner job is the test's own, so both read the same `~/.deepbuild`.

## Criteria to tests

| ID | File | Tests |
|---|---|---|
| `#4274.35459032` | `ac1-pass-and-mismatch.test.ts` | the fixture rebuilt by the runner job on both hosts gets PASS in deep_run; the planted rules.rs module (the twin) FAILs with `hash_mismatch` naming the planted hash as `named` and the rebuilt clean hash as `rebuilt` |
| `#4274.b1c53e03` | `ac2-no-source.test.ts` | a program with no `source` is BLOCKED in deep_run, the row carrying #932's ask; `provenance_passes_sourceless` (the twin) fails that judgement, naming `rules` |

Not tested: the kit catalog's planted fixtures for `hash_mismatch`, `carried_receipt` and `old_key` (Scope, no
criterion).
