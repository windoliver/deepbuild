# #1945's disputed channel cases, redraft b for #1582

Written blind at base `f982cff48a` from the brief, `tests/acceptance/1945/` (README, `helpers.ts`, `root-plan.test.ts`, BASE-FAILURE.txt), `packages/channels/chat/` as the base has it and the plant list in `packages/hub/src/plant.ts`. Nothing of #1582's implementation was read.

## The dispute

`root-plan.test.ts` runs a root plan on the deep-fedora VM with the chat channel installed, so AC1 can check the sudo password reaches nothing the channel sent. It installs the shipped `packages/channels/chat` against the suite's own stand-in provider, which answers `POST /messages` and `GET /answers`. Once #1582 moves chat to its real provider, the world fails to come up on the channel's protocol rather than on the root plan. This redraft keeps the world, the steps, the IDs and the expected findings, and installs chat's base code as a package of its own.

## How it runs

`helpers.ts` re-exports `../1945/helpers.ts` and replaces `openWorld`. It opens the original's world without a channel, so the original makes the user, the SSH config, the relay, the hub and the approver; then it stops that hub by its PID (its children by PID and start time), writes the same `channels.json` the original writes (every kind routed to `chat`, the token `bot-<id>`, mode 0600) with the suite's own `Provider`, starts the hub again with the same environment into the same `Hub` record (so the original's closer stops it), installs `channelPackage('chat')` from `../65-redraft-1582b/channels.ts` (the base's `packages/channels/chat/index.ts` byte for byte with its own `deepbuild.json`, `acceptance/1582b-channel-chat`) and waits for its first call, 300 s, as the original.

```
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1945-redraft-1582b
```

It needs the Lima VM deep-fedora running, as the original.

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `root-plan.test.ts` AC1 `#1945.5592231a`, the password reaches no record, log, agent or channel | `root-plan.test.ts`, same title | none named |
| `root-plan.test.ts` AC2 `#1945.a62d8bc1`, the changed script refused naming both hashes; unchanged it runs from a root-only copy | `root-plan.test.ts`, same title | none named |
| `root-plan.test.ts` AC2, the planted `deep` that runs from the agent's path fails the judge | `root-plan.test.ts`, same title | `root-plan-runs-agent-path`, run in the test itself |

## Decisions

- **One hub restart before any session or channel exists.** The original's world writes `channels.json` before its only hub start and installs the shipped package right after; neither step can be swapped without repeating the original's private world (users, relay, SSH config, approver). The hub reads `channels.json` only at start, so this redraft starts it a second time, with the file in place, before the agent's session, the channel or any ask exists. Nothing the judges read is made before the restart.
- The restart waits on events: the old hub's `exit` (its children gathered by PID and start time while it stops, SIGKILL after 20 s), the new hub's ready line (bounded at three minutes, the one `// deadline:` timer), and the provider's first request (bounded at 300 s, as the original).
- The proof files go where the original's do, `$TMPDIR/deep-1945-proof/`, so a run of this redraft rewrites them as a run of the original does.
