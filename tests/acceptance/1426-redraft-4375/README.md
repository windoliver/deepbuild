# #1426's carried-patch table judge, redrafted blind for #4375

Redrafted blind at base `3a263e36f`. Read: #4375, #4703 and #1426's criteria; `../1426/added/trees-judge.mjs`,
`trees.test.mjs` and `common.mjs`; and `vendor/gpui-pre-apple/upstream/README.md`.

The planted-tree judges (`judgeQuickjs`, `judgeLane`, `judgeEveryTree`) build a synthetic `quickjs-jit-runtime` in a temp
repo. They don't depend on the real vendor tree, so they stay as they are. Only `judgeRealQuickjs` reads the real tree.
It needs a real row that lists `vendor/quickjs-jit-runtime/src/lib.rs`, and #4703 removes that folder.

## Old test → new test → criterion

| Old | New (`tree.test.mjs`) | Criterion |
|---|---|---|
| `judgeRealQuickjs`: a real row lists `vendor/quickjs-jit-runtime/src/lib.rs` | Every file under `vendor/` that carries the `DeepBuild patch (#n)` mark has a row. Every file a row lists exists. No row lists a path under `vendor/quickjs-jit-runtime/` or `vendor/quickjs-jit-stdlib/`. | #1426.ed3ed529 |
| — | Planted: a marked file with no row is refused, naming the file. So is a row left naming `vendor/quickjs-jit-runtime/src/lib.rs`. The clean plant passes. | #1426.ed3ed529 |

## Surface

- The table under `## Carried patches` in `vendor/gpui-pre-apple/upstream/README.md`: the backticked paths in its
  Files column.
- `git grep -lE 'DeepBuild patch \((windoliver/deepbuild)?#[0-9]+\)' -- vendor`.

No new surface.

## Run

```sh
node --test tests/acceptance/1426-redraft-4375/tree.test.mjs
```

## Registration

No lane registers #1426 today. The `judgeRealQuickjs` test in `tests/acceptance/1426/added/trees.test.mjs` is the one to
retire. The file's other tests stay. Either delete that one test, or, if the whole file moves:

```js
redrafted['tests/acceptance/1426/added/trees.test.mjs'] = 'tests/acceptance/1426-redraft-4375/';
```

## Base run

The real-tree test fails at the base. It names the rows that list quickjs-jit files:
- the #2359 RSA row;
- the #358 panel host switch row;
- the quickjs-jit-runtime part of the #3673 clippy row.

#4375 removes these rows along with the folders. The planted twin passes.

## A reviewer may revisit

- The #3673 row also lists `vendor/mitex-spec/Cargo.toml`. The implementer edits that row and doesn't delete it.
