# #5230's acceptance tests, blind redraft b against #1582's channels

Written blind at base `7a1c89d88` from issue #5230, the design and the #65 suites. The worlds are `../65-redraft-1582b/`'s: a real hub, the paseo channel (the phone) and the chat and email channels installed from that folder's fixtures, the phone and the app signing as `../65/redraft-1579/` has them.

| Test | Criterion | What it proves |
|---|---|---|
| `proof.test.ts`, task-done passes | `#5230.e50c22f7` | The phone's "I did it" starts `task-done` again; with `done.txt` there it passes, the task closes on the phone, chat, email and in Needs you, and the agent's `deep_ask` gets "I did it". |
| `proof.test.ts`, task-done fails | `#5230.e50c22f7` | The task closes on the check's result, not on the phone's word: with `done.txt` missing the re-run fails and the task stays in Needs you. |
| `answers.test.ts` | `#5230.b4dc39b7` | Once the record holds the phone's B, the app's C is sent at once and again until the paseo channel's answer is recorded; every C is refused naming B and the paseo channel, and B is the one answer. A hub that names "the app" between its two appends fails here. |

`helpers.ts` raises the unblock task through a paseo agent's `deep mcp` and signs the app's answer with the hub ID read once, so a C reaches the hub without a hello first.

Run:

```
node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/5230-redraft-1582b/
```
