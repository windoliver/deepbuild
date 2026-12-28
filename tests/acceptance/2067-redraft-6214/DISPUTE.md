# Dispute (#2067 AC1, `2067-redraft-ac1/trunk.test.ts`)

This file is the work's, not the blind job's. It records why `../2067-redraft-ac1/trunk.test.ts` runs by hand only, `redrafted` to this folder in `scripts/lanes.mjs`. The old file is kept as written.

## The test and its failure

`2067-redraft-ac1/trunk.test.ts` (`#2067.97392e0a`) fails on main at a fixture premise, before any of AC1's assertions run:

```
fixture opens its PR without claiming closure: DeepBuild blocked this: the pull request says Part of #9, so list under that line what's left of task:item9, as its open items: R1 ("An expired token is rejected with 401")
```

- Spark run i6380h: at bare main `9d7cdc65d8`, and again with PR 6380 merged, 1 failed of 1.
- Spark run i2067ac1a: on main `d56098cc92`, 1 failed of 1, the same line.

## Why the test, not the hub

The design maps a claim to "Part of" with what's left (Done gate; `partOfGate`, #82). The rule was already in the hub at that test's base `1c4d1f0e2a`.

The fixture checks only that its stop was allowed, then commits, runs its preflight probes and opens `gh pr create … --body "Part of #9"`; it never waits for R1's PASS verdict, which this folder's fixture does. On main, R1 is still unproven when the PR opens, so the bare `Part of #9` is refused. The likely cause is that the stop now returns before its verdict is written, while at the test's base the verdict existed by then. That reading comes from the code; no run record traces it, and no commit is named for the change.

## How it was settled

The Dogfooding rule's two passing redrafts are not both met here, so the owner decided it.

- `release.test.ts` here, redrafted for another dispute on the same criterion, carries `#2067.97392e0a`'s trunk case (`AC1 trunk`), with develop, remote-main and remote-master beside it. Run i6380e: `proof before`, each caught by its twin at the assertion.
- A second blind redraft (commit `2264f76f2b`, folder `2067-redraft2-acf4`) passed 4 of 4 at base in run i2067ac1a, its twins caught. In run i2067ac1b, at load 37.6, its trunk test failed on deep-hook's late-hub denial ("spooled …, but its sync didn't finish within the hook's 50 ms"): all four of its files send `gh pr create` once and never resend on that denial, as this folder's fixture does. So it was not landed.

The owner chose to route the old test to this folder and drop the second redraft, answering "A" (2026-12-28 UTC).
