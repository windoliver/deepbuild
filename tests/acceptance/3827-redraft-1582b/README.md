# #3827's disputed channel cases, redraft b for #1582

Written blind at base `f982cff48a` from the brief, `tests/acceptance/3827/` (README, `helpers.ts`, `idle.test.ts`, `twins.json`, `twins/`, `lane.json`) and `packages/channels/{chat,email,paseo,text}/` as the base has them. Nothing of #1582's implementation was read.

## The dispute

`idle.test.ts` loads the 14 shipped packages, the four channels among them, and checks which processes an idle hub keeps: a channel holds a listening loop open, so its process must stay. Once #1582 moves the shipped channels to their real providers, what each channel's loop holds open is #1582's to prove on those providers, and these tests would read that rather than the supervisor's idle rule. This redraft keeps the five cases, their IDs, the 14 packages' counts and the expected processes, and loads the four channels' base code as packages of their own.

## How it runs

`helpers.ts` re-exports `../3827/helpers.ts` and replaces `CHANNELS` and `SHIPPED`: each channel is `channelPackage(name)` from `../65-redraft-1582b/channels.ts` (the base's `packages/channels/<name>/index.ts` byte for byte with its own `deepbuild.json`, `acceptance/1582b-channel-<name>`, same channel name and kind), named by its path relative to `packages/`, since the original's `openHub` and `idOf` take such names. The jobs and the sources are the original's shipped packages. The copies go once the file is done.

```
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/3827-redraft-1582b
```

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `idle.test.ts` C1 `#3827.a40dfadf`, after five idle minutes a process for each of the 6 holders and none for the 8 others | `idle.test.ts`, same title | none named |
| `idle.test.ts` C1, the reading lists every one of the 14 packages | `idle.test.ts`, same title | none named |
| `idle.test.ts` C5 `#3827.7ed4f5d1`, the summed footprint falls by what the 8 held | `idle.test.ts`, same title | none named |
| `idle.test.ts` C5, the footprint is a row of `benchmarks/budgets.json` | `idle.test.ts`, same title | none named |
| `idle.test.ts` C4 `#3827.00fa5c84` C6 `#3827.71ed2410`, a holder keeps its process over an hour | `idle.test.ts`, same title | `ends-a-feed-holder`, `drops-sleeping-registrations` (line twins, not run here) |

## Decisions

- The channel copies are made in `/tmp` and named relative to `packages/` (a run of `../` up to `/` and then the temp folder), because the original's helpers resolve a package as `join(REPO, 'packages', name)` and read its id from there.
- The criterion "a listening channel" stays the base's: each fixture channel registers the base's code and kind, so the supervisor sees the same holders as the original's.
- `ends-a-feed-holder` and `drops-sleeping-registrations` are line twins (source overlays through `scripts/proof-runs.mjs`), not `DEEP_HUB_PLANT` values, so `TWINS-RUN.txt` lists them as not run.
