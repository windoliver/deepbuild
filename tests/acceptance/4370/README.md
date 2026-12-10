# Acceptance tests for #4370: AC1 (root Cargo.lock size and single versions) and AC2 (deep-typeset in its own workspace)

Written blind at base commit `39ad482f9` from the issue's text, its design link (`node scripts/design-section.mjs
--issue 4370`: technical design, Numbers version 0 has to hold) and the base. The drafting job saw no implementation.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.
Only AC1 and AC2 are drafted here; AC3 to AC5 are not.

## What was read

- The issue's criteria, scope and proof line, as the brief quoted them.
- At the base, for surfaces only: root `Cargo.toml` (`[workspace] members`) and `Cargo.lock`, `crates/deep-typeset/`,
  `scripts/typeset-wasm.mjs` (the typeset job's build step), `packages/jobs/typeset/tool/typeset.mjs` (the exports it
  calls), `tests/acceptance/220/README.md` (how #220's suite runs), `docs/parallel-proof.md` (a suite's own lane file).

## Criteria and tests

| Criterion | ID | File | Test |
|---|---|---|---|
| AC1 | `#4370.9f40e638` | `lockfile.test.mjs` | `root Cargo.lock holds at most 980 packages`: counts the `[[package]]` blocks of root `Cargo.lock` |
| AC1 | `#4370.9f40e638` | `lockfile.test.mjs` | `root Cargo.lock holds one version each of vello_cpu, vello_common, glam, png, zune-jpeg and gif`: each named crate has exactly one version, and none has gone missing |
| AC1 | `#4370.9f40e638` | `lockfile.test.mjs` | `the duplicate check refuses root Cargo.lock with one version each and a second glam planted, naming only glam`: the planted twin |
| AC2 | `#4370.5a89ee7d` | `workspace.test.mjs` | `crates/deep-typeset is a standalone workspace with its own Cargo.lock, out of the root workspace`: `cargo locate-project --workspace` in the crate answers the crate's own `Cargo.toml`, `crates/deep-typeset/Cargo.lock` exists, and `cargo metadata --no-deps` at the root lists no `deep-typeset` |
| AC2 | `#4370.5a89ee7d` | `workspace.test.mjs` | `the typeset job's build step builds deep-typeset from its standalone workspace into the job tool's typeset.wasm`: runs `node scripts/typeset-wasm.mjs`, checks that it exits 0, writes `packages/jobs/typeset/tool/typeset.wasm`, and that the module exports `memory`, `deep_typeset_alloc`, `deep_typeset_font`, `deep_typeset_call` and `deep_typeset_free`. It puts the committed `typeset.wasm` back afterwards |

**The planted twin (AC1).** The criterion's own words are "a check fails if a second version of any of those re-enters
root `Cargo.lock`". The third test takes the real lockfile text, keeps one version of each named crate, and confirms the
check reports nothing. It then adds a second `glam` `[[package]]` block and requires the check to report exactly
`glam`. A check that ignored a crate, or reported every crate, fails it. The test passes at the base, as it should.

**"Passes its entire acceptance suite (#220) unchanged" (AC2).** No test here wraps or copies #220. That half of the
criterion is proven by running #220's suite itself, unedited, on the change, after the build step has rebuilt
`typeset.wasm` from the standalone workspace:

```
node scripts/typeset-wasm.mjs
NO_COLOR=1 npx vitest run --root tests/acceptance/220 --testTimeout=600000 --no-file-parallelism
```

The implementer attaches that run's output as evidence, together with `git diff <merge-base> -- tests/acceptance/220`
showing it empty.

## Run them

From the repo root, with the pinned toolchain's `cargo` on `PATH` and the `wasm32-unknown-unknown` target installed:

```
node --test tests/acceptance/4370/lockfile.test.mjs
node --test tests/acceptance/4370/workspace.test.mjs
```

`lockfile.test.mjs` only reads `Cargo.lock` and takes milliseconds. `workspace.test.mjs` runs `cargo` from the checkout.
Its build test compiles typst for wasm32 in release, and a cold build can take 10 minutes or more, so it has a
45-minute timeout and is listed as slow in `lane.json`. The folder runs alone because that test rewrites
`packages/jobs/typeset/tool/typeset.wasm`, which #220's suite loads.

## On the base

See `BASE-FAILURE.txt`. Every criterion test fails at its assertion. The lockfile holds 1,310 packages, and each named
crate has two to four versions. Cargo places `crates/deep-typeset` in the root workspace. The build test stops at its
first assertion, so no cargo build ran on the base. The twin test passes.

## Readings where the issue leaves a choice

- "from 1,287 to <= 980": the test holds the absolute limit, at most 980 `[[package]]` entries, because the base already
  holds 1,310 and not 1,287. The 300-package drop follows from that limit, so the test does not check it separately.
- "eliminates duplicate ... versions": each named crate has exactly one version in root `Cargo.lock`. A crate removed
  altogether also fails, because "eliminates duplicates" means one version is left, not none.
- "standalone workspace": cargo itself must resolve `crates/deep-typeset` to its own workspace root. A `[workspace]` line
  that cargo still nests under the root would not count.
- "builds": built the way the typeset job's tool is built, through its build step `node scripts/typeset-wasm.mjs`, for
  wasm32-unknown-unknown.
