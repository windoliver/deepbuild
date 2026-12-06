# #338's fork check and Needs you kit, redrafted blind for #4375

Redrafted blind at base `3a263e36f`. Read: #4375, #4701-#4703, #338's criteria, `../338/validate.mjs` (`forkProblems`,
`UPSTREAM_CRATES`, `decisionProblems`, `preflightProblems`), `spike.test.mjs`, `validator.test.mjs` and
`docs/spikes/338/record.json`.

## Old test → new test → criterion

| Old | New | Criterion |
|---|---|---|
| Scope: gpui-kit and gpui-shell come from upstream at a commit, with no fork (`forkProblems`, `UPSTREAM_CRATES = [gpui-kit, gpui-shell]`) | `fork.test.mjs`. `Cargo.lock` holds one `gpui-kit`, from `git+https://github.com/longbridge/gpui-kit?rev=`, and no `gpui-shell` or `gpui-component`. No manifest has a `[patch]` table or a `path =` gpui/gpui-kit dependency. | #338 scope |
| — | `fork.test.mjs` planted twin, listed below | #338 scope |
| NEEDS_YOU: the fixture panel passes needs-you@1 (the record's sha256 and a named Rust test) | `needs-you.test.mjs`: `deep-replica --view-kit needs-you@1 crates/deep-app/panels/338-needs-you` prints `{"result":"pass"}` and exits 0 | #338.ed0f5115 |
| The planted cap20, drop-folded, list-superseded and hide-newest panels (sha256 and Rust test) | Each planted panel exits 1 and prints `{"result":"fail","names":"ask:…"}` | #338.ed0f5115 |
| Scope: the canvas is a component in gpui-shell's registry | `no_counterpart`, with no test. #4703 retires the registry the criterion names. #4702's catalog (`crates/deep-app/panel-catalog.json`) lists `Canvas`, `CanvasScene` and `DockArea`, but the criterion's subject is now history. | — |
| Scope: the registry fills every slot | `no_counterpart`, for the same reason | — |
| REPLICA, PARITY, headless command in preflight | Not redrafted. They read `cargo test -p deep-replica --test headless` and the record, and #4375 keeps both. | — |

The fork planted twin refuses each of these, naming it:
- a fork URL;
- a path dependency;
- a `[patch]` table;
- a left-over `gpui-component`.

The clean plant passes.

## Surface

`deep-replica --view-kit needs-you@1 <dir>`, a CLI the base already has. It prints one JSON line
`{result: "pass"|"fail", names?}` on stdout, and exits 0 on pass and 1 on fail. After #4375 it runs the panel in the
runtime inside the process. No new surface.

## Run

```sh
scripts/lease cargo build --locked -p deep-replica
node --test tests/acceptance/338-redraft-4375/fork.test.mjs tests/acceptance/338-redraft-4375/needs-you.test.mjs
```

## Registration

```js
redrafted['tests/acceptance/338/spike.test.mjs'] = 'tests/acceptance/338-redraft-4375/';
byHand.push('tests/acceptance/338/spike.test.mjs');
```

`lane.json` runs the folder alone and lists `needs-you.test.mjs` as slow, since it needs a built `deep-replica`.

## Base run

- `fork.test.mjs`: the real-lock test fails, because the base lock holds `gpui-shell` and `gpui-component`. The planted
  twin passes.
- `needs-you.test.mjs`: BLOCKED. There is no `target/debug/deep-replica`, and the leased build got no grant within 30
  minutes (`INCONCLUSIVE no grant`).

## A reviewer may revisit

- `validator.test.mjs` plants a lock that holds `gpui-shell` and checks `forkProblems` against it. It tests the old
  judge, not the tree, so it can stay or retire along with `spike.test.mjs`.
- The two `no_counterpart` registry criteria.
