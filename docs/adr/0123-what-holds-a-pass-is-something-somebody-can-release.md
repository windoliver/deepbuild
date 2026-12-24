# 0123: What holds a PASS is something somebody can release

Status: accepted (agentic audit of 2026-12-22, [report](../../reports/uiux-agentic-audit-2026-12-22.md)). Changes what #323 built: which open items keep a proven claim from passing.

An open item that no answer, check or rule could ever close kept a claim `BLOCKED` for good. Nobody is asked about a follow-up, so nobody could release it.

- **Three kinds of open item hold a PASS.** `packages/hub/src/open-items.ts`, `holding`. An item a verdict left, a review thread GitHub shows unresolved, and any item that has an ask of its own. Each has a way out: evidence, the reviewer, or the person's answer.
- **The others stay on the record and hold nothing.** Follow-ups, next steps, known limits, a TODO in the change, the agent's own list and `deep_open_item` are still listed by `deep_status`, the pull request's comment and the report. The agent's word still closes none of them.
- **A placeholder closes when its line leaves the change.** `packages/hub/src/open-items.ts`, `atClaim`. The change is read from git each time. If git can't be read, nothing closes.
- **A question about other work never quiets a failure.** `packages/hub/src/gate-record.ts`, `BESIDE_THE_WORK`. A second session on the same issue, a check's off switch and a stalled claim on another task wait for the person without holding this work's send-backs.
- **A stalled claim nobody answers for stays open.** `packages/hub/src/stop-judging.ts`. Its default is `keep`. The recommended split drafts a new issue, and a default should never do what only the person decides.
- **DeepBuild's own reason comes first.** `packages/hub/src/stop-judging.ts`, `writeVerdict`. When a passing claim is held by a rule of ours, the verdict line's first reason is that rule, since the line shows one.
