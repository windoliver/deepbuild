# Blind redraft a of #3827's `idle.test.ts`, which #1582 disputes

Written blind at base `f982cff48a`. I read:

- the redraft brief
- issues #1582, #1855 and #3827
- #3827's README, `helpers.ts`, `twins.json` and `idle.test.ts`
- the fixture channels in `../65-redraft-1582a`
- `AGENTS.md`

I read no code of #1582's implementation.

## The dispute

`idle.test.ts` installs the 14 shipped packages, the four channels among them, on one extension host through `host.install`, `host.check` and `host.load`. #1582 makes channel@1's kit replay each provider's recorded run. A shipped channel whose provider's run the kit doesn't hold fails at install, which makes the whole world BLOCKED. That happens before any idle reading. What these cases test is the idle rules, the footprint reading and the `benchmarks/budgets.json` row, and #1582 leaves those unchanged.

## What the redraft changes

The four channels are installed from `../65-redraft-1582a/fixtures/channels/<name>`. Each is the base's channel byte for byte, with an `acceptance/` id. `channelPackage` copies each one into one temp folder. #3827's `openHub` is reused unchanged: it takes a name under `packages/`, so the redraft passes the relative path from `packages/` to each copy. The 8 job packages and 2 source packages are the shipped ones, as in the original. Everything else comes from `../3827/helpers.ts`, and the titles are the original's.

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| C1 `#3827.a40dfadf`: after five idle minutes with no call a process is left for each of the 6 packages… | `idle.test.ts`, same title | none named |
| C1 `#3827.a40dfadf`: the reading at five idle minutes lists every one of the 14 packages… | `idle.test.ts`, same title | none named |
| C5 `#3827.7ed4f5d1`: the summed footprint… at ten idle minutes has fallen… | `idle.test.ts`, same title | none named |
| C5 `#3827.7ed4f5d1`: the summed footprint… is a row: a task of benchmarks/budgets.json carries this criterion | `idle.test.ts`, same title | none named |
| C4 C6 `#3827.00fa5c84` `#3827.71ed2410`: a package that holds a stream source or a listening channel open keeps its process over an hour with no call | `idle.test.ts`, same title | `ends-a-feed-holder`, `drops-sleeping-registrations` (from `twins.json`) |

## Not run

`ends-a-feed-holder` and `drops-sleeping-registrations` are `lines.json` source twins, not hub plants. Running them means editing source outside this folder, so they are recorded as not run. Nothing here is a shipped channel's own provider behavior, so nothing is left to #1582.

## Run

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/3827-redraft-1582a
```
