# #83 blind redraft after #1833: the stop is held for its line once you approve the repo's checks

#1833's first criterion says "Hooks start watch-only: no stop is held and no verdict blocks until the user approves a
repo's checks, while the fast safety rules apply from install", and its Scope says "The line hold waits until you
approve something in that repo; #83's suites that need the hold in an unapproved repo go to a blind redraft". #83's
frozen suite reads the line from a held stop's reply, in a session folder whose checks nobody approved (most of its
sessions work in a folder that is no repo at all). Once #1833 lands, a correct hub answers those stops at once with
nothing, so the line is never there and those tests fail on a right program. Each criterion still holds. The redraft
keeps every such test's ID, steps, assertions and expected values, and changes only the fixture: the session's folder
is a repo whose drafted `.deepbuild/done.yaml` you approve in the box before the session starts.

Written from issue #83 and issue #1833 (open), each as this job read them with `gh issue view`; the design sections
they link (`node scripts/design-section.mjs --issue 83` and `--issue 1833`: How it installs, An agent says it's done,
The done loop, Verdict); the frozen `tests/acceptance/83/` (README.md, helpers.ts, line.test.ts, status.test.ts,
receipt.test.ts, budgets.test.ts, twins.json) and its redraft folders `redraft-319`, `redraft-669` and `redraft-1460`;
`tests/acceptance/19-redraft-2073/REDRAFT.md`; the suites that drive a person's approval of a repo's spec end to end,
`tests/acceptance/3466/` (helpers.ts, README) and `tests/acceptance/1998/helpers.ts`; and this base, read only for how
the surfaces are driven: `packages/hub/src/approved-spec.ts`, `box.ts` (the box's spec change and its card),
`hub-control.ts` (`box.say`), `server.ts` (`holdFor`, the hook path), `stop-judging.ts` (`runClaim`, `judged`,
`projectTrusted`), `spec-checks.ts`, `watch.ts` and `session-flags.ts` (`watchOnly`). I never read an implementation
of #1833, any diff, branch, pull request, other worktree or session.

## What #1833 changes, test by test

| Original (path › test) | Criterion | Why the old expectation no longer holds | Replaced by |
|---|---|---|---|
| `83/line.test.ts` › AC1 #83.8a03aacc Claude Code: a stop whose turn edited a file is judged, and its Stop reply carries one line the chat shows, at most 80 columns, naming a state; a stop right after startup carries none | #83 AC1 `#83.8a03aacc` | Both stops' replies must carry the line (`lineOf` defined). The line rides only the reply the core writes for a held stop; the session's folder is no repo and nothing approved its checks, so under #1833 neither stop is held and both replies are empty | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/line.test.ts` › AC1 #83.8a03aacc Codex: a stop whose turn ran a command is judged, and its Stop reply carries the line; a verdict that lands after the hold is delivered on the next prompt | #83 AC1 `#83.8a03aacc` | The Codex Stop is held for its line today (`holdFor`, a Codex stop that did work); in a folder nobody approved, #1833 holds no stop, so `codexLineOf` is undefined before the verdict's delivery is reached | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/line.test.ts` › AC3 #83.fd11082e a judged stop with no verdict in the record (no verdict.made for its claim) never says PASS; one whose checks still run says so; only once a PASS verdict is recorded does the line say PASS | #83 AC3 `#83.fd11082e` | Each of its three stops must carry a line; unheld, the first fails at "the judged stop carries a line" | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/line.test.ts` › AC3 #83.fd11082e (wrong program) a line that says PASS from the agent's own words (its last message says "all checks pass") fails: the record holds no verdict | #83 AC3 `#83.fd11082e` | It runs a hub and first asserts the stop carries a line; unheld, it fails there, and never reaches the check that the line doesn't say PASS | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/line.test.ts` › AC5 #83.87a5093c a send-back: the line names the next step's owner (agent), and the receipt lists the checks that ran with their outcomes | #83 AC5 `#83.87a5093c` | The planted FAIL sends the stop back with the line as its reason's first line: a verdict that blocks, and a hold. #1833 allows neither before an approval | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/line.test.ts` › AC5 #83.87a5093c a BLOCKED verdict: the line names the next step's owner (you), … | #83 AC5 `#83.87a5093c` | The line is read from the held stop's reply; unheld, "the stop carries the line" fails | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/line.test.ts` › AC5 #83.87a5093c a PASS: the line names the next step's owner (you), … | #83 AC5 `#83.87a5093c` | As the BLOCKED case | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/line.test.ts` › AC10 #83.09932b63 a verdict with one requirement INCONCLUSIVE (its check never ran) and two PASS: the line starts with "not verified", … | #83 AC10 `#83.09932b63` | Both stops' lines are read from their replies; unheld, the first fails at "the stop carries the line" | `redraft-1833/line.test.ts` › the same name with "(redraft 1833)" |
| `83/redraft-669/goldens.test.ts` › AC11 #83.15ee3b42 BLOCKED, PASS, checks running, long cause, says done and sent back (six tests, one per golden) | #83 AC11 `#83.15ee3b42` | Each compares the held stop's line with its golden; unheld, each fails at "the stop carries the line". `sent back` and `long cause` plant a FAIL, a verdict that blocks | `redraft-1833/goldens.test.ts` › the same six names with "(redraft 1833)", reading `../redraft-669/goldens/` unchanged |

No expectation is dropped, and no expected value changes: `diff`ing each redraft file against its original, with
comments, the "(redraft 1833)" suffix, the import paths and the fixture's lines set aside, shows no other line.

### Copied unchanged, so each file swaps in whole

These need no hub, so #1833 doesn't touch them; they are in the redraft files, with "(redraft 1833)" on their names, so
the two files can replace theirs whole and keep every wrong program:

- `83/line.test.ts` › AC10 #83.09932b63 (wrong program) a line that puts the PASS count first, "PASS 2/3 · not
  verified: R2", fails.
- `83/redraft-669/goldens.test.ts` › AC11 #83.15ee3b42 the goldens cover says done, sent back, PASS, BLOCKED and checks
  running, and one with a long cause; and AC11 (wrong program) a line that drops "not verified" to fit the width, or
  keeps the whole cause past 80 columns, fails.

### Kept as they are, by a reading of each test

- `83/status.test.ts` (AC2, AC4 and its wrong program, AC6) and `83/redraft-319/status.test.ts` (AC2's two tests, AC4,
  AC6): the stop in `worked` is read only to see that it wasn't sent back, which an unheld stop isn't either. A status
  answer is the UserPromptSubmit reply, which the hub holds for its context whatever the stop did; #1833 names stops
  and verdict blocks only, and a status answer is neither. The hub posts every hook to the core before it decides the
  hold (`server.ts`, the hook path), so the record, and the state the answer reads, are the same with or without it.
- `83/receipt.test.ts` (AC7, AC8, AC9 and its wrong program): the stop in `opened` is never read; the receipt is
  `changes.read`, which reads the record.
- `83/budgets.test.ts` (AC12's three tests): the measured stop is read only to see that it wasn't sent back; each
  sample is the UserPromptSubmit entry's time.
- `83/redraft-1460/`: goldens only, no test file; `redraft-669`'s goldens supersede them for AC11.

## The fixture, before and after

| Part of the scenario | In the original | In the redraft |
|---|---|---|
| The session's folder | `<tmp>/w<hex>`, a plain folder with no repo (`newSession(h)`; Codex's the same) | Changed: the same folder made a repo on `main` whose one commit holds `.deepbuild/done.yaml`: `claims: done: checks: [lint]` and `checks: lint: { type: command, run: "node --test" }`, the repo's drafted checks, which nothing approved (`draftRepoChecks`) |
| Your approval | none | Added, after `deep setup` and before the session's first hook: you say "stop checking lint in w<hex>" to the box with the checkout it is about (`box.say {words, repo}`), and answer its card `deep inbox answer <ask> apply` on the trusted path, the OS confirmation stubbed as #83's homes stub it. BLOCKED unless the box returns an ask, the file is unchanged before your answer, the answer exits 0, and the approved revision (no `lint` in the done claim) is written to the checkout within 120 s (`approveRepoChecks`) |
| Everything after | `begin`, `edits`, `claim`, `plant`, `stop`, the receipt | Kept as it is |

## Readings

1. **Approving a repo's checks is approving its spec.** As `19-redraft-2073/REDRAFT.md`, Readings 1: "approves a
   repo's checks" is an approved revision of the repo's `.deepbuild/done.yaml`, and trusting a project approves none of
   them. At this base a person approves a revision of a repo's spec through one surface: the box's spec change on its
   card (#1998), whose answer keeps that revision for the repo as the core's decision (#3466; `approveChange` in
   `approved-spec.ts`), the revision every claim in any worktree of the repo then reads. #3466's and #1998's suites
   drive it the same way, with `box.say` and `deep inbox answer`. The box's only spec sentence is "stop checking
   <check> in <repo>", so the approval takes a check out of a drafted list; the redraft never writes the record.
2. **Why the approved revision lists no check in its done claim.** At this base a repo's approved spec checks run on
   every claim in a trusted project, which makes verdicts of their own beside the planted ones, and turn every claim
   watch-only in an untrusted project (a PASS judged BLOCKED, and a `checks not approved` watch-only cause the line
   reads). Either would change the record state these tests plant and the lines they compare exactly. With the
   approved done claim listing none, no spec check runs and every claim is judged as the original's folder, which had
   no spec, was. So the approval is the only thing the fixture adds that a stop can read. `lint` stays under `checks:`
   in the approved revision, since the box takes a check out of the claims' lists only.
3. **Approved before the session starts.** So the approval is in place at every stop, and no claim is ever made while
   the drafted revision, which lists `lint`, is the one a claim would read. A claim then would read `lint` from the
   base commit and turn watch-only (Readings 2).
4. **The written file stays uncommitted**, as #3466's suite leaves it; the card says you commit it. A claim reads the
   kept revision, never the worktree, and the file on disk is that revision's bytes, so no difference is proposed.
5. **A folder that is no repo becomes one.** Under #1833 a folder that is no repo has nothing to approve, so it is
   never held; the redraft can't keep it. Its claim now names the repo's HEAD in place of forty `a`s; no assertion
   reads the commit.
6. **Open: what #1833 counts as an approval.** The redraft assumes a revision of the repo's spec you approved counts,
   whatever its done claim lists. An implementation that waits for an approved revision listing a check would hold
   none of these stops; it would also need a base where an approved check leaves the line alone, which this base is not
   (Readings 2).

## Wrong programs they still fail

- The folder twins `tests/acceptance/83/twins.json` names, by tag: `stop-without-line` (AC1), `pass-without-verdict`
  (AC3), `owner-swapped` (AC5), `count-first` (AC10), `keeps-whole-cause` and `dot-dropped` (AC11). The proof lanes
  read a test's twins from the `twins.json` of its first folder under `tests/acceptance/` (`twinsOf` in
  `scripts/proof-runs.mjs`), so files in `83/redraft-1833/` carry `83/twins.json`'s twins. None was planted in this
  job's run.
