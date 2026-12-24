# Blind redraft of one of #39's criteria

| ID | Criterion | File |
| --- | --- | --- |
| `#39.3c135e58` (AC13) | A permission request a saved deny covers gets `behavior: deny` with its message and no other field; a reply carrying edited input or a rule for later is never sent | `permission.test.ts` |

Only the hub's side is here. Whether a real Codex then shows no prompt is a live check a person runs.

## What I read

Issue #39's text, and of the design What each agent gives us, Hooks are evidence, How it installs, Socket roles, An ask
and your answer getting back, and Dogfooding. `AGENTS.md`, `GLOSSARY.md`, ADR 0001 and ADR 0116. The base commit
`0f880034dd`: `packages/hub/src/` (`answer-delivery.ts`, `holds.ts`, `standing.ts`, `spool.ts`, `hookmap.ts`,
`parser.ts`, `inbox.ts`, parts of `core.ts` and `server.ts`, and searches of the rest), `packages/asks/src/`
(`decision-keys.ts`, parts of `index.ts`), `packages/adapters/src/shipped.ts`, `crates/deep-hook/src/` (`main.rs`,
`spool_file.rs`) and the recorded Codex 0.160.0 permission request in `adapters/corpus/`. For the world and the
conventions: `tests/acceptance/39/`, `39-redraft/`, `declared.ts`, `1832/README.md`, `322-redraft-a/`, and other
redrafts' `lane.json`.

My session's context showed commit titles of another branch and an index of notes on earlier DeepBuild work. I used
neither.

## The world

`tests/acceptance/39/helpers.ts`, imported and unchanged: a temp home, `deep setup`, the real hub (`deep hub run`), the
real deep-hook run as `deep-hook codex <event>` with Codex's payload on its input, one process that stays the parent of
every hook as Codex's shared app-server does, and `deep inbox answer` with its operating system confirmation stubbed.
`world.ts` adds:

- **The saved decision.** With the hub up, a permission request no decision covers opens no ask: Codex's own prompt asks
  you. So the first request comes while the hub is stopped. deep-hook spools it, the hub replays it at its next start and
  raises the ask, and `deep inbox answer` takes the option whose `decision` is the wanted one. The record must then hold
  that answer as a `decision.created`.
- **The session judged** is a second one in the same repository, so what answers it is the saved decision and never the
  first session's answer. The record holds its prompt before any request is sent, so the hub's secret scrubber runs.
- **A late hub is never read as an answer.** deep-hook spools a request the hub was late for and exits with no reply,
  which looks like "no decision". deep-hook refuses a spool folder its group can write, so once the decision is saved
  the world gives the folder mode 0770: a late request then says `could not spool` on deep-hook's standard error, and
  can't be replayed unseen. The test ends `INCONCLUSIVE:` with the load. So does a request the record never holds.
- A program missing from `target/debug`, or a step of the world that didn't happen, fails `BLOCKED:`.

## What each test drives and reads

Each reads deep-hook's exit code and the JSON it prints, which is all Codex gets.

| Test | Drives | Asserts |
| --- | --- | --- |
| Saved deny (the main test) | `git push origin release`, which no decision covers, then `git push origin main`, which the saved deny covers | The first reply holds no decision. The second is exactly `hookSpecificOutput` with `hookEventName: PermissionRequest` and `decision: { behavior: deny, message: <some text> }` |
| Saved yes | `git push origin main`, which the saved yes covers | The reply is exactly the same shape with `decision: { behavior: allow }` |

## Wrong program

Kept as lines (`twins.json`, `twins/<twin>/lines.json`). This job type-checked it and did not run it.

| Twin | What it does | Should fail at |
| --- | --- | --- |
| `reply-writes-a-rule-for-later` | The Codex adapter adds `updatedPermissions`, a rule for the rest of the session, to every permission reply | Main test: `your saved deny covers this push, so its reply is deny with a message and nothing else`, which finds the extra field. The other test fails the same way at `your saved yes covers this push` |

## Readings I chose

- "Its message" is any text that isn't blank. The issue gives no wording, and `deep inbox answer` takes an option, not
  words.
- "No other field" is the whole reply, not only `decision`: the issue's scope says no other field rides along.
- "Edited input or a rule for later is never sent" holds for both decisions the hub can send, so the second test reads a
  yes, where such a field would matter most.
- "No decision" is exit 0 with neither Codex's `hookSpecificOutput.decision` nor a top-level `decision`.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/39-redraft-1223/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/39-redraft-1223 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds each test's last result on the base.
