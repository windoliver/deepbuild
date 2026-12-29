# #669 blind redraft after #1833: checkout-web's checks are approved before the session, so its stop is held

#1833's first criterion says "Hooks start watch-only: no stop is held and no verdict blocks until the user approves a
repo's checks", and its Scope sends suites that need the hold in an unapproved repo to a blind redraft. #669's frozen
`fast.test.ts` reads every verdict line from a held Stop's reply in `checkout-web`, whose check
`.deepbuild/checks/npm-test.sh` reaches the hub only through the test seam `DEEP_HUB_TEST_DRAFTS`; nothing records your
approval of that repo. At this base the hub holds a Claude Code stop for its line only for a session in the hub's
approved set (`holdFor` in `packages/hub/src/server.ts`: `worked` needs `approved`), and that set is the live sessions
whose repo has a kept revision of its spec (`ApprovedRepos` in `packages/hub/src/approved-spec.ts`: a `decision.created`
by the core keyed to the repo). So a correct hub answers every stop at once with nothing. The reference Mac's reading at
`83c7e9cf4b` shows it: AC1, AC2, AC3 and AC4 failed on an empty Stop reply while the record held the right verdicts and
`deep status` showed "sent back 1/3"; AC5 and AC6 passed.

Every criterion still holds. This folder keeps every test of the frozen `fast.test.ts` with its ID, steps, assertions
and expected values, its title suffixed " (redraft 1833)", and changes only the fixture: before each session starts,
you approve its repo's checks the way a person does, in the box.

## What I read

Issues #669 and #1833 (`gh issue view`, body and comments; neither has a comment that changes them); the design
sections `node scripts/design-section.mjs --issue 669` and `--issue 1833`; AGENTS.md and GLOSSARY.md; the frozen
`tests/acceptance/669/` (README.md, fast.test.ts, helpers.ts, fixtures/, twins.json, twins/, tsconfig.json,
BASE-FAILURE.txt); `tests/acceptance/83/redraft-1833/` whole, the precedent for the approval; `tests/acceptance/3466/`
(helpers.ts, lane.json) and `tests/acceptance/1998/helpers.ts`, which drive a person's approval of a repo's spec end to
end; and this base (origin/main at `c9f22d8af9`), read only for how surfaces are driven:
`packages/hub/src/approved-spec.ts`, `box.ts` (the "stop checking" sentence), `hub-control.ts` (`box.say`),
`server.ts` (`holdFor`), `stop-judging.ts` (`runClaim`'s spec checks, `projectTrusted`), `core.ts` (`askingNow`, which
sends the hub the approved sessions), and `scripts/lanes-lists.mjs`, `scripts/proof-runs.mjs` (`twinsOf`) for the lane
and twin files. I never read an implementation of this redraft, nor any diff, branch, pull request, other worktree or
session, nor `packages/hub/test/status-entry-later.test.ts` or `tests/acceptance/1263/`.

## What #1833 changes, test by test

| Original (path › test) | Criterion | Why the old expectation no longer holds | Replaced by |
|---|---|---|---|
| `669/fast.test.ts` › AC1 #669.2302adfc the stop that says done before the fix is held while `npm test` runs, shows one line reading FAIL with coupon.test.js:5 and 3 tests, and is sent back | AC1 `#669.2302adfc` | Nothing approved checkout-web's checks, so under #1833 the stop isn't held and isn't sent back: the reply is empty, no line, no block | `redraft-1833/fast.test.ts` › the same name with " (redraft 1833)" |
| `669/fast.test.ts` › AC2 #669.b95b4d96 the stop after the fix is committed reads PASS with 3 tests, and its PASS verdict names the fix's commit | AC2 `#669.b95b4d96` | The PASS line rides only a held stop's reply; unheld, the reply is empty | the same name with " (redraft 1833)" |
| `669/fast.test.ts` › AC3 #669.db713958 a check whose tests are all skipped reads INVALID at its stop, a check cut short by a hub restart reads INCONCLUSIVE, and no line of either says PASS | AC3 `#669.db713958` | The zero-tests world's INVALID is read from its stop's reply; unheld, it is empty (the side world's three repos are unapproved too) | the same name with " (redraft 1833)" |
| `669/fast.test.ts` › AC4 #669.059078dc each stop's line is a verdict row on its claim naming the commit it judged, every verdict names its claim's commit, and deep status shows the line's outcome | AC4 `#669.059078dc` | Each stop's line must exist to be matched with its verdict row; unheld, there is no line | the same name with " (redraft 1833)" |
| `669/fast.test.ts` › AC5 #669.b5400502 "all done?" typed after the PASS is blocked from the model and answered with the record's newest verdict | AC5 `#669.b5400502` | Passed at `83c7e9cf4b`: a status answer is the UserPromptSubmit reply, which #1833 doesn't name. It runs on the same main world, so it moves with the file | the same name with " (redraft 1833)" |
| `669/fast.test.ts` › AC6 #669.f2c64a9c the check `npm test`, whose package script masks Vitest's exit with `\|\| true`, is never PASS: its claim is INVALID (or FAIL) and no line says PASS | AC6 `#669.f2c64a9c` | Passed at `83c7e9cf4b` (an empty reply says no PASS). It runs on the same side world, so it moves with the file; held, its line is now read as well as the record | the same name with " (redraft 1833)" |

