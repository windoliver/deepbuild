# 0106: what holds a work run's next attempt

Decisions in `packages/hub/src/check-queue.ts` and `packages/hub/src/work.ts`, from #5168.

- **The queue is the host's, not the run's.** Every claim on a host waits for the same check slots, so a work run waits on the oldest waiting claim whoever made it: its own attempts, your sessions or a landing's judgement. `deep work show` gives the same reading for each run, beside that run's own bound.
- **It is read from the record.** A check that waits for a slot is already recorded as `check.held`, so the reading adds no event and no state of its own. The queue itself lives in the running hub, so a place recorded before the last `hub.stopped` is dead and never counts. Without that rule a restart could hold a run forever.
- **A claim counts until its checks end.** Once a check gets its slot its wait stops growing, but it still counts until its run ends, since the issue asks for a start only then.
- **Only a check that must run counts.** A check on an unchanged tree carries at the stop and never queues. One whose key has a known result queues and is read as carried when its turn comes, so the hub looks its key up while it waits, oldest claim first. The answer is kept until a run of that check ends or another session's run of it is waited for.
- **The bound is on the approval.** `check_wait_ms` is part of `start.approval@3`, which only a work run writes, so your yes covers it. A run approved before it reads the default of 5 minutes. A start you ask for yourself with `deep start` never waits on it.
- **The wait is recorded once.** A task's `waits_on` names the claim and since when it waits, not its age, so a long wait adds one `work.state` and not one a minute.
