# 0177: A stop's held time is split by the first reason that applies

Decisions in `recordHeld` of `packages/hub/src/stop-held.ts`, moved from the gate runner's `held()` for #29. The rule itself dates from #965.

- **Each moment of a hold goes to the first reason that applies, and a question's wait comes first.** The wait for your answer is counted as question time even where a lane was also running, so a held stop's split adds up to its total and never counts a moment twice.
- **The split counts no slow hold.** No stop is held for its slow checks (#965: a loop's stop is held for its quick checks alone), so the fast lane runs until the reply, reading its results included, and `slow` is always 0.
- **The record is stamped at the reply.** A lane that outran its hold writes `stop.held` later, after whatever came after the reply, and the reply's time keeps it in order with them.
