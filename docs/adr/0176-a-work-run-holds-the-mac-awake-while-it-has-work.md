# 0176: A work run holds the Mac awake while it has work

Decisions in `run-awake.ts`, `turn-end.ts` and `work.ts` of `packages/hub/src` and in `packages/supervisor/src/awake.ts`, from #6365.

- **The run's pass decides, not the start of an agent.** A hold on the agent's process would last while the agent sits waiting for you, and would drop between one attempt and the next. Each pass reads what every attempt and issue waits for anyway, so it says once, at its end, whether the run still has work.
- **An attempt counts until it ends, unless its last stop waits for you or for a plan window.** Between the end of its turn and its landing the hub pushes, reads the forge and judges, and those are the minutes nobody held. A stopped agent whose window resets within 5 minutes counts too.
- **One that set itself a wake-up and has nothing to push counts only from 5 minutes before it is due.** Its turn is over, and a wake-up an hour away is something more than 5 minutes off, as a plan window is. A silent attempt counts until the run ends it ([0174](0174-a-silent-attempt-ends-only-when-its-processes-rest-too.md)), so a hung one lets go after its 30 minutes.
- **An issue with no attempt counts when the run tries its start or its landing again by itself.** That is a start that was refused, one that waits for its check on main or for the check queue, and a change that is to be judged again. One that waits for a free slot doesn't count: the attempts in the slots do, or they wait for you.
- **An issue someone else works doesn't count either ([0175](0175-a-work-run-waits-for-whoever-holds-an-issue.md)).** Another run's attempt is held by its own run, and a session you started is yours to keep awake. The hold is back when the run tries the start.
- **A pass that couldn't read the forge keeps the hold for 5 minutes after the run last had work.** One failed read would otherwise let a Mac that nobody has touched for hours fall asleep at once. Without a limit, an issue link the forge never answers for would hold the Mac for good.
- **Passes go on while a run holds, a paused run's too.** Passes stop when every run is paused, and only a pass lets go.
- **Holders are named, and one `caffeinate` serves them all.** A run says it holds at every pass, so a count would grow with each one. It also means a `caffeinate` that someone killed is back at the next pass.
