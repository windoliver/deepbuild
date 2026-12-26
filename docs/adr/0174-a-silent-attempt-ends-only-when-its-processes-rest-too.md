# 0174: A silent attempt ends only when its processes rest too

Decisions in `packages/hub/src/silence.ts`, `packages/hub/src/asks-clock.ts`, `packages/hub/src/turn-end.ts`, `packages/hub/src/work.ts`, `packages/hub/src/starts.ts` and `crates/deep-supervisor` (issue #6363).

A work run ends an attempt as stalled when, for 30 minutes, it had no hook, nothing new in its transcript, and next to no processor time in its whole process tree.

## What counts as no work

- **Next to no processor time is under 5% of one core, between one look and the next, a minute apart.** Measured on Dec 25, 2026, on an M-series Mac: Claude Code waiting for a call that never returns used 1.4% of a core, and Codex 1.6%, on their spinners. A program that computed got 23% of a core with 200 others wanting one. A limit of 1% would never have ended a real agent.
- **Each minute is judged alone.** An average over the 30 minutes would hide a program that began to compute in the last one.
- **A tree's time holds what its ended children used.** `ps` leaves that out on macOS, so a call that runs many short programs would read as idle. `deep-supervisor spent` reads it from the kernel: `proc_pid_rusage` on macOS, `/proc/<pid>/stat` on Linux.
- **A wait starts the 30 minutes again when it ends.** A permission prompt, any open question of the session's, a spent plan window, a check of the hub's own and a place in the lease queue each count as a word while they last. That includes a question the agent went on from: a held slot costs less than lost work.
- **A tree that can't be read ends nothing.** One reading that works clears it, and the time between two readings is judged by what was used across it.

## When it looks

- **A look runs beside the pass, never in it.** One `ps` serves every silent attempt, and the next pass reads the answer. A pass awaits no process.
- **A hub that restarts starts the 30 minutes again.** The last word and the readings are kept in memory only. Hook events carry the wall clock, and a hub that was down heard nothing.

## Time asleep

- **On macOS the time awake is the sum of one core's ticks.** Node's monotonic clock goes on while a Mac sleeps, so the hub never saw a sleep there. The ticks of `os.cpus()` stop with the machine, and followed the kernel's awake clock within 0.01 s over 4 minutes under load.
- **A sleep that began before a span counts for the part inside it.** The span of a silence often starts in the middle of one.
- **A sleep before the first look is known time.** With under a minute awake since the last word, the first look counts the silence from that word.

## The stop

- **The whole tree is stopped, each process by its ID and start time.** The hung call is a process of its own, and ending the agent alone would leave it. What is still there 2 s after SIGTERM gets SIGKILL.

## Turns that ended

- **The hub's notice of a spent plan window is no question to you.** It closes by itself at the reset. A work run took it for one and gave the attempt's slot up within seconds, so the attempt never saw its next window. Every other open question gives the slot up as before.
- **An ended turn that waits is no end of the attempt.** One stopped at a spent plan window waits until the window resets and 10 minutes more. One with a wake-up to come waits until that is a minute overdue, unless it has commits to push.