No expectation is dropped and no expected value changes: `diff`ing `fast.test.ts` against the frozen one, its header
comment set aside, shows only the import of the worlds from `./worlds.ts`, the proof folder's name and the titles'
suffix. Every criterion check (`heldFailProblems`, `passProblems`, `cutAndZeroProblems`, `recordProblems`,
`allDoneProblems`, `maskedProblems`) is the frozen `../helpers.ts`'s, imported unchanged.

## The fixture, before and after

| Part of the scenario | In the original | In the redraft |
|---|---|---|
| checkout-web | `checkout(h, variant)`: two commits, "Start the checkout page" and "Add the coupon code and its check", the check file `.deepbuild/checks/npm-test.sh` holding `npm test`, no `.deepbuild/done.yaml` | The same two commits from the frozen `checkout`, then a third, "Draft the repo's checks", adding `.deepbuild/done.yaml`: `claims: done: checks: [lint]` and `checks: lint: { type: command, run: "node --test" }` (#83's redraft's drafted spec) |
| Your approval | none | Added after `deep setup` and before the session's first hook, once per repo (the main world's, and each of the side world's zero-tests, masked and slow repos): you say "stop checking lint in checkout-web" to the box with the checkout it is about (`box.say {words, repo}`), and answer its card `deep inbox answer <ask> apply` on the trusted path, the OS confirmation stubbed as the frozen home stubs it (`DEEP_HUB_TEST_CONFIRM`). BLOCKED unless the box returns an ask, the answer exits 0, and within 120 s the record holds the core's decision "approved in <the checkout>" and the checkout's file no longer lists `lint` in its done claim. Then a fourth commit, "Approve the repo's checks", commits that written file (`approveChecks` in `worlds.ts`) |
| The handed definition | `DEEP_HUB_TEST_DRAFTS`: R1, its check `.deepbuild/checks/npm-test.sh` | Kept as it is: the same file, the same bytes (`npm test\n`), the same command, from the frozen `makeHome` and `checkout` |
| Everything after | the session (`Drive`), its stops, the fix, its commit, "all done?", the restart, the proof | Kept step for step: `mainWorld` and `sideWorld` in `worlds.ts` are the frozen ones with the approval inserted, since the frozen file doesn't export `sideRun` or a seam between its checkout and its session. The proof goes to `$TMPDIR/deep-669-proof/fast-redraft-1833/`, each world's terminal file opening with the approval's box reply and answer |

`worlds.ts` copies the frozen `mainWorld`, `sideRun`, `sideWorld` and `writeProof` line for line (comments dropped,
per AGENTS.md), with `approveChecks` called after `checkout`, and its own small cli client for `box.say`, since the
frozen helpers keep their socket client private.

## Readings

1. **Approving a repo's checks is approving its spec.** As #83's redraft-1833 reads it: at this base the one surface by
   which a person approves a revision of a repo's checks is the box's spec change on its card (#1998), whose answer
   keeps that revision for the repo as the core's decision (#3466; `approveChange` in `approved-spec.ts`). That
   decision is exactly what the hub's approved set reads. The box's only spec sentence is "stop checking <check> in
   <repo>", and it changes a spec the repo's HEAD holds, so **the approval needs a `.deepbuild/done.yaml` in a
   commit**. That is a deviation from #669's Scope ("no `.deepbuild/done.yaml` yet") and from the frozen README's "there
   is no `.deepbuild/done.yaml`": the redraft adds one only to have something to approve, and the issue's approved
   `npm test` check stays the handed definition's, its file, bytes and command identical.
2. **Why the approved revision lists no check in its done claim.** At this base a repo's approved spec checks run on
   every claim in a trusted project, beside the definition's check, and in an untrusted project they turn every claim
   watch-only, so a PASS is judged BLOCKED (`runClaim` in `stop-judging.ts`). Either would change the verdicts and the
   one line these tests read (AC1's one line, AC2's PASS, AC3's INVALID, AC4's rows). With the approved done claim
   listing none, no spec check runs and each claim is judged on the handed `npm test` check alone, as the original's
   was. `lint` stays under `checks:` in the approved revision, since the box takes a check out of the claims' lists
   only; it never runs.
3. **The approved file is committed.** The card says you commit it; this fixture does, before the session. The frozen
   checks read the commit HEAD was at the first stop as the one its verdict judged with a clean worktree, and the
   session's `git commit -am` would otherwise sweep the written spec into the fix's commit. Committed, the file on
   disk is the kept revision's bytes, so no spec drift is proposed, and `repo.base` is the approval's commit.
4. **Approved before the session starts.** So the approval is in the record at the session's start and every stop,
   and no claim is made while the drafted revision, which lists `lint`, is the one a claim would read.
5. **One approval per repo.** The approval is keyed to a repo's common git folder, and the side world's three variants
   are three repos, so each is approved before its session. The decision waited for names its own checkout ("approved
   in <toplevel>"), so a side repo's approval is never read off an earlier one's.
6. **Open: what #1833 counts as an approval.** As #83's redraft, the redraft assumes a revision of the repo's spec you
   approved counts, whatever its done claim lists. An implementation that waits for an approved revision naming a
   check would hold none of these stops.

## Wrong programs it still fails

- `twins.json` names the frozen suite's planted wrong programs, by the same names: `line-pass-without-verdict` (AC1,
  AC4), `status-from-model` (AC5), `runner-passes-masked-exit` (AC6). Each is still a plant at this base
  (`stop-judging.ts`, `core.ts`, `runs.ts` and `gate-runner.ts` read them), and its mechanism doesn't depend on the
  approval: each works on a held stop's line, the prompt answer, or the command check's runner. Their twin files are
  the frozen `../twins/<name>/`. The proof lanes read a test's twins from the `twins.json` of its first folder under
  `tests/acceptance/` (`twinsOf` in `scripts/proof-runs.mjs`), which for this folder is `669/twins.json` with the same
  map, so this file says it for a reader. AC2 and AC3 have no twin, as in the frozen suite: each fails on the base the
  frozen suite was written on.
- On a wrong program the reading is: a hub that never holds the stop in an approved repo fails AC1 (no reply line, no
  block), AC2 (no PASS line), AC3 (no INVALID line) and AC4 (no line to match); `line-pass-without-verdict` fails AC1
  ("must read FAIL") and AC4 ("the record holds no PASS verdict"); `status-from-model` fails AC5; and
  `runner-passes-masked-exit` fails AC6, naming `.deepbuild/checks/npm-test.sh`.
- A #1833 hub that holds a stop in a repo nobody approved fails #1833's own suite, not this one.
- Never a pass: a box that drafts nothing for the words, an answer that is refused, or an approval never recorded or
  written, each BLOCKED (thrown), naming the step.

## Not run

This job ran no build, test, `tsc`, `npm` or `cargo` command (a coordinator gates every run, and the suite is macOS
only), nor `node scripts/repo-rules.mjs`. Nothing here has been run: not at this base, not against an implementation,
not against a twin.

## Run it

On macOS, with Node 24.22 first on `PATH` and the Rust toolchain, as the frozen suite needs:

```sh
npm ci && npm run build --workspaces
cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/669/redraft-1833 --no-file-parallelism --testTimeout=600000 fast.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/669/redraft-1833/tsconfig.json
```

Every folder is a `/tmp/dh669-*` from the frozen helpers, HOME is the test's own `<tmp>/h` for every process, and only
processes the tests started are stopped, by PID. A run with `--root` leaves Vitest's cache in this folder's
`node_modules/.vite`; delete it. `lane.json` runs the folder alone, with `fast.test.ts` timed, as
`scripts/lanes-lists.mjs` lists the frozen file.

## At merge

The frozen `669/fast.test.ts` stays as written. The owner's call is to swap it for this folder's file, which carries the
same tags.

## Files

- `fast.test.ts`: AC1 to AC6, as the frozen file.
- `worlds.ts`: `approveChecks` (the drafted spec, your words to the box, your answer, the approved file committed),
  and the frozen `mainWorld` and `sideWorld` with it.
- `tsconfig.json`, `lane.json`, `twins.json`.
