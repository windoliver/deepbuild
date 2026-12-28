# Blind redraft of #4440's AC4, phone half: a guarded world where the base hub posts the ask

Written blind at commit `9f0149b25` (base `d80cb4477` plus the first draft and two redrafts), from issue #4440, the
design (`node scripts/design-section.mjs --issue 4440`), the first draft's `../README.md` and `../phone.test.ts`, #65's
suite and the dispute below. No implementation was read. It replaces `../phone.test.ts` only; no other file is edited.

## The dispute, and what a probe at the base found

`../phone.test.ts` seeds one choice ask into #65's world and counts the paseo provider's posts for it. Its planted twin
failed because the phone got 0 posts even with the plant, so the test passed on any program.

A probe of the same world at this base found two things:

- The seeded ask is shown at once. #65's seeding core opens with no home, so it reads no batch schedule, and the record
  holds an `ask.batched` naming the ask right after its `ask.created`; `inbox.read` gives it `status: "shown"`.
- The hub's paseo channel failed every pass before it sent anything. Its stderr, once a second: `deep hub: channel
  paseo: no deep-evidence is built under <checkout>/target; run cargo build -p deep-evidence first`. The receive calls
  reached the provider. No `channel.delivered` was recorded and no `POST /messages` was made.

So the 0 came from a binary the run didn't build, not from the program. This draft builds `deep-evidence` too, and
adds a guard that fails when the base program can't reach the phone in the window, so the twin can fail.

## The world

#65's world (imported): a real hub in a temp HOME, the paseo channel installed with `deep install`, the test phone and
the app's device paired. The ask is new and raised the way a session raises one, as #65's own tests raise it
(`answers.test.ts`, `sends.test.ts`): a paseo agent's turn starts, then its permission request for `git push origin
main` opens an authority ask while the hook waits for an answer. In the focused test it is raised after `app.focus
{focused: true}` has been answered, so the hub knows the focus before the ask exists.

## The tests (`phone.test.ts`, AC4 `#4440.1406c8ef`)

| Test | What it does | Judge |
| --- | --- | --- |
| `with no app.focus sent, a new ask raised by a session reaches the paired phone on the paseo channel within 30 s` | raises the ask | a post for it at the paseo provider within 30 s; it prints the time taken |
| `a new ask raised while the app reports focus posts 0 times to the paired phone in 30 s, and at most once in 30 s after the app reports unfocused` | `app.focus {focused: true}` on the `app` role, raises the ask, 30 s, `app.focus {focused: false}`, 30 s | both calls answered with no `error`; 0 posts while focused; at most 1 after |
| twin: `wrong program: a hub that posts to the phone while the app reports focus (phone-while-focused) fails` | the same with `DEEP_HUB_PLANT=phone-while-focused` | at least one post while focused, which the second test's judge refuses |

The first test is the guard: the second test's 0 means the hub held the post back only if a program that doesn't hold
it posts within the same 30 s. The surface is the first draft's: `app.focus` with `{"focused": true | false}` on the
`app` role; while the last call said `true` the hub posts no item for an open ask to a device channel; after `false`
the ask may reach the phone. With no `app.focus` sent, the hub treats the app as unfocused, so the guard holds both at
the base and on the right program.

## How to run

On macOS, Node 24+, `npm ci --ignore-scripts && npm run build --workspaces`, and `deep-hook` and `deep-evidence` built
into the checkout's `target/`:

```sh
scripts/lease cargo build -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4440/redraft-ac4-phone --disableConsoleIntercept --testTimeout=1800000
```

Every hub runs in a temp HOME and is stopped by its PID; the providers and the phone are #65's stand-ins on 127.0.0.1.

At the base the guard passes, and the focused test fails because the hub refuses `app.focus` as an unknown method and
posts the ask while the app said it was focused. The twin can't run at the base: the base hub refuses to start on a
`DEEP_HUB_PLANT` name it doesn't know. It runs once the implementation adds the plant. `BASE-FAILURE.txt` holds the
run.
