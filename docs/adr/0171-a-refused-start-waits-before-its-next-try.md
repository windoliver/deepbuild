# 0171: a refused start waits before its next try

Decisions in `refused-starts.ts`, `work.ts` and `starts.ts` of `packages/hub/src`, from #6357.

- **The wait doubles from 10 s to 5 minutes.** A work run's pass is 2 s apart, and most refusals outlast many passes: an agent that updated past the versions its facts cover stays refused until someone acts. Ten seconds keeps a short fault short, and five minutes bounds how long a mended one goes unnoticed. A start that goes through clears it, and so does an attempt the record shows began since, for its issue and its agent.
- **It belongs to what refused.** A `version` refusal is about the agent, so it holds every issue whose turn is that agent's and asks the agent's version once a try. Every other refusal, and an error thrown while one issue starts, holds that issue alone. That includes a refusal for a slot a session of yours holds under the same approval, so a freed slot can stand idle for up to 5 minutes.
- **It is kept in memory.** A restarted hub tries at once, since a restart is often how a fault was mended.
- **`start.refused` records a reason once, until it changes.** `deep start`, which a person types, records each refusal. The row on the record holds the reason, and the time of the next try is added when the row is read, so waiting appends nothing.
- **A waiting start still keeps the Mac awake** ([0176](0176-a-work-run-holds-the-mac-awake-while-it-has-work.md)), since its next try is 5 minutes off at most. One refused because its run is over doesn't.
- **An error that stops a start is a refusal under `version`.** That bound already stood for an agent that didn't start, and the reason carries the error's own words.
- **A start removes only what it made and nobody changed.** Its worktree goes while its HEAD is still its base and Git finds nothing changed in it, and its branch while it still points there. One that has to stay is recorded as `worktree.created`, as one that started is. An earlier attempt's worktree is never touched.