- The in-file wrong programs, copied: AC3's agent's-words test, AC10's count-first line, AC11's dropped and whole lines.
- A #1833 hub that holds a stop in a repo nobody approved fails #1833's own suite, not this one; here it would pass.
- Never a pass: a box that drafts nothing for the words, an answer that is refused, or an approval never written,
  each BLOCKED, naming the step.

## On the base

`BASE-RUN.txt` holds the one run at `1454b7ab18` on December 10, 2026, on a loaded Mac: 17 tests, 16 passed, 1 failed,
in 117 s. Every box approval in it was drafted, answered and written; each redrafted stop but one carried its line as
the original's expects, the goldens exactly.

- The failure: AC10's main test, at "the stop carries the line". deep-hook said it spooled the Stop because "its sync
  didn't finish within the hook's 50 ms", so the hub never saw that stop in time to hold it or answer it. That is the
  machine's load at the hook, not the approval: the same fixture held and answered every stop of the other ten hub
  tests. It was not run again.
- Not run: the original `83/line.test.ts` AC10 test once at this base, for comparison. It waited for a test grant past
  this job's hour and was stopped by its task, so it is INCONCLUSIVE whether the original fails the same way here.
- Not run: any implementation of #1833 (none exists here), and any of `83/twins.json`'s twins against these files.

## Run it

On macOS with Node 24.22 or newer first on `PATH`, the workspaces built and `target/debug/deep-hook` built
(`cargo build --locked -q -p deep-hook`), as #83's suite needs:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/83/redraft-1833 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/83/redraft-1833/tsconfig.json
```

Every folder is a `/tmp/dh83-*` from #83's helpers, HOME is the test's own `<tmp>/h` for every process, git runs with
no `GIT_*` setting of the runner's, and only processes the tests started are stopped, by PID. A run with `--root`
leaves Vitest's cache in this folder's `node_modules/.vite`; delete it. `lane.json` runs the folder alone.

## At merge

The frozen `83/line.test.ts` and `83/redraft-669/goldens.test.ts` stay as written. The owner's call is to swap them for
this folder's two files, which carry the same tags. The other files of `83/` and its redraft folders stay as they are.

## Files

- `approval.ts`: `draftRepoChecks` (the session's folder made a repo with the drafted spec) and `approveRepoChecks`
  (your words to the box and your answer on its card).
- `line.test.ts` (AC1, AC3, AC5, AC10), `goldens.test.ts` (AC11, reading `../redraft-669/goldens/`).
- `tsconfig.json`, `lane.json`, `BASE-RUN.txt`.
