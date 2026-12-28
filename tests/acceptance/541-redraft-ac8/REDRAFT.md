# #541 criterion 8, blind redraft (ac8): the planted shaper fails this test, and `controls.agree` is #940's

**What changed.** Criterion 8 ended "…a planted shaper that ignores `outer` writes 56 for the first and fails
controls.agree's full-tilt speed (#940), naming the stick", tag `#541.75984d25`, held by
`tests/acceptance/541/ac08-outer.test.ts`. The owner moved the `controls.agree` clause to #940. It now reads:

> With `dead_zone` 0.2 and `outer` 0.9, a coarse stick whose raw x holds 0.9 writes 64, and one whose raw x holds 0.55
> writes 32; a planted shaper that ignores `outer` writes 56 for the first and fails, naming the stick

Its ID is `#541.e0eb18c0`: `#541.` and the first 8 hex digits of the SHA-256 of that text, trimmed, white space
collapsed (`criterionId` in `scripts/proof-change.mjs`), computed from the issue as it reads now. `criterion8` in
`helpers.ts` hashes the text the test quotes and throws when it isn't that ID. The frozen file stays as it is; this
folder stands in for it for the new text.

**Written blind** by a fresh run of the acceptance job, from the issue as it reads now, the design sections it links
(`docs/technical-design.md`, Control and input track; `docs/canvas-primitives.md`, Control, Seam and backend),
`AGENTS.md` (Proof), base commit `b78ab9d33` and the frozen first draft, read only (`README.md`, `helpers.ts`,
`fixtures.ts`, `ac08-outer.test.ts`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`); for form,
`tests/acceptance/2434-redraft-ac1/`, `laneLists` in `scripts/lanes-lists.mjs` and the reasons
`scripts/alone-lint.mjs` takes. I never read an implementation of #541, a pull request, a branch, another worktree, a
session or any commit after the base. The design is silent on `outer` at the base: every expected value is the issue's.

**What it keeps.** The first draft's first test, line for line in substance, as this folder's one test:

- The surface: `deep-input input`, one session at 60 frames a second, on the first draft's document (its `moves`
  control of kind `actions` with `sticks: {left: {dead_zone: 0.2, outer: 0.9}}`, read by the 60 Hz logic item
  `rules`), with `{op: "pad", stick: "left", value: [x, 0], t}` at 1 s and `{op: "advance", t}` at 2 s; the track's
  entries of `moves`, each value `{stick, x, y}`.
- The arithmetic, checked before the program is asked: (0.9 − 0.2) ÷ (0.9 − 0.2) = 1, round(64 × 1) = 64;
  (0.55 − 0.2) ÷ 0.7 = 0.5, 32; with `outer` ignored, (0.9 − 0.2) ÷ (1 − 0.2) = 0.875, 56.
- The demands: raw x 0.9 writes one entry (64, 0); raw x 0.55 writes one entry (32, 0).
- The message: each failure starts "the stick left" and shows what was written.

**What it leaves to #940.** The first draft's second test, `BLOCKED:` until `controls.agree` exists, is not here:
that clause is no longer this criterion's. Nothing in this folder reads the playtest extension or runs
`controls.agree`. "Fails, naming the stick" is now this test's own failure on the planted shaper.

`helpers.ts` imports nothing from `../541/`. It holds the ID check, the build of `deep-input` (copied out of `target/`
into a temporary folder, removed after the file), the document, the session's run and the reading of its entries, each
copied from the first draft's `helpers.ts` and `fixtures.ts`. No Rust toolchain is `BLOCKED:`, never a pass.

**The twin.** One, the implementer's to plant (`twins.json`: `{ "#541.e0eb18c0": ["shaper-ignores-outer"] }`, with
`twins/shaper-ignores-outer/lines.json`): `shaper-ignores-outer`, the rescale runs from the dead zone to 1 whatever
`outer` says. The test must fail on it with this line, the 0.55 reading's under it:

    the stick left, raw x 0.9: it writes the entry {control: moves, step 60, value {… "x":56 …}}, want one entry (64, 0)

**Run it**, from the checkout's root, under the throttle on a shared machine as the first draft's README says;
`lane.json` says how the folder runs (alone, `binary`; no file timed or slow):

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/541-redraft-ac8 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/541-redraft-ac8/tsconfig.json
rm -rf tests/acceptance/541-redraft-ac8/node_modules
```

**The base run** (`BASE-FAILURE.txt`): 1 of 1 fails at an assertion, after its arithmetic passes: `deep-input` refuses
a control of kind `actions` (`out_of_range` at `controls/moves/kind`). The type-check exits 0. The twin was not run.
