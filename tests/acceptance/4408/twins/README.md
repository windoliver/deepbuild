# #4408's planted wrong program

`ignores-fix` is kept as its wrong lines (`ignores-fix/lines.json`, scripts/twins-lint.mjs, the line form) and edits
only `packages/hub/src/doctor.ts`, never a file under the test paths. Its one edit finds `doctorCommand`'s first line,
as the base commit (`5a45d96cc`) holds it, and takes `--fix` out of the arguments before the command reads them. So
`deep doctor --fix` runs and exits like `deep doctor`, and repairs nothing, whatever the command does with `--fix`
below that line. It is the wrong program criterion AC4 (`#4408.7b862eb9`) names, and `../twins.json` names it for
`#4408.79a360db`, the criterion of the repair test it must fail.

The edit applies only while `doctorCommand`'s first line reads as it does at the base. A change that rewrites that
line leaves the twin not applying, which the lane reports as stale and never as a pass; that goes to a blind redraft.

How a runner uses it by hand, in a checkout of the implementation with this suite in place:

1. In `packages/hub/src/doctor.ts`, replace the one line `lines.json` finds with its two `wrong` lines (as
   scripts/proof-runs.mjs, twinOverlay, does).
2. Rebuild the two packages the CLI runs: `npm run build -w packages/hub -w packages/cli`.
3. Run the repair test alone:
   `npx vitest run --root tests/acceptance/4408 -t "AC1 #4408.79a360db with the hook entry removed"`.
4. Expect it to fail at its expectation that `--fix` put DeepBuild's hook entries back in the home's
   `.claude/settings.json` (a `BLOCKED` failure from setup is not the twin failing; fix the fixture and run again).
5. Restore the file with `git checkout -- packages/hub/src/doctor.ts` and rebuild the two packages again, so the next
   run tests the implementation.
