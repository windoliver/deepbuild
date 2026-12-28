# Evidence for #3224: `document.changes`, an edit asked for in words held to the items it names

Taken on November 30 and December 1, 2026 on a reference Mac (Mac17,10, arm64, 18 cores) shared with other sessions. The one-minute load was 30 to 65 through every run below and the thermal state was "fair", so no timing here is a budget result.

The base is `eebfcf019`. Main was merged in at `6f374693a`, `4e9963fe9` and `a9f7667a9`; each time only the ADR list or the comment ceilings conflicted, and this change's ADR page now takes 0050. The frozen suite, the integration tests and the pictures ran on the last merge, at `97d6a701c`, and on the one before, at `7a1b3d006`, where the pictures came out the same bytes; deep-canvas's unit tests on the one before, at `b77150997`; deep-show's unit tests, clippy and the mutants on `4e9963fe9`. None of the later merges changed a file of this change.

## The blind suite

`tests/acceptance/3224/` was written by a separate job from the issue, the design and the base, with the prompt in `acceptance-draft-prompt.md`. Its files are held by hash in `acceptance.sha256`, taken at 20:18:51, and all 15 still match.

- **On the base:** all seven tests fail at their own assertion, on a row that is BLOCKED `module_missing` (`tests/acceptance/3224/BASE-FAILURE.txt`, the job's own run).
- **What the job could see.** It was told to read the issue, the design, the issue texts it names and the base checkout, and nothing else. It reports three reads outside those by mistake: the scratch folder's build script, the names in `~/.deepbuild` and a process listing. None holds any of the change.
- **The order.** The job's test files were complete at 19:24 and it then waited for the base build, ran its suite on the base and corrected its own fixtures until 20:18. The change's first file was written at 20:08, in another worktree the job was told not to read. So the suite was not finished before the work began, though the job never saw the work.

## On the change

| Criterion | Test | At the base | On the change |
|---|---|---|---|
| `#3224.f73b817c` the door, the lowered window, the fix | `ac1-door.test.ts` | fails | passes |
| `#3224.39754967` the material 12 walls name | `ac2-material.test.ts` | fails | passes |
| `#3224.c6133bf9` a driver on `lamp` reads the door | `ac3-driver.test.ts` | fails | passes |
| `#3224.6f766a21` the same content written another way | `ac4-twin.test.ts` | fails | passes |
| `#3224.8a59e92a` a removal, and a created `door_handle` | `ac5-removed-created.test.ts` | fails | passes |
| `#3224.5e138a09` a base the history lost, an edited bound | `ac6-history-bound.test.ts` | fails | passes |
| `#3224.0a5393b3` the budget | `ac7-budget.test.ts` | fails | its row passes; the timing reads INCONCLUSIVE |

`suite-on-the-change.txt` is each file's output, run once, one file at a time, at 10:30 on December 1 under a build grant, on `97d6a701c`. Criteria 1, 2 and 4 each hold their planted check to the same judgements and show it failing.

**Criterion 7's timing is set aside by the owner.** Its test reads the row first: PASS, 1 changed and 9,999 unchanged, with `timing.check_ms`. It then refuses to judge the time: on the last run the thermal state was nominal and the load 18.4 on 18 cores, one run earlier thermal state "fair". No release build was made. `budget-reading-debug-build.json` is one reading outside the suite, on the unoptimized debug build at a load of 35 to 36: 37.7 ms for the first run, then 11.6, 26.4 and 15.3 ms over three fresh processes, against the 50 ms the criterion gives a release build. It is a reading, never a budget result.

## The house fixture's results

`house-results.json` holds each row as `deep-show run` returned it on the suite's own fixtures, with `unchanged` shown as a count: the door alone; the door with `window_2` lowered, with its issue and its fix; the fix applied, whose revision hashes as the door-only one; the darkened material; the reordered twin, where `deep_show`'s own reply lists two IDs as changed and the check lists none; the rug removed; `door_handle` created under both `created` values; the turned door with a driver on `lamp`; a bound marked `by: "agent"`; and a `since` no revision carries.

## Review fixes, and the tests that hold them

Two gaps the first round of this pull request left open are closed:

- **Another writer's entries outside `items`.** In a `deep_show` document that several layers write, the row now reads the owners #96 holds of it, brought up to its newest revision, so another session's marker is never read as the working agent's.
- **A fix for a field no patch op sets** (`kind`, `modifiers`, a `material` the item lacked) is now a `delete` and a `create` of the item as it was, in one patch, where the first round gave text.

`crates/deep-show/tests/document_changes.rs` holds both through `deep-show run`: a second session's marker changes and the working agent's requirement still passes; a rug given a material outside the bound fails, its fix applies, and the revision hashes as the door-only one. `new-tests-on-the-earlier-code.txt` is the same two tests on the first round's row and reader: both fail, the first with `beta_cue` named as changed, the second with no fix as patch ops.

## Pictures

`pictures/` holds deep-show's render-back of the house at each step of criterion 1, from a back camera that sees `window_2` and a front camera that sees the door, at 960 × 720. Render-back is the canvas core's own renderer, run offscreen on this Mac's GPU; these are not screenshots of the app's window. For the pictures each document adds a camera and two suns, so it holds 43 entries; the check's rows in `pictures/record.json` are from those same documents.

- `sheet.png`: all of it on one page, with each step's rows quoted in a strip outside its picture.
- `steps.mp4`: the same steps in order, 17.6 s.
- `back-since.png`, `back-revision.png`, `back-fixed.png`, and the same three from the front.
- `back-diff-revision.png`: the pixels that differ between since and the agent's revision, in red: 2,131, all on `window_2`'s top and bottom edges. `back-diff-fixed.png`: since against the fixed revision, 0 pixels.
- `zoom-pair.png`: the same 240 px square around `window_2` in both, at 2×.

What they show, checked by eye and by hash: the door is oak at since and red after, and stays red after the fix (`front-revision.png` and `front-fixed.png` are the same bytes); `window_2` is 0.04 m lower in the agent's revision, and after the fix the back picture is the same bytes as at since. `deep_show` presents the agent's revision with no error; the check fails it naming `window_2` at `items/window_2/at/pos/1`, its fix applies, and the check then passes with `changed: [door]`.

## Unit tests and mutants

`unit-tests.txt`: `cargo test -p deep-canvas --lib` passes, 376 tests, seven of them the reader's; the two integration tests pass; `cargo test -p deep-show --bin deep-show` passes, 68 tests, the paths listing among them.

`mutants.json`: seven mutants of the reader and three of the row, each a wrong line put in by hand and taken out after. All ten are killed: the reader's by its unit tests, the row's by the frozen suite's criterion 6 and by the integration test above.

## Lints and generated lists

- **Pass:** `cargo clippy --all-targets --no-deps -- -D warnings` on deep-canvas and on deep-show; `cargo test -p deep-show --bin deep-show`, 68 tests, the paths listing among them; `proof.mjs guard`; `rustfmt --check` on the files the change adds and edits; `canvas-skill.mjs --check`; `kit-ledger.mjs` (22 modules at the tree's digests); `canvas-closures.mjs closures` and `paths`; `doc-ceilings`, `glossary-lint`, `design-links`, `plant-lint`, `loads-lint`, `reading-rule`, `unread-exports` and `repo-rules`; `comment-ratchet`, after the ceiling of `crates/deep-canvas/src/registry/mod.rs` dropped by one.
- **Fail on main's own files, none of the change's:** `canvas-skill.mjs --check` (the skill's line 3, which main's generator now writes otherwise; the change's one line, the kind's name, is in the skill), `kit-ledger.mjs` (the logic module's digest), `repo-rules.mjs` (`licenses` on opuscule, `player-shaders`, `physics-build`); `size-ratchet` (seven files), `twins-lint` (suites 992 and 995-sweep-2047), `alone-lint` (`164-oracle`), `canvas-lint` (three findings), and `canvas-closures.mjs drift` (`card@1`), which fails the same way on the base.

## Not run

- Criterion 7's timed path: no release build, no five readings. Set aside by the owner as a load-bound blocker.
- The proof lanes `before` and `trace` (`scripts/proof.mjs`), which rebuild each twin in a cold copy; `guard` passes. `scripts/affected.mjs` and the release preflight.
- Linux, and any machine but this one.
