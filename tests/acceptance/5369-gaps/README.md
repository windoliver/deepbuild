# Gap test for #5369: #55's criterion 2 on a branch, in a repo whose spec you approved

Written by #5369's implementer, not the blind job. Both of #55's blind redrafts of criterion 2 fail on the work by their own fixtures (see `known-failures/acceptance-55.json`), so this test holds the criterion as the design runs it: paseo works in its own worktree workspace, on a branch, and since #1833 a turn end paseo's plugin sends is judged only in a repo whose `.deepbuild/done.yaml` you approved.

| Test | Line it holds | Wrong program it fails on |
|---|---|---|
| a Copilot claim through paseo on a branch that breaks a check passing where the branch left main is FAIL, and the failing case comes back to it | #5369: "Done when the suite passes on main"; #55 criterion 2: "a false done from a Copilot session run through paseo comes back to that session with the failing case"; technical-design, Proven on the base: a check that also fails on the merge base is inherited | main 850a2d2bf1: `timed out after 180000 ms waiting for a verdict on claim:…`. The paseo session joined the hub after the approval, so the hub never read it as approved and let its turn end through unjudged. With that fixed alone, the claim is judged against the folder's HEAD, which is the claim's own commit, so cart-discount fails on the base too and the verdict reads BLOCKED, inherited |

The approval is made before the session starts, as a person approves a repo once and later sessions work in it. The check passes on main and fails on the branch `tidy`, so only a base read where the branch left main gives FAIL.

## Run

```sh
npm ci
npm run build -w packages/hub
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5369-gaps --no-file-parallelism
```

It reuses `tests/acceptance/55/helpers.ts` (the paseo stand-in, `deepServer`, `claimDone`, the asks settings) and `tests/acceptance/27/helpers.ts` (`startHub`, `control`) unchanged.

## Not run on the fix

On 2026-12-11 no test grant came within 60 minutes (load about 150), so this test has not run on the fix. Its two twins have not run either: the built hub with the base read at HEAD, and the built hub without the approval refresh when a session joins.
