# Blind redraft of #4440's AC4, focused half: the replica stands for a focused window only when launched so

Written blind at base commit `d80cb4477` plus the first draft's commit (`e81aece20`), from issue #4440, the design
(`node scripts/design-section.mjs --issue 4440`), the first draft's `../README.md` and `../focused.test.ts`, and the
owner's ruling below. No implementation was read. It replaces `../focused.test.ts` only; the first draft's other files
stand and none of them is edited.

## The dispute and the ruling

The first draft launched the headless replica (`deep-drive`) as the base does and read its window as key, so it required
that replica to post no OS banner (`../README.md`, Conflicts 2). At the base the replica's window always stands for the
key window (#1461), and settled suites (#3232 AC2, #1100, #1345, #1463, #1531, #1998, #2403) read banners from replicas
launched that way, so the first draft's reading would break them.

The owner's ruling, 2026-12-07: "Replica stays unfocused." A replica launched as the base does keeps the base's
notification rule. A replica launched with `launch: { ..., focused: true }` (a JSON boolean; `false` or absent is the
base's behaviour) stands for a DeepBuild window that has the keyboard focus, and in it an ask that comes due posts no OS
banner, whatever page the window shows.

## The tests (`focused.test.ts`, AC4 `#4440.1406c8ef`)

#1463's world (imported), two sessions in two repos, each with one open ask due in a day. Each test starts the replica
with `launch.from: "record_copy"`, opens a page if it names one, runs 4 s of the replica's clock, and reads the
`notifications` of its `close` trace, keeping the entries whose `ask` is one of the two asks.

| Test | Launch | Page | Judge |
| --- | --- | --- | --- |
| `focused replica on the Needs you list: asks from two sessions come due and no OS banner posts` | `focused: true` | the list | no banner |
| `focused replica on one session's page: the other session's ask comes due and no OS banner posts` | `focused: true` | `session/<first>` | no banner |
| twin: `wrong program: a notifier that posts an OS banner in a focused replica on the list (banner-while-focused) fails` | `focused: true`, `DEEP_HUB_PLANT=banner-while-focused` in the `env-plants` build | the list | at least one banner, which the first test's judge refuses |
| `replica launched without focused on one session's page: the other session's ask still posts its OS banner` | no `focused` | `session/<first>` | the second session's ask is among the banners |

The last test guards the ruling's other half: the settled suites' replica still posts. It holds at the base.

## How to run

On macOS, Node 24+, `npm ci --ignore-scripts && npm run build --workspaces`, cargo on `PATH`:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4440/redraft-ac4-focused --testTimeout=1800000
```

`../helpers.ts` builds `deep-drive` with `env-plants`, then plain with `deep-hook`, into `CARGO_TARGET_DIR` or the
checkout's `target/`, and copies each out. Every hub and replica runs in a temp HOME and is stopped by its PID.

At the base the drive ignores `focused`, so the two focused tests fail for the expected reason (a banner for each ask
the page shown doesn't hold), the twin passes (a plant nothing reads is the base program), and the unfocused test
passes. `BASE-FAILURE.txt` holds the run.
