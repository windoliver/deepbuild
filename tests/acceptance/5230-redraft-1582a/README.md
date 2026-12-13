# #5230: blind redraft a, against #1582's channels

Written from issue #5230 and the design (unblock asks and "I did it", answers and refusals) at base 7a1c89d88. Each test drives a real hub with the paseo channel plug-in and the recorded chat and email providers, through the #65 suites' helpers, imported unchanged.

- `proof.test.ts`, `#5230.e50c22f7`:
  - after done.txt is made, the phone's "I did it" on an unblock task starts `task-done` again, the run passes, and the task closes on chat, in email and in Needs you within 10 s of the result; the agent's `deep_ask` gets "I did it";
  - with no done.txt, the phone's "I did it" starts `task-done` again, the run fails, and the task stays open in Needs you: it closes on the check's result, never on the word.
- `answers.test.ts`, `#5230.b4dc39b7`: the phone answers B on a choice ask; the moment `ask.answered` is in the record, the app sends C. Only B is recorded, and C's refusal names B and the paseo channel, never "in the app".

Run, once `target/debug/deep-hook` is built:

```
node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/5230-redraft-1582a/
```
