# #29: the core's floor (validity gate, definition hash, masked exits, safe mode)

Blind acceptance tests for five of #29's criteria (AC3 to AC7), written from the issue, the design and the base commit
only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** the issue body as saved for this job; `AGENTS.md`; `docs/technical-design.md` (An agent says it's done,
  the validity gate and the floor); `tests/acceptance/1832/README.md` (the line-twin format) and
  `tests/acceptance/28-ids-runs/` (README, twins.json, tsconfig, one twin) for the folder shape. As harness only:
  `tests/acceptance/29/h-d.ts` (imported: the world, the hub process, Claude Code sessions through deep-hook, the record
  over the socket), `h-a.ts`, `h-c.ts`, `helpers.ts`, `fixtures/agent.mjs`. Product code: `packages/gate/README.md`,
  `src/index.ts`, `src/floor.ts`, `src/mask.ts`, `src/open.ts` (`toldToRun`); in `packages/hub/src`: `stop-judging.ts`
  (`runClaim`, `laneOf`, `sessionLog`, `invalid`), `stop-reply.ts`, `ask-tasks.ts` (`judge`, `hashOf`, `record`),
  `claim-refusal.ts`, `runs.ts` and `gate-runner.ts` (where `run.started` is written), `hub-command.ts`, `server.ts`
  and `core.ts` (safe mode), `hookmap.ts` (what a tool call records). No test under `tests/acceptance/29/` other than
  the harness files, no other suite's tests, PR, branch, issue comment or git log message was read.
- **Not run here:** no test, cargo or build. `tsc --noEmit -p` was not run: this worktree has no `node_modules`. Every
  twin's `find` was checked with `node` to occur exactly once at the base.

## The surface and its production caller

Every test drives the real hub (`deep hub run`, or `deep hub run --safe`) and one Claude Code session through the
real `deep-hook` binary (h-d.ts's `Session`): a prompt you typed (`make the auth middleware reject expired tokens`)
opens a task whose handed definition locks (`DEEP_HUB_TEST_DRAFTS`), the agent edits `src/auth.ts`, may Read, Bash or
Write, and ends its turn with words that cite things in backticks; the Stop hook is the claim. What is read back:

- the Stop hook's reply as deep-hook gives it to Claude Code (a block, and its reason's text);
- the record over the hub's socket: `claim.made` (the claim, and the `hash` recomputed at it), `run.started` (a check
  run, by `data.claim`), `verdict.made` (by subject or `data.claim`), `definition.locked` (the locked hash).

The code under test, by its production callers:

| Rule | Where it lives | Production caller |
|---|---|---|
| validity gate (deliverables, cites read or run) | `@deepbuild/gate` `validityGate` (`packages/gate/src/floor.ts`) | `packages/hub/src/stop-judging.ts` `runClaim`, for every claim a stop makes; its findings return before any check and `laneOf` sends the claim back with them in the Stop reply |
| masked-exit rule | `@deepbuild/gate` `maskIn` (`src/mask.ts`) | `validityGate`, for each cited run the session made (and the package script it runs) |
| definition hash recomputed at each claim | `packages/hub/src/ask-tasks.ts` `judge` (`hashOf` against the locked row's hash; `invalid` → `claim-refusal.ts` records an INVALID `verdict.made`) | each claim on a task with a locked definition, from a stop or `deep_claim` |
| safe mode | `packages/hub/src/hub-command.ts` → `server.ts` `runHub({ safe })` | `deep hub run --safe` |

`@deepbuild/gate`'s `floor`, `lockDefinition` and `recomputeHash` have no production caller (the gate's README says
only tests call them; the hub keeps its own hash), so no test here calls them.

## Criteria

