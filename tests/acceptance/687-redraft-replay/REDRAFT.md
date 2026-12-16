# #687 AC14 blind redraft: a view-class `look` input appends no entry

`tests/acceptance/687/ac14-replay.test.ts` proves AC14 `#687.eff7bc99`: "Replaying the recorded input track, seeked or
played, gives the same evaluated data hash at every entry and the same physics step hashes as the live run". It sends
each entry of `track.json` as a live `input` call and then asserts
`expect(appended.length, 'each live input appends its entry').toBe(n)`, with `n` all 15 entries.

Written from issue #687, the design, `tests/acceptance/687/` and base `3362b4276` (plus the original suite, `11ecdf9e0`).
It never saw an implementation of #687.

## The dispute, upheld

The same suite's `README.md` requires `look` to be "a `class: 'view'` choice with a `default`", and
`ac13-film-audit.test.ts` asserts `look['class'] === 'view'`. The track holds `look night` then `look paper`. A view-class
control changes session state only and never the input track, so on a right program the 13 document-class inputs append
one entry each and the two `look` inputs append none. The original then fails a right program at
`expected 13 to be 15`, before it reaches the hashes the criterion names.

The design lines it rests on, `docs/canvas-primitives.md`:

- State classes (line 65): "**Session state** belongs to one viewer and never enters a document or the record: … chosen
  variants".
- Control semantics (line 6422): "A stage jumps to its own shot and highlight and sets its values, while view and viewer
  controls change session state only." "… picks that option or stage, as one entry when the control's class is
  document". "A choice with a `variant` set applies the option picked: in class view as the viewer's session choice,
  which never edits the document, and in class document from the input track".
- Issue #687: "A Paper and a Night look are a view-class choice".

The base agrees: `crates/deep-show/src/played.rs` `class_of` reads a control's own `class`, else `view` for a choice
naming a `variant`, else `document`; `enter_quiet` appends an entry only in its `"document"` arm and writes
`session_state[doc].view[control]` in its `"view"` arm, returning no entry; `crates/deep-show/src/input.rs` answers
`"appended": entry.into_iter().collect()`, so a view-class input answers `appended: []`.

## What changed, and nothing else

| | Original | Redraft |
|---|---|---|
| Live inputs | the count of all appended entries equals the 15 inputs | each input is judged by its control's class in the delivered piece (`controls[c].class`, else `view` for a choice naming a `variant`, else `document`): a document-class input appends exactly one entry with its control and value, a view-class one appends none |
| Step hashes, data hashes, determinism | as written | copied unchanged: the replay bake's step hashes equal the live bake's; at every entry the live session's data hash equals the replay's sought by `eval` with the track, and `determinism` played equals sought equals that `eval` |
| Titles | `AC14 #687.eff7bc99` describe and test titles | the same, word for word |
| Helpers | `./helpers.ts` | `../687/helpers.ts`, by import; nothing in `tests/acceptance/687/` is copied or edited |

The original's `ac14-replay.test.ts` stays in `tests/acceptance/687/`; this file replaces it as AC14's proof.

## Criteria → test → planted twin

| AC | Test (after `AC14 #687.eff7bc99`) | Fails on the wrong program |
|---|---|---|
| 14 `#687.eff7bc99` | at every entry the replay's evaluated data hash equals the live session's, played and sought, and its step hashes equal the live bake's | state that isn't on the track (a live data hash or step hash the replay doesn't reproduce); a document-class input that appends no entry, more than one, or one of another control or value; a view-class `look` input that writes the input track |

No planted value for these exists at the base (the lesson itself doesn't), so the twins are not run here. A twin for the
changed assertion is a `deep-show` whose `enter_quiet` sends `look` through its `"document"` arm: its `look` inputs answer
one entry each and the test fails naming `look`, "a view-class control, appends". The original's twin, state off the
track, fails the unchanged hash comparisons.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:/opt/homebrew/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node node_modules/typescript/bin/tsc -p tests/acceptance/687-redraft-replay/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/687-redraft-replay \
  --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 ac14-replay.test.ts
```

As the original: `beforeAll` builds `deep-show` with `cargo build --locked --bin deep-show --no-default-features
--features full`, honoring `CARGO_TARGET_DIR`; without cargo it fails `BLOCKED:`. `lane.json` says it runs alone. Remove
Vitest's cache in `tests/acceptance/687-redraft-replay/node_modules/.vite` after a run.

## Runs

At base `3362b4276` plus the original suite (`11ecdf9e0`), on a Mac17,10 (Apple M5 Max, a reference Mac) shared with other
sessions, its one-minute load about 8 at the end. rustc 1.99.1, vitest 5.0.5, node 26.14.0. Run directly, not through the
throttle; `node_modules` was a symlink to another checkout's, removed before commit.

- `tsc -p tests/acceptance/687-redraft-replay/tsconfig.json`: clean, exit 0.
- `vitest run --root tests/acceptance/687-redraft-replay --no-file-parallelism ac14-replay.test.ts`: 1 test, 1 failed,
  5,314 s in all, nearly all of it `beforeAll`'s cold `cargo build` of `deep-show` in this worktree's fresh `target/`. It
  fails at the fixture's first assertion, as the original does at the base: the base has no
  `packs/examples/lessons/energy-stores/piece.json`. It never reached `deep-show`, so the changed assertion is unproven
  here. `BASE-FAILURE.txt` holds the failure.
