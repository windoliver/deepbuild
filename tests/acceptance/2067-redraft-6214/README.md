# #2067's release and twins tests, redrafted blind for the late-hub denial

Redrafted blind at base `658b8cd641` for the dispute raised on criteria `#2067.97392e0a` and `#2067.fa764398`
(issues #6214 and #6215). The first draft in `../2067` is left as it is; this folder replaces its
`release.test.ts` and `twins.test.ts` whole (`scripts/lanes.mjs` `redrafted`, the originals by hand only). A redraft
retires a file, not a test: every test of those two files is carried, with the same titles, criteria IDs and expected
values.

## What was read

- AGENTS.md; issue #2067 (`gh issue view 2067`) and its acceptance criteria. `node scripts/design-section.mjs --issue
  2067` printed BLOCKED (the issue is closed, so not among the open issues it reads); the two sections the issue links,
  What done means and How runs become one of five verdicts, are the first draft's design inputs and are unchanged here.
- The design's hook protocol paragraph (docs/technical-design.md, "The hub answers every hook request with an
  acknowledgement line within 20 ms") and docs/adr/0056-a-late-hub-holds-matched-block-entries.md.
- The first draft: `../2067/README.md`, `fixture.ts`, `release.test.ts`, `twins.test.ts`.
- At the base: `tests/acceptance/325/helpers.ts` (`Session`, `decision`, `replyText`, `control`, `lastPos`),
  `tests/acceptance/16/helpers.ts` (`startHub`), `crates/deep-hook/src/holds.rs` (`late_denials`) and
  `crates/deep-hook/src/main.rs` (where the denial and the "spooled …, but its sync didn't finish" line are printed).
  No implementation branch, PR diff, other session's work or other redraft was read.

## The dispute and the judgment

Under load the hub can miss its 20 ms acknowledgement. By design (hook protocol, #3920, ADR 0056) deep-hook then denies
a call a `block` entry matched, such as `gh pr create`, with "DeepBuild blocked this: … The hub was reached but didn't
answer in time, so it couldn't rule on this call (guard …, which holds while the hub is late). Retry it once the hub
answers.", at exit 2, often after a stderr line "deep-hook: spooled <id>, but its sync didn't finish within the hook's
50 ms". The first draft sent each `gh pr create` PreToolUse once (the `Part of #2067` call and the `Closes #2067`
probe) and read that one reply as the hub's verdict, so in loaded lanes AC1 remote-master and AC3 failed on the
late-hub denial, not on the hub's ruling. The objection holds: that reply says the hub never ruled, so it is no
evidence either way about release checks or Closes.

This redraft does what a real agent does with that denial. `fixture.ts`'s `sendUntilTheHubRules` sends the guarded call;
when the reply is a deny whose text holds the documented late-hub sentence, it reads the hub's log through a real
control call (`lastPos`, `events.read`) to confirm the hub answers, then sends the same call again as a new tool call,
at most three sends in all. Still late on the third, the test fails with an `INCONCLUSIVE:` message naming the call and
the last reply; it never passes. Any other reply, an allow or a real refusal, is final at once. There is no fixed sleep
or wait, and nothing else is retried. Each probe's send count is logged in the `2067 evidence` line.

Only the fixture's two `gh pr create` sends changed. `fixture.ts` is the first draft's fixture with those two sends
through `sendUntilTheHubRules` and its comments removed. `AC1`–`AC4`, `held`, `blocked` and `clean` are imported from
`../2067/fixture.ts` unchanged; the hub, session, record and receipt helpers from #16 and #325 unchanged.

## Requirement → assertions

| Requirement | Test and assertions |
| --- | --- |
| `#2067.97392e0a` trunk, failing merged preflight: FAIL naming preflight, Closes refused naming it | `release.test.ts`, `trunk`, `develop`, `remote-main`, `remote-master`: verdict `FAIL` naming preflight; exactly one preflight run on the commit whose tree is `git merge-tree --write-tree` of PR head and mainline and whose parents are those two, `failed`; Closes probe denied naming preflight (`held`), read only from a reply the hub ruled on; no fetch |
| `#2067.47a66ecb` no main line: BLOCKED naming it, Closes refused | `release.test.ts`, no mainline: `BLOCKED`, receipt `preflight: missing`, reasons name preflight, the missing main line and `you`; Closes refused naming preflight |
| `#2067.fa764398` `release.checks` names an undefined `preflight`: BLOCKED naming it | `release.test.ts`, undefined preflight: the same `blocked` assertions with an undefined-check cause; the `Part of` call must be allowed by the hub's ruling |
| `#2067.51b5aef6` twin, local `main`: release checks once per head on the same merged commit | `twins.test.ts`: PASS, one passed preflight run on the merged tree and both parents, Closes allowed, a second claim at the same head PASS with `preflight: PASS` reusing the same run and merge, branch head unchanged |
| Scope: unreadable main line BLOCKED | `release.test.ts`, unreadable mainline: `blocked` with a read cause |
| Scope: a conflicting merge still FAILs naming the conflict | `twins.test.ts`, conflict twin: `FAIL`, receipt `failed`, reasons name the conflict, Closes refused |

## Running

Not run by the drafting job (every build and test on this machine waits for a coordinator grant). Run each file
through the throttle, for example
`node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/2067-redraft-6214/release.test.ts`.