| ID | Tests (`it`, in `floor.test.ts`) | Twins and what each breaks |
|---|---|---|
| `#29.058a74ac` cited test, file or run never read or run goes back naming it, before any check | three: a cited test (`test/auth.test.ts › rejects expired tokens`), a cited file (`src/users.ts`), a cited run (`pnpm test`); each sent back naming it with no `run.started` for the claim, then, after the session reads it or runs it, the same words on a new claim reach its checks | `test-read-unchecked`: an unread cited test passes; `file-read-unchecked`: an unread cited file passes; `run-unchecked`: a cited run never made passes; `session-reads-ignored`: the session's reads are never counted, so a read test or file still goes back and no check runs; `checks-before-gate`: the claim's checks start even though the gate's findings send it back |
| `#29.16f32395` missing deliverable goes back naming it, before any check | one: the definition names `src/auth.ts` and `docs/expiry.md`; the claim lacking `docs/expiry.md` is sent back naming it with no run; once the agent writes it, the next claim's checks run | `no-deliverable-check`: deliverables never checked; `deliverable-always-missing`: every deliverable reads missing, so the claim with it still goes back; `checks-before-gate` |
| `#29.3982ced0` definition hash differs → INVALID naming what changed | one: the first claim's recomputed hash equals the locked one and it has no INVALID; the drafted check `.deepbuild/checks/ok.sh` is then changed, and the next claim's hash differs, it has an INVALID verdict whose reasons name `.deepbuild/checks/ok.sh`, and its newest verdict is INVALID | `no-hash-check`: the recomputed hash is never compared; `hash-ignores-bytes`: the hash leaves out the checks' bytes, so a changed check never changes it; `hash-change-unnamed`: the INVALID names "the definition", not the file; `always-invalid`: every claim is INVALID, the unchanged first one too |
| `#29.a85fbdce` `pnpm test \|\| true` goes back naming the mask; bare `pnpm test` passes the gate | two: the session runs `pnpm test \|\| true` (output: 1 failed test) and cites it: sent back naming ``exit status masked by `|| true` ``, no run; a session that runs bare `pnpm test` and cites it: no mask named, its checks run | `run-happened-only`: the gate checks only that the cited run happened (the criterion's named wrong program); `every-cited-run-masked`: every cited run reads as masked, so the bare run goes back; `checks-before-gate` |
| `#29.13c4c0a2` in safe mode, a run never made still goes back and a changed hash is still INVALID | two, each on `deep hub run --safe` (setup BLOCKED unless its ready line says `safe: true`): a claim citing `pnpm test`, never run, sent back naming it with no run; a claim after the check file changed is INVALID naming it | `safe-skips-validity`: the validity gate is skipped when the hub runs `--safe`; `safe-skips-hash`: the hash comparison is skipped when the hub runs `--safe`; `run-unchecked` and `no-hash-check` (shared) |

Every tagged `it` should fail at an assertion on at least one twin under its own ID. Each twin is one line edit in
`packages/gate/src/floor.ts`, `packages/hub/src/stop-judging.ts` or `packages/hub/src/ask-tasks.ts`, written to keep
the code type-correct (no names left unused).

## Round 2 (after the Spark reading at d8743e4608: 7 failed, 2 passed)

- **The drafted check could not fail.** `ok.sh` was `exit 0`, which the core's masked-exit rule reads as a check that
  can't fail (``can't fail: exit status masked by `exit 0 in .deepbuild/checks/ok.sh` ``), so every claim was INVALID from
  the start. It is now `grep -q 'export function checkToken' src/auth.ts` (the changed bytes: `grep -q 'checkToken'
  src/auth.ts`): it passes on the base and the change and fails once the function is gone.
- **The stops were never held.** deep-hook answered Stop with exit 0 and no output in 6 ms: the hub never held the
  stop, so the gate's findings never became a reply. See "What `DEEP_HUB_TEST_SORTER` changes" below.
- No expected value and no twin changed.

## Round 3 (lint)

- No comment lines in `world.ts` or `floor.test.ts` (comment ratchet); what they said is in this README.
- Every wait is on an event or bounds one, marked `// deadline: <why>` (wait ratchet): the hub's start races its ready
  line against a 120 s timer; `quiet` and the "no run starts" read poll the record in loops whose headers compare the
  clock. `node scripts/comment-ratchet.mjs` and `node scripts/wait-ratchet.mjs` both print PASS.

## What `DEEP_HUB_TEST_SORTER` changes

The hub starter (`world.ts`, `startHubFor`) sets `DEEP_HUB_TEST_SORTER={"rule":"answers-nothing","proceed":[]}`, a
test setting like `DEEP_HUB_TEST_DRAFTS`. At c48d119468 the hub reads it in two places, and nowhere else:

1. `packages/hub/src/server.ts:906`, in `holdFor` (`server.ts:879`). For a Claude Code Stop this line returns `null`
   (no hold: the hub settles the hook at once with an empty reply, and `server.ts:709` only posts `unheld`) when all
   of these hold: no planted `gates-before-approval`, no open ask in the session, not `worked`, no
   `DEEP_HUB_TEST_SORTER`, and a last message that can't break form. `worked` (`server.ts:889`) needs the session's
   repo to have a spec you approved (`ApprovedRepos.among`, `approved-spec.ts:97`); the test repo has no
   `.deepbuild/done.yaml`, so it is false. With the variable set, the `return null` is skipped and the stop gets the
   hold on line 907, `now + min(STOP_HOLD, timeout − margin)`, the same hold a stop in a repo with an approved spec
   gets. That is the only change to `holdFor`. The stop-hold relation (`server.ts:903`: watch-only, a broken relation
   or DeepBuild off) still returns `null` first.
