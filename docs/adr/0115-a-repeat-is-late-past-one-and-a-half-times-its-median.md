# 0115: a repeat is late past one and a half times its median

Decision in `packages/hub/src/waits.ts`, from the UI and agent-use audit of December 21.

- **The median says how long a command takes, not when it is late.** Half of all runs take longer than their median. With simulated run times that vary by 3%, 10% or 25%, 194 to 202 of 400 successful repeats were called overruns, and the agent was told each one's effect was unknown.
- **A command with past runs overruns at one and a half times their median.** The same simulation then calls none late at 3% and 10%, and 8 to 14 of 400 at 25%. The lines still name the median as the expected time. A command with no past runs overruns at its kind's time, and one that never ends at its deadline, both as before.
