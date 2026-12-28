# Dispute under #460: four tests of this folder, retired

This file belongs to the work, not the blind job. No file of this folder was edited.

## The tests

Each of these runs the oracle lane on the shipped white room (with `twins.test.ts`, on all seven scene fixtures) in a fresh world. That world has a temporary HOME.

| File | Test | Criterion |
|---|---|---|
| `twins.test.ts` | each own run passes while every twin fails | `#459.fe53bb18` |
| `reference.test.ts` | a reproducing CPU reference counts: its white-room comparisons pass | `#459.c07210fc` |
| `reference.test.ts` | a planted reference that copies ours reads a reading, never PASS | `#459.c07210fc` |
| `qualification.test.ts` | the white room reads a reading while unqualified, then PASS once qualified | `#459.3ee74a7a` |

## Why #460 contradicts them

**Frame twins.** #460's third criterion (`#460.3601ec2d`) gives white-room five planted twins that edit the frame: `{name, frame}`, with no document path. `twins.test.ts` requires every twin to be `{name, path, value}`.

**The FLIP check before use.** #460's eighth criterion (`#460.6de900ca`) judges a perceptual fixture's final frame only once deep-oracle has reproduced the mean FLIP's own test expects. It does this on FLIP's reference pair, which is read from the fetch cache, `~/.deepbuild/fetched`. A fresh HOME has no cache, so the row reads `BLOCKED` with `flip_check` and its fetch ask, never PASS (invariant 2).

**The first baseline.** With the cache warm, a perceptual fixture's first run reads `BLOCKED no_baseline` and raises one ask until you decide its baseline. That follows from #460's fifth and ninth criteria (`#460.18317793`, `#460.0c979c83`) and invariant 2.

## The run on #460's change

This run used PR #5495's branch, merged with main 7fe43323b4, on 2026-12-11, under one test grant:

```
twins.test.ts          FAIL  parity/oracle/white-room.scene's twin {"name":"crush-darkest-tenth","frame":"crush_darkest_tenth"} names a fault: expected false to be true
reference.test.ts      FAIL  {"fixture":"parity/oracle/white-room.scene","verdict":"BLOCKED","reason":"flip_check: flip_images: ~/.deepbuild/fetched/flip/330a18fa…/images/reference.png isn't in the fetch cache; unblock: DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch", …}
reference.test.ts      FAIL  (copies ours) the same BLOCKED flip_check row, where the test requires INCONCLUSIVE
qualification.test.ts  FAIL  parity/oracle/white-room.scene isn't an INCONCLUSIVE reading: the same BLOCKED flip_check row
qualification.test.ts  PASS  the planted lane that scores the white room without the light fixtures fails the check, naming the white room
```

## The ruling

On PR #5495 (2026-12-11), the owner ruled to retire #459's assertion that a perceptual fixture's first oracle run in a fresh world reads PASS.

- **Three tests carry that assertion:** `twins.test.ts`, the first `reference.test.ts` test and the first `qualification.test.ts` test. They are listed `retired` in `known-failures/acceptance-459.json` under that ruling.
- **The copies-ours `reference.test.ts` test** fails only on the FLIP check in a fresh HOME. Its white room still reads never PASS. Its entry is approved by the merge of the PR that adds it.
- **The retired tests still run,** so a run of each reads LISTED.

No blind redraft replaces them. On the work, white-room's twins and guards are covered by `tests/acceptance/460/guards.test.ts`, and the first-baseline ask by `tests/acceptance/460/first-ask.test.ts`.
