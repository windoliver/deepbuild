# #855 acceptance test, blind redraft: a release-marked coefficient file is read

Written blind at base commit `1a8197dbb` (#4631), from issue #855, its design section "The cost model" in
`docs/canvas-primitives.md`, `AGENTS.md` and the base source. The drafting job did not read the first draft's test
(`tests/acceptance/855/costs.test.ts`), its helpers or its fixtures, and saw no other branch. Nothing here edits or
deletes `tests/acceptance/855/`; a person approves the swap.

## The criterion

The half of #855's coefficient criterion that says a coefficient file from an optimized build is read: a file marked
with an optimized Cargo profile (`release`) is read by the cost model at startup (`deep-show run --costs <path>`), the
build starts, and its registry's costs are that file's terms; the committed `crates/deep-canvas/costs.json` is read the
same way. The other half, a debug-marked file refused naming its profile, is not redrafted here.

## Why a redraft

At the base, the seal refuses a coefficient file that prices a render pass at nothing (`seal_refused`, reason
`pass_priced_at_nothing`): a pass whose `ns_per_px` is at the floor of 0.0001 ns with no `ns_per_vertex`,
`ns_per_item` or `ns_per_pass`. A release-marked twin must therefore be a file the cost model accepts on every merit
but its profile. This draft's twin is the committed `costs.json` with every term tripled, so every pass keeps a time a
pixel above the floor and its `ns_per_pass`, and every operator's terms differ from the committed ones.

## What was read

- Issue #855: Scope, the four criteria and Proof.
- `docs/canvas-primitives.md`, "The cost model".
- `AGENTS.md` (Proof), `scripts/lanes-lists.mjs` and `scripts/lanes.mjs` (where `tests/acceptance/855/` is alone,
  reason binary), other suites' `lane.json`, `tests/acceptance/855/tsconfig.json`.
- At the base: `crates/deep-show/src/main.rs` (`start_args`, the startup that reads `--costs` and replies
  `costs_refused` or `seal_refused`, the scenario line), `crates/deep-show/src/costs.rs` (`coefficients`),
  `crates/deep-show/src/answer.rs` (the `run` reply), `crates/deep-show/src/frames.rs` (`registry_reply`, whose
  `costs` lists every operator's and pass's terms from the sealed coefficients), `crates/deep-canvas/src/cost.rs`
  (`Coefficients::read`, `Terms::to_json`, `priced_at_nothing`, `OPTIMIZED`), the seal's `pass_priced_at_nothing`
  check in `crates/deep-canvas/src/registry/mod.rs`, and `crates/deep-canvas/costs.json`.

## The surface under test

`release.test.ts` builds `deep-show` once (`cargo build --locked --bin deep-show`, default features) and copies it to a
temp folder. Each test starts it with a temp `HOME`, writes one scenario line
`{"evidence": <tmp>, "calls": [{"call": "registry"}]}` on stdin and reads the first line it prints. The build started
when that line is `{"ok": true, ...}`; the registry's costs are `replies[0].costs`, each operator's and pass's `terms`.
Each listed key's terms must equal that key's terms in the file read (zeros left out, as the registry leaves them out;
a key the file doesn't price lists none), and `text.shape`, `text.status` and `marks2d.frame`, the operators the issue
names, must be listed.

## Tests

- the planted file's twin marked release is read at startup: `deep-show run --costs` starts and its registry's costs
  are that file's terms
- the committed `crates/deep-canvas/costs.json` is read the same way: `deep-show run --costs` starts and its
  registry's costs are its terms
- the release twin's check fails on a cost model that ignores the `--costs` file (the real binary started without
  it, so it seals the committed coefficients): the check names `text.shape`'s terms as unlike the file's
- the release twin's check fails on a cost model that refuses every file (the real binary handed the file relabelled
  `dev`): the check says the build doesn't start, with `costs_refused`

## How it runs

Alone (`lane.json`, reason binary): it builds `deep-show` with cargo into this checkout's `target/` and starts the
full set's seal four times. From the checkout root:

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- npx vitest run tests/acceptance/855-redraft-4631 --testTimeout=600000
```

The base run is in `BASE-RUN.txt`. It is INCONCLUSIVE: under the shared machine's load the in-test build ran past
its hour, and no build grant came afterwards, so none of the four tests ran at the base.
