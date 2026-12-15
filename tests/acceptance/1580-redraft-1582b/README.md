# #1580's disputed channel cases, redraft b for #1582

Written blind at base `f982cff48a` from the brief, `tests/acceptance/1580/` (README, `helpers.ts`, `plan.test.ts`, `take-over.test.ts`, `words.test.ts`, BASE-FAILURE.txt), the helpers it builds on (`../16`, `../34`, `../65`, `../65/redraft-1579`), `tests/acceptance/65/fixtures/providers.ts` and `packages/channels/{paseo,chat}/` as the base has them. Nothing of #1582's implementation was read.

## The dispute

AC1, AC3 and AC4 reach the phone through the shipped paseo and chat packages against #65's stand-in providers. Once #1582 moves those packages to their real providers, the tests fail on the channel's protocol rather than on what the phone signs. This redraft keeps each case's world, steps, IDs and expected refusals, and installs each channel's base code as a package of its own.

## How it runs

`helpers.ts` re-exports `../1580/helpers.ts` and replaces `world` and `cleanup`. The world is the original's, step for step (asks seeded through the real asks core with the same keys, a relay per channel, `channels.json`, the hub, the phone and the app paired), except that it installs `channelPackage(name)` from `../65-redraft-1582b/channels.ts`: the base's `packages/channels/<name>/index.ts` byte for byte with its own `deepbuild.json` (`acceptance/1582b-channel-<name>`), same channel name and kind. `restart`, `proposeAgain`, the signers and the readers are the original's.

```
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1580-redraft-1582b
```

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `plan.test.ts` AC1 `#1580.c589397a`, a yes over a changed plan is refused naming `plan_hash` | `plan.test.ts`, same title | none named; the merge base before #1580 counts the stale yes |
| `take-over.test.ts` AC3 `#1580.96c9855a`, the app's old copy refused naming the revision | `take-over.test.ts`, same title | none named |
| `words.test.ts` AC4 `#1580.787b444a`, a signature over changed words refused naming the revision | `words.test.ts`, same title | none named |

## Decisions

- The original's world is private to its helpers, so it is repeated here with only the install changed. The seed, the keys (`#1580 <question>`), the devices' names and the environment are the same.
- `view.test.ts` (AC2) already installs a planted package of its own and is not disputed; it is not copied.
- No case here names a planted wrong program, so there is no `TWINS-RUN.txt`.
- Where the originals sleep 2 s after a refusal before checking it counted for nothing, `countedWithin` waits up to those 2 s for an `ask.answered` or for the ask to leave Needs you, ending early if either comes; the same assertions follow.
- `tests/acceptance/1580/` has no lane entry of its own; the brief asks every redraft folder for an alone `lane.json`, so this one runs alone for the reason #65's does (`binary`: each test starts a hub).
