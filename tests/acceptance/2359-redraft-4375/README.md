# #2359's dependency tests, redrafted blind for #4375

Redrafted blind at base `3a263e36f` (from origin/main `a5b319ce2`).

Read for this draft:
- issue #4375 and its Amendments, and issues #4701-#4703;
- #2359's criteria;
- `../2359-redraft-4370/dependencies.test.mjs` and its README;
- the base `Cargo.lock`.

#4375 retires the quickjs-jit crates. At the base, rsa 0.10.0's only dependent is `quickjs-jit-stdlib`. After #4375, the
old rsa rule's paths (`deep-app → gpui-shell → … → rsa` and `deep-panel-host → …`) no longer exist. The 4370 draft
would then fail rsa with "missing affected path", whatever rsa the lock holds.

## Old test → new test → criterion

| Old (2359, 2359-redraft-3502, 2359-redraft-4370) | New (`dependencies.test.mjs`) | Criterion |
|---|---|---|
| locked rsa on its affected path | locked rsa in every package of its lock: every `rsa` package in the root lock is ≥ 0.10.0. If no rsa is locked, the test passes. | AC1 #2359.74e0b9bf |
| planted rsa@0.10.0-rc.18 fails with crate/advisory diagnostics | same, planting an `rsa 0.10.0-rc.18` package with no path | AC1 #2359.74e0b9bf |
| locked/planted quick-xml, rkyv | unchanged | AC1 #2359.74e0b9bf |
| Cargo resolves offline and locked, with fixed versions on the resolved paths | unchanged, except rsa is read in every package, not on a path | AC1 #2359.74e0b9bf |
| no stale ignores or RSA workaround | unchanged | AC3 #2359.4f887837 |

One change to the lock reader isn't a criterion. A lock edge can name `name version` with no source while two packages
match. The base has this for `naga 30.0.1`: one path package and one registry package. Such an edge now resolves to the
package with no source, as Cargo resolves it. Without this, every lock test failed at the base on
`deep-canvas-effects -> naga`.

## Surface

- `Cargo.lock` and `crates/deep-typeset/Cargo.lock`.
- `cargo metadata --locked --offline` in each workspace.

No new surface.

## Run

```sh
node --test tests/acceptance/2359-redraft-4375/dependencies.test.mjs
```

Node built-ins and `cargo` on PATH. It writes no file.

## Registration

```js
redrafted['tests/acceptance/2359-redraft-4370/dependencies.test.mjs'] = 'tests/acceptance/2359-redraft-4375/';
byHand.push('tests/acceptance/2359-redraft-4370/dependencies.test.mjs');
```

Lines 799 and 801 of `scripts/lanes-lists.mjs` change their target from `'tests/acceptance/2359-redraft-4370/'` to
`'tests/acceptance/2359-redraft-4375/'`. Their `byHand` lines stay.

The #2359 RSA row of `vendor/gpui-pre-apple/upstream/README.md` names `tests/acceptance/2359/dependencies.test.mjs` in
its Test cell. That row goes with `vendor/quickjs-jit-stdlib`.

## Base run (`BASE-FAILURE.txt`)

7 tests pass and 1 fails. The resolver test fails because `crates/deep-typeset`'s locked `cargo metadata` exits 101 at
the base ("cannot update the lock file … because --locked was passed"). The 4370 draft hits the same failure, so it is
main's.

## A reviewer may revisit

- Whether to drop the rsa rule as `no_counterpart`. After #4375 the lock may hold no rsa, and then the rule checks
  nothing. It is kept because a later dependency that brings back an rsa below 0.10.0 still fails it.
