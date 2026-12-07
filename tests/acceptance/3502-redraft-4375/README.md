# #3502's pin judgement, redrafted blind for #4375

Redrafted blind at base `3a263e36f`. Read for this draft: #4375, #4703, #3502's criteria, and `../3502/common.mjs`
(`judgePin`) and `pin.test.mjs`.

`judgePin` requires one `gpui-kit` package and one `gpui-shell` package, both at the manifests' one rev. #4703 removes
`gpui-shell` from the lock, so the old judge fails after #4375.

This file copies `judgePin` and keeps almost all of it:
- the three trees;
- floor 0.3.13;
- `.cargo/config.toml`;
- the manifests' one rev;
- the upstream URL.

The only change is the toolkit part, which now asks for gpui-kit alone.

## Old test → new test → criterion

| Old | New (`pin.test.mjs`) | Criterion |
|---|---|---|
| `3502/pin.test.mjs` test 1 (`judgePin`) | the same judgement, for gpui-kit only | AC1 #3502.46a47d8c |
| none; the old folder planted nothing | planted twin: each plant below is refused by name, and the unplanted copy passes | AC1 #3502.46a47d8c |
| `3502/pin.test.mjs` test 2 (vendor-rebase check) | not redrafted, because it reads no retired surface | — |

The planted twin's three plants:
- a second gpui-kit commit;
- a forked gpui-kit URL;
- a tree left at 0.3.9.

`requireNewPin` in `build.test.mjs`, `rows.test.mjs` and `still.test.mjs` calls `judgePin`. For those files to keep
passing, `../3502/common.mjs` needs one change: `['gpui-kit', 'gpui-shell']` becomes `['gpui-kit']`. Those files read
the app and its display, not a retired surface, so this folder doesn't redraft them.

## Surface

These files are copied into a temp folder for the plants:
- `Cargo.lock`;
- the manifests;
- `.cargo/config.toml`;
- each vendored tree's `Cargo.toml`.

No new surface.

## Run

```sh
node --test tests/acceptance/3502-redraft-4375/pin.test.mjs
```

## Registration

```js
redrafted['tests/acceptance/3502/pin.test.mjs'] = 'tests/acceptance/3502-redraft-4375/';
byHand.push('tests/acceptance/3502/pin.test.mjs');
```

Make this swap only if the vendor-rebase test in `3502/pin.test.mjs` moves somewhere else first. Otherwise, run this
folder alongside the old one and leave `3502/pin.test.mjs` registered as it is.

## Base run

Both tests pass at the base. Its gpui-kit pin already holds.

## A reviewer may revisit

- Whether to edit `judgePin` in `../3502/common.mjs` instead of keeping a copy here.
