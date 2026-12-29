# #80, blind redraft: hooks in the Claude desktop app and Codex Desktop

Drafted blind from the issue's text, `docs/technical-design.md` and the base commit `cc45e8c`. The spike's committed
record is `spikes/80/`: `decision.json`, the hook logs under `logs/` and the throwaway scripts under `hooks/`. These
tests check each finding against the hook log lines that show it, and for the Claude desktop app against the copied
desktop transcript, which is what its chat renders. A `status` field is never read: it is the spike's word. A finding
counts only where its own log lines tie its session to its surface: the `cli` or `claude-desktop` entrypoint on its
hooks, or a Codex Desktop rollout line of the tested version.

`stops.test.mjs` and `apps.test.mjs` are tagged tests that proof's before and trace runs take; they pass only on what
the committed record shows whole. The adapter test reads what the built `packages/hub` writes, so it needs a built
checkout and reads `BLOCKED` without one. A criterion with any part that waits for a person is tested only in
`byhand.live.mjs`, whose tests fold every part of the criterion and read `BLOCKED` or `INCONCLUSIVE` until it is
supplied. Its name is not a test file's, so proof and the unit lane never run it. Run it by hand with
`DEEP_SPIKE80_RECORDINGS` set to the folder holding the recordings as `<sha256>.mp4`:
`node --test tests/acceptance/80-redraft-ids/byhand.live.mjs`.
It checks each recording's hash and size only: a person must watch each recording it names and see the line or the
route on it.

| Criterion | Test | What it reads | Twins that fail it |
| --- | --- | --- | --- |
| #80.373518b6 | stops: a held stop reaches the agent with its reason | Stop `block` with a reason and `checkMs`, the next Stop answering its code word, the transcript's Stop hook feedback, each session's app | held-claude-pass-stop, held-codex-pass-stop, held-claude-unheld, held-claude-no-feedback, held-codex-unheld, held-codex-other-version |
| #80.6231c088 | stops: an idle interactive session wakes on an answer | waiter exit 2, the turn ended before it, the task-notification prompt, the woken reply; argv without `-p`, desktop entrypoint | wake-terminal-main-stop, wake-desktop-main-stop, wake-terminal-print, wake-desktop-cli-entry, wake-terminal-busy, wake-desktop-typed, wake-terminal-unanswered |
| #80.9492ec1f | stops: a message typed mid-call shows up as an ask at the next hook | the transcript enqueue at `typedAt` (its own timestamp agreeing) inside an open call, the next hook's ask and context, the session's app | typed-later-hook, typed-before-call, typed-no-ask, typed-not-handed, typed-cli-entry, typed-timestamp |
| #80.9b528e55 | stops: nine send-backs in a row show where the turn ends | the run of Stop blocks with no tool call, how many the agent answered, no continued Stop after the last block, `stopContinuationCap` | cap-nine, ended-after-nine, cap-continued |
| #80.b11edf91 | apps: whether any hooks.json entry fires in Codex Desktop | hook starts in the session, its rollout's originator and version, `codexDesktopMode` | codex-app-none-fired, codex-app-watch-only |
| #80.661b1ddf | apps: ConfigChange on a child's settings write agrees with the logs | the spike's script run in a temporary HOME (a child removes just the marker), the Bash call, no other settings write while it ran, ConfigChange `user_settings` up to 5 s after, `firesOn` | configchange-desktop-unfired, configchange-terminal-unobserved, adapter-adds-unfired, configchange-desktop-cli-entry, configchange-other-writer |
| #80.661b1ddf | apps: the adapter adds ConfigChange only where it fires | the hook groups the built `packages/hub/dist/claude-settings.js` writes, and `firesOn` | adapter-adds-unfired |
| #80.8c6cf36a | byhand.live.mjs: the verdict line appears in both apps' chats | Stop `systemMessage` and the transcript's `hook_system_message`; the Codex send-back's one-line verdict; its recording | none: `BLOCKED` until the recordings are supplied |
| #80.1af2fb72 | byhand.live.mjs: status line and `rate_limits`, with the status line shown installed | a logged settings snapshot before a desktop session started, statusLine lines in that session, the rollout's `token_count`, `firstWindowReading` | none: `INCONCLUSIVE` on the base (no logged settings snapshot) |
| #80.119fc62b | byhand.live.mjs: p95 and held stops, from preflight and merge-base logs | per app a preflight log (machine line: reference Mac, mains, Low Power Mode off, thermal nominal; p95 over every main hook exit; each held stop's elapsed minus its check minus the session's median passing stop, under 20 ms) and a merge-base log whose p95 the decision records | none: `INCONCLUSIVE` on the base (no preflight or merge-base log; the spike's claude-desktop log gives p95 99.514 ms against a recorded 52.873) |
| #80.014d1b64 | byhand.live.mjs: a Codex stop held past 45 minutes continues, or a logged cut sits above the slow lane's hold | held Stops and their continuation, a logged `timed out` line in the surface's log, `cutMs` in the decision, `slowLaneHoldMs` at least 5 s under the timeout | none: `INCONCLUSIVE` on the base (holds end near 2,695 s, no cut logged, session 01a155d8 has no Codex Desktop rollout line) |
| #80.15c33f50 | byhand.live.mjs: in-call lines and pre-delete hooks, with recordings | each session's app, 60 s calls, a reply inside the routed call, lines absent from the desktop chat, SessionEnd before each delete, versions, `#120` and `#88`; each route outside the Claude desktop app on its recording | none: `INCONCLUSIVE` on the base (session 01a156b4 has no Codex Desktop rollout line), then `BLOCKED` until the recordings are supplied |
