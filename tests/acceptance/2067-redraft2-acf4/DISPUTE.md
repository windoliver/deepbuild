# Dispute (#2067 AC1, `2067-redraft-ac1/trunk.test.ts`)

This redraft stands in for `../2067-redraft-ac1/trunk.test.ts`. This file is the work's, not the blind job's. The blind job wrote the rest of the folder from issue #2067, the design and base `9d6e8b1d14` only, and never saw this dispute.

## The test and its failure

`2067-redraft-ac1/trunk.test.ts` (`#2067.97392e0a`) fails on main at a fixture premise, before any of AC1's assertions run:

```
fixture opens its PR without claiming closure: DeepBuild blocked this: the pull request says Part of #9, so list under that line what's left of task:item9, as its open items: R1 ("An expired token is rejected with 401")
```

- Spark run i6380h: at bare main `9d7cdc65d8`, and again with PR 6380 merged, 1 failed of 1.
- Spark run i2067ac1a: on main `d56098cc92` with this folder added, 1 failed of 1, the same line.

## Why the test, not the hub

The design maps a claim to "Part of" with what's left (Done gate; `partOfGate`, #82). The rule was already in the hub at that test's base `1c4d1f0e2a`.

The fixture checks only that its stop was allowed, then opens `gh pr create … --body "Part of #9"` at once; it never waits for R1's PASS verdict. On main, R1 is still unproven when the PR opens, so the bare `Part of #9` is refused. The likely cause is that the stop now returns before its verdict is written, while at the test's base the verdict existed by then. That reading comes from the code; no run record traces it, and no commit is named for the change.

This folder waits for R1's PASS before it opens the PR (`scenarios.ts`), and its PR says `Part of #n. Open items: R1`. So R1 is proven on main, and nothing the hub should do goes unchecked.

## How it was settled

Under the design's Dogfooding rule, two redrafts that pass decide against the test with no ask. Two redrafts of `#2067.97392e0a` pass on main:

- `../2067-redraft-6214/release.test.ts`, the trunk/develop and remote-main/remote-master cases. Run i6380e: `proof before`, each caught by its twin at the assertion.
- `trunk.test.ts` here. Run i2067ac1a: 4 of 4 at base, and `local-refs-only-drops-release` caught at its assertion.

The owner also chose to land this folder rather than route the test to `2067-redraft-6214`, answering "Keep redraft2" (2026-12-28 UTC).

`scripts/lanes.mjs` runs the old file by hand only, `redrafted` to this folder. The old file is kept as written.
