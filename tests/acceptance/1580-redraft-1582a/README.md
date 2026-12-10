# Blind redraft a of #1580's cases that #1582 disputes

Written blind at base `f982cff48a`. I read:

- the redraft brief
- issues #1582, #1855 and #1580
- #1580's README, `helpers.ts`, `plan.test.ts`, `take-over.test.ts` and `words.test.ts`
- the fixture channels in `../65-redraft-1582a`
- `AGENTS.md`

I read no code of #1582's implementation.

## The dispute

#1580's `world` installs the shipped `packages/channels/paseo` and `packages/channels/chat` against #65's stand-in providers. At the base, both speak the stand-ins' made-up protocol, and paseo passes on the phone's signature as a device. #1582 moves them to real provider APIs and stops paseo being a device, so the phone's signed answers never reach the hub from these stand-ins. The plan hash, the revision and take-over checks that these cases read are hub behavior, which #1582 leaves unchanged.

## What the redraft changes

`helpers.ts` is #1580's `world`, including its `seed` and `newDevice`, which are not exported. It makes one change: each channel installs from `../65-redraft-1582a/fixtures/channels/<name>`, which is the base's package byte for byte with an `acceptance/` id. Its `cleanup` stops its own worlds' relays, then runs #1580's `cleanup`. The tests import everything else from `../1580/helpers.ts`.

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `plan.test.ts`: `#1580.c589397a` the phone's yes over the plan its card showed is refused naming plan_hash once the plan changed… | `plan.test.ts`, same title | the merge base before #1580, which accepts it. Named by the criterion, not a plant. |
| `take-over.test.ts`: `#1580.96c9855a` once the phone takes the card over, the app's answer from the copy it held before is refused naming the revision… | `take-over.test.ts`, same title | the merge base before #1580 |
| `words.test.ts`: `#1580.787b444a` the phone's signature over the chat card as it read before your account was linked is refused naming revision… | `words.test.ts`, same title | the merge base before #1580 |

None of these cases names a `DEEP_HUB_PLANT` or a planted package, so there is no twin to run. The wrong program they name is an older commit, which this redraft does not check out. Nothing here is a shipped channel's own provider behavior, so nothing is left to #1582.

## Wait ratchet

`node scripts/wait-ratchet.mjs` reports two new findings. Both are the `sleep(2000)` after a refusal, which I copied from the originals: one in `plan.test.ts` and one in `words.test.ts`. Their ceilings belong in `scripts/wait-ceilings.json`, which is outside this folder, so I did not set them.

## Run

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1580-redraft-1582a
```
