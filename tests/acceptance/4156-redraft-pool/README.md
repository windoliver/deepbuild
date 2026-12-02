# #4156's pool test, redrafted blind for a dispute on a race in its first draft

Redrafted blind at base `eda3e695e` from issue #4156 (its body and the owner's comment), the design section
`node scripts/design-section.mjs --issue 4156` prints, AGENTS.md, the first draft in `../4156` (its README,
`pool.test.ts`, `helpers.ts` and `fixtures/holder.rs`), the dispute as reported to this job, and, for the base's
reading only, `packages/hub/src/heavy.ts` (`unstartable`). No implementation of #4156, branch, PR or other worktree
was read. `../4156/pool.test.ts` is left as it is; this file replaces it once the owner swaps it in.

## The dispute

On the implementation (Node 24.22.3, Windows ARM64) the first draft's right-program test failed with `SyntaxError:
Unexpected end of JSON input` at `heldBy` (`pool.test.ts:25`), while its wrong-program test, which runs the same
scenario first, passed. `heldBy` read `<label>.held.json` as soon as it existed, polling on `setImmediate`, and
`fixtures/holder.rs` wrote it with `fs::write`, which creates the file before writing its bytes, so the test could read
it empty. That is a race in the test, not a reading of the criterion.

## Old test, new test, criterion

| | |
|---|---|
| Old test | `../4156/pool.test.ts` with `../4156/fixtures/holder.rs` |
| New test | `pool.test.ts` with `fixtures/holder.rs`, both in this folder |
| Criterion | AC2 `#4156.372873fb`: "On Windows, builds that deep leases run share one compile job pool", unchanged |
| Expected values | unchanged: both builds get one `--jobserver-auth=<name>` in MAKEFLAGS and CARGO_MAKEFLAGS, not `fifo:`, opening a named semaphore; the first takes a token past its own; together at most the pool's `-j<n>`, the hub told 8 cores |
| Surfaces | unchanged: `deep hub run`, two `deep lease -- <holder.exe>` at once, the holder's `OpenSemaphoreW` |
| Wrong program | unchanged: `DEEP_HUB_PLANT=jobserver-per-build` (#1016's plant), run only after the right program passes, else BLOCKED |
| Titles | unchanged, word for word |

## What changed

- `fixtures/holder.rs` writes its line to `<label>.held.part` and renames it to `<label>.held.json`, so the name the
  test waits for appears only with its whole line.
- `heldBy` also waits for a whole line (the file ends `}` and a newline) before it parses, so a holder that writes in
  place can't race it either. No fixed sleep: it polls until the line or the lease's end, bounded at 2 minutes.
- `heldBy` stops waiting when `deep lease` has ended with no line, and says so (`before deep lease ended`), in place of
  waiting out the 2 minutes; the message still quotes what `deep lease` said.
- The holder is built into `<world>/bin/holder.exe` by a `builtHolder` of this file, from this folder's fixture.
  `../4156/helpers.ts`'s `built` builds only `../4156/fixtures`, and its `tilde` writes the world's home `<world>/h` as
  `~`, which turned `<world>/holder.exe` into `~older.exe` in messages.
- Everything else (helpers, world, environment, cleanup) is `../4156/helpers.ts` and `../1355/helpers.ts`, as before.

## At the base

`BASE-FAILURE.txt`: the right-program test FAILs, the wrong-program test reads BLOCKED. On Node 24.22.3 the hub starts,
and the base's `deep lease` refuses to start the build itself: heavy.ts `unstartable` takes a command as a path only
when it holds `/`, and splits PATH on `:`, so a Windows path reads ENOENT. The first draft's README expected the base to
fail later, at "got no jobserver"; it fails earlier, at no build started, which is still a build that `deep lease`
runs sharing no pool. The test passes the holder's path as Windows writes it; it doesn't use forward slashes to get
past the base.

## How to run

As `../4156/README.md` says, with Node 24.22 or newer, `rustc` (the toolchain `rust-toolchain.toml` names, MSVC
linker) and git on PATH, and deep-hook built:

```sh
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4156-redraft-pool
node node_modules/typescript/bin/tsc -p tests/acceptance/4156-redraft-pool/tsconfig.json
```
