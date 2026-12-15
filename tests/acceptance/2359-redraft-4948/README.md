# #2359's dependency tests, redrafted blind for #4948

Redrafted blind at base `552df8a88` (origin/main).

Read for this draft:
- issues #4948 and #2359;
- `../2359/`, `../2359-redraft-3502/`, `../2359-redraft-4370/` and `../2359-redraft-4375/`, their tests and READMEs;
- the base `Cargo.lock`, `crates/deep-typeset/Cargo.lock` and their `Cargo.toml` files.

`node scripts/design-section.mjs --issue 2359` prints `BLOCKED` at the base (#2359 is closed), so the design sections
were read only as #2359 quotes them. Nothing about any implementation of #4948 was read.

#4378 retires typst and mitex from `crates/deep-typeset`. At the base its lock holds 27 packages, none of them
`citationberg`, `mitex-spec`, `quick-xml` or `rkyv`, and the root lock holds no `rsa`. The 4375 draft read a path that
no lock holds as "missing affected path" and could plant only on a path that exists. #2359's criterion is that no
locked path uses an affected release; a retired path meets it.

## Old test → new test → criterion

| Old (`2359-redraft-4375/dependencies.test.mjs`) | New (`dependencies.test.mjs`) | Criterion |
|---|---|---|
| locked rsa in every package of its lock | every rsa in the root lock is at least 0.10.0, and none locked passes | AC1 #2359.74e0b9bf |
| planted rsa@0.10.0-rc.18 fails with crate/advisory diagnostics | a planted rsa 0.10.0-rc.18 fails naming rsa and RUSTSEC-2023-0071 (a planted rsa 0.10.0 passes) | AC1 #2359.74e0b9bf |
| locked quick-xml on its affected path | quick-xml on every locked deep-typeset -> citationberg -> quick-xml path is at least 0.41.0, and a path the lock no longer holds passes | AC1 #2359.74e0b9bf |
| planted quick-xml@0.38.4 fails (needed the path in the lock) | a planted deep-typeset -> citationberg -> quick-xml 0.38.4 path fails naming quick-xml, RUSTSEC-2026-0194 and RUSTSEC-2026-0195; the whole path is planted into an in-memory copy of the lock (citationberg 0.7.0), and the same path at 0.41.0 passes | AC1 #2359.74e0b9bf |
| locked rkyv on its affected path | rkyv on every locked deep-typeset -> mitex-spec -> rkyv path is at least 0.8.17, and a path the lock no longer holds passes | AC1 #2359.74e0b9bf |
| planted rkyv@0.7.46 fails (needed the path in the lock) | a planted deep-typeset -> mitex-spec -> rkyv 0.7.46 path fails naming rkyv and RUSTSEC-2026-0235 (mitex-spec 0.2.7; the same path at 0.8.17 passes) | AC1 #2359.74e0b9bf |
| Cargo resolves offline and locked, with fixed versions on the resolved paths | Cargo resolves offline and locked, with fixed versions wherever the crates are on a resolved path | AC1 #2359.74e0b9bf |
| no stale ignores or RSA workaround | no audit or deny config ignores RUSTSEC-2026-0194, RUSTSEC-2026-0195, RUSTSEC-2026-0235 or the RSA advisory | AC3 #2359.4f887837 |
| (none) | a planted ignore of each advisory fails, and a commented one passes | AC3 #2359.4f887837 |

A path rule still needs its root: if `deep-typeset` is missing from the graph read, the rule fails `INVALID` instead of
passing on an empty read. The lock reader keeps 4375's rule for an edge with no source that two packages match (it
picks the package with no source, as Cargo does).

## Surface

- `Cargo.lock` and `crates/deep-typeset/Cargo.lock`.
- `cargo metadata --format-version 1 --locked --offline` in the root and in `crates/deep-typeset`.
- the audit and deny configs 4375 read (`.cargo/audit.toml`, `.cargo/deny.toml`, `audit.toml`, `deny.toml`,
  `.deny.toml`, `.config/deny.toml`).

No new surface.

## Run

```sh
node --test tests/acceptance/2359-redraft-4948/dependencies.test.mjs
```

Node built-ins and `cargo` on PATH. It writes no file. It needs no `lane.json`: it builds nothing, runs no binary of
its own, has no timing criterion and shares no state, and `cargo metadata --offline` reads only the locks and the
local registry index.

## Registration

```js
redrafted['tests/acceptance/2359-redraft-4375/dependencies.test.mjs'] = 'tests/acceptance/2359-redraft-4948/';
byHand.push('tests/acceptance/2359-redraft-4375/dependencies.test.mjs');
```

The lines of `scripts/lanes-lists.mjs` that point `tests/acceptance/2359/dependencies.test.mjs` and
`tests/acceptance/2359-redraft-3502/dependencies.test.mjs` at `'tests/acceptance/2359-redraft-4375/'`, and the
`['2359-redraft-4370/dependencies.test.mjs', '2359-redraft-4375']` row, change their target to
`2359-redraft-4948`. Their `byHand` lines stay.

## Base run (`BASE-RUN.txt`)

9 tests pass, exit 0, at `ad455664a` (base `552df8a88` plus this folder), with cargo on PATH. Both locked resolutions
succeed offline at the base, so the 4375 base failure (`crates/deep-typeset`'s locked `cargo metadata` exiting 101) no
longer occurs. No affected crate is on any locked or resolved path; each planted twin fails with one error naming the
crate and its advisories.

## A reviewer may revisit

- A path rule reads only paths through `citationberg` or `mitex-spec`, as #2359 names them. A quick-xml or rkyv that
  `deep-typeset` reaches some other way is not checked; at the base neither crate is in that lock.
- The rsa rule may be `no_counterpart`: the root lock holds no rsa, so it checks nothing today. It is kept, as 4375
  kept it, so a later dependency that brings back an rsa below 0.10.0 fails it.
- AC3's second half, #2298's advisory check, is not read here, as in every earlier draft.
