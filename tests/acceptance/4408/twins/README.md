# #4408's planted wrong program

`ignores-fix/packages/hub/src/doctor.ts` is the whole of `packages/hub/src/doctor.ts` at the base commit
(`5a45d96cc`), changed in one place: `doctorCommand`'s flag check also accepts `--fix`, and nothing else reads it. So
`deep doctor --fix` runs and exits like `deep doctor`, and repairs nothing. It is the twin named by criterion AC4
(`#4408.7b862eb9`): it must fail the AC1 repair test.

How a runner uses it, in a checkout of the implementation with this suite in place and the workspaces built:

1. Lay the twin over the file: copy `tests/acceptance/4408/twins/ignores-fix/packages/hub/src/doctor.ts` onto
   `packages/hub/src/doctor.ts`.
2. Rebuild the two packages the CLI runs: `npm run build -w packages/hub -w packages/cli`.
3. Run the repair test alone:
   `npx vitest run --root tests/acceptance/4408 -t "AC1 #4408.519ac6d6 with the hook entry removed"`.
4. Expect it to fail at its expectation that `--fix` put DeepBuild's hook entries back in the home's
   `.claude/settings.json` (a `BLOCKED` failure from setup is not the twin failing; fix the fixture and run again).
5. Restore the file with `git checkout -- packages/hub/src/doctor.ts` and rebuild the two packages again, so the next
   run tests the implementation.

The twin is a copy of the base file, so it fails against the base too, where `--fix` is a usage error (exit 2) and
the repair test fails at the same expectation.