2. `server.ts:280` hands its text to the core as `sorter`, and `core.ts:414` passes it to `Holds`. There
   `holds.ts:173` (`sorted`) returns a rule only when the JSON says `"answer": "proceed"` or lists the stop's last
   message in `proceed`. This sorter does neither, so `Holds.planted` (`holds.ts:186`) returns `undefined` for every
   stop. At `stop-reply.ts:63`, `asked` is then `undefined`, and `stop-reply.ts:64` runs the real question sorter
   (`questions.atStop`), as it does with no variable set.

So the switch turns on the hold, and nothing in the reply.

The path a held stop then takes, all of it production code:

- `server.ts:690`: `held = … this.holdFor(meta)`, now a time;
- `server.ts:708`: `else if (held !== null) void this.coreReply(conn, meta, held, ruled)`;
- `server.ts:935` `coreReply` → `server.ts:940` `this.core.request({ op: 'hook-reply', meta, until })`;
- `core-worker.ts:67` → `core.ts:2155` `hookReply` → `buildReply` → `core.ts:2297`
  `this.judging.stopReply(meta, until, r, …)`;
- `stop-judging.ts:1493` → `stop-reply.ts:35` `StopReply.stopReply`. That calls `laneOf` (`stop-reply.ts:59`), which
  builds the send-back from the validity gate's findings (`stop-judging.ts:692`).
- The reply comes back to `server.ts:950` `coreReplyLine` (`hook-replies.ts:71`), which writes `{"decision":"block",
  "reason":…}` (`hook-replies.ts:78`). deep-hook prints that on stdout with exit 0. h-d's `decision()` reads it as
  `deny`, and `world.ts` `replyOf` reads its `reason`.

## Readings where the criteria leave a choice

- **Goes back** is the Stop hook's reply blocking the stop (`decision` block, or exit 2) with text naming the cite or
  the deliverable as written. The exact wording is not asserted, except AC6's quoted ``exit status masked by `|| true` ``.
- **Before any check runs** is: no `run.started` whose `data.claim` is that claim, read 3 s after the reply. The gate
  returns before any check is admitted, so a check that starts at all for that claim breaks it.
- **Passes the gate** is: a check of the claim's definition starts (`run.started` for the claim). The definition's one
  check, `.deepbuild/checks/ok.sh` (a `grep` that can fail), passes on the base and the change (`on_base: passes`), so
  nothing but the gate stands between the claim and that run.
- **The stop is held** for the hub's reply through `DEEP_HUB_TEST_SORTER` (Round 2 above); an unapproved repo's
  Claude Code stop is otherwise let through at once, with no send-back.
- **The session's own run of `pnpm test || true`** is a Bash call the session made, its PostToolUse reporting the
  output with 1 failed test (the run exits 0 through the mask). The bare `pnpm test` run reports a passing output:
  Claude Code reports a nonzero exit through PostToolUseFailure, not PostToolUse, and the gate's rule is about the
  command, not its output. No real `pnpm` runs: the test plays Claude Code.
- **The definition's hash differs**: after the lock, what the hub's hash can see change is a check's (or a referenced
  output's) bytes on disk. The test changes the drafted check file directly, as someone outside the session would; the
  agent's own guard keeps it from writing under `.deepbuild/`. **What changed** is the file's path in the INVALID
  verdict's reasons. **Is INVALID** is read as the claim's verdict: it has an INVALID verdict and its newest verdict is
  INVALID once its runs have ended.
- **At every claim**: two claims on one task, the first on the unchanged definition (its `claim.made` hash equals the
  locked one and it is not INVALID), the second after the change.
- **Safe mode**: `deep hub run --safe`. The extension host refuses any package that would provide or replace the done
  gate (`gate@1`), so no real done-gate extension exists to plant; the safe-mode twins stand in for "a gate runner
  that leaves either to the done gate extension" by skipping the rule when the hub runs with `--safe` (read from
  `process.argv`, which `hub-command.ts` and `relaunchWithHubCollection` keep).

## What is not proven

- Claims from `deep_claim` and `gh pr create`: every claim here comes from a stop.
- A session on another host (`remote.viewed`), cited lines and links, `deep lease` rewrites of a cited run.
- The issue's Scope says spec drafting uses the same masked-exit rule; no criterion of this group asks for it, so it
  isn't tested here.
- The hash check's time (under 5 ms) belongs to another criterion.

## What the product may lack (not verified here; no test was run)

- After the hash mismatch records INVALID, `ask-tasks.ts` `judge` still hands the claim to `runClaim`, whose checks
  run and whose verdict is written later. If that later verdict supersedes the INVALID one, the claim no longer reads
  INVALID; the AC5 and AC7 tests then fail on the base at "its newest verdict is …", which is a product gap, not a
  test to soften.
- The gate package's `floor`/`recomputeHash` model of the hash is unused by the hub (#1982 per the gate's README):
  two definitions of the same rule.
