# Acceptance tests for #5518: two resources claiming one project UID are refused before the engine runs

Written first, blind, from issues #5518 and #5965, the design sections #5518 links (Blueprints, Engine export profile),
`AGENTS.md` and base commit `3849737f5f`. No implementation existed and none was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

| Criterion | Test |
|---|---|
| `#5518.9977fc02` two UIDs | `ac1-distinct-uids.test.ts`: PASS, and the package alone prints the first value from both scenes |
| `#5518.121219c8` one UID twice | `ac2-one-uid-twice.test.ts`: FAIL with no step, the UID and both owners in order, the checkout as it was, no package |
| `#5518.39387be4` order, old cache, correction | `ac3-order-and-cache.test.ts`: the same refusal with the files written in reverse, then PASS once the one declaration is corrected |

## The surface under test

It is #5965's, through that suite's helpers: the check `game.build` of `deepbuild/game-project`. The coordinator's brief
fixed the refusal: a FAIL whose message holds the UID as written and each owner by its path in the checkout, with a
receipt whose `steps` is `[]` and `package` is `null`.

These tests read the issue so:

- The owners, written down by hand in `projects.ts`, are `game/loot/first.tres` and `game/second.tres`. A walk that
  takes a folder's files before its subfolders meets them in the other order.
- The message that holds the UID names no other file of the project, so a scene that only refers to the UID isn't
  listed as an owner.
- Both resources hold a subresource with the ID `"1"`. Neither scene declares a UID of its own, so the only `uid=` in
  each is a reference.
- "An old editor cache outside the clean checkout" is the author's own copy of the project, with distinct UIDs, really
  imported by the pinned engine in the same temp home: its `.godot/` lies beside the checkout and the editor's per-user
  data in that home.

## How it runs

As #5965's suite does, with the same BLOCKED reading when the pinned engine isn't on the machine:

```sh
node scripts/throttle.mjs test --wait 120 -- npx vitest run tests/acceptance/5518 --testTimeout=1800000
```

## The fixtures against the engine

Each was run by the pinned engine itself at the base, without the extension. With two UIDs both steps exit 0 with no
error or warning, and the package alone prints `one 37 two 37`. With one UID twice both steps exit 0 with a warning and
no error line, and the package prints `one 23 two 23`, so only a check of its own sees the duplicate. Both UIDs are in
the engine's own spelling.
